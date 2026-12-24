import React, { useCallback, useEffect, useRef, useState } from "react"
import {
    AppState,
    BackHandler,
    KeyboardAvoidingView,
    Linking,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from "react-native"
import { getStringAsync } from "expo-clipboard"
import {
    PendingPassword,
    SecureAuthService,
    DEFAULT_CODICE_FISCALE,
} from "../services/secureAuth"
import { showDialog } from "../components/Dialog"
import { ActionButton } from "../components/ui"
import { AppIcon } from "../components/AppIcon"
import { AuthField } from "../components/AuthField"
import { ApiService } from "../services/apiService"
import { useHoldApp } from "../services/appBusy"
import { Feedback } from "../services/feedback"
import { WebInstall } from "../services/webApp"
import {
    axiosMessage,
    friendlyError,
    isAxiosError,
    isCredentialError,
} from "../utils/errors"
import { openMail } from "../services/openMail"
import { canConfirmDeviceOwner } from "../services/deviceAuth"
import { ResetStore } from "../services/resetInProgress"
import { getColors, ThemeMode } from "../constants/colors"
import {
    PASSWORD_RULES,
    cleanPassword,
    completeEmail,
    generatePassword,
    isEmail,
    isValidPassword,
    temporaryPasswordFrom,
} from "../utils/password"

const SOURCE_URL = "https://github.com/itasimo/AxiosRighi"

const RESET_STEPS = [
    "Scrivi codice utente ed email della scuola",
    "Copia la password temporanea che ti arriva per email",
    "Fatto: la nuova password la crea e la ricorda l'app",
]

/** login; poi i tre passi del reset. */
type Step = "login" | "dati" | "mail" | "cambia"

interface AuthScreenProps {
    /** `usedReset`: entrato con il reset della password. */
    onLoginSuccess: (usedReset: boolean) => void
    /** Perche' serve accedere di nuovo. */
    notice?: string | null
    /** Entrati da soli, ma Axios vuole una password nuova. */
    mustChange?: boolean
    theme?: ThemeMode
    /** Nome app personalizzato (null/assente = predefinito). */
    appName?: string | null
}

/** Perche' non si e' entrati, con cosa fare. */
const loginError = (e: unknown) =>
    isCredentialError(e) && !/blocc|scadut|disabilit/i.test(axiosMessage(e))
        ? "Codice utente o password non corretti.\n\nSono quelli dell'app Axios, non quelli dell'email della scuola. Se non ricordi la password puoi reimpostarla qui sotto."
        : friendlyError(e, "Il registro non risponde. Riprova tra poco.")

/** iPhone nel browser: l'app sulla Home ha una memoria separata. */
const installFirst =
    Platform.OS === "web" && WebInstall.isIOS() && !WebInstall.isStandalone()

export const AuthScreen: React.FC<AuthScreenProps> = ({
    onLoginSuccess,
    notice,
    mustChange,
    theme = "dark",
    appName,
}) => {
    const [step, setStep] = useState<Step>("login")
    const [username, setUsername] = useState("")
    const [password, setPassword] = useState("")
    const [email, setEmail] = useState("")
    const [newPassword, setNewPassword] = useState("")
    const [repeated, setRepeated] = useState("")
    /** Password proposta dall'app; null se l'utente vuole sceglierla. */
    const [generated, setGenerated] = useState<string | null>(null)
    /** Password temporanea trovata negli appunti. */
    const [copied, setCopied] = useState<string | null>(null)
    const [isLoading, setIsLoading] = useState(false)
    // null finche' non si sa se ci sono credenziali salvate.
    const [firstLogin, setFirstLogin] = useState<boolean | null>(null)
    const [typed, setTyped] = useState(false)
    useHoldApp(typed || isLoading || step !== "login")
    const scroll = useRef<ScrollView>(null)
    const colors = getColors(theme)

    const goTo = useCallback((next: Step) => {
        setStep(next)
        scroll.current?.scrollTo({ y: 0, animated: false })
    }, [])

    useEffect(() => {
        ;(async () => {
            const saved = await SecureAuthService.getCredentials()
            const reset = await ResetStore.load()
            setFirstLogin(!saved.username)
            if (reset) {
                setUsername(reset.username)
                setEmail(reset.email)
                goTo("mail")
                return
            }
            if (saved.username) setUsername(saved.username)
            if (saved.password) setPassword(saved.password)
            if (mustChange && saved.password) {
                setGenerated(generatePassword())
                goTo("cambia")
            }
        })()
        // Solo all'apertura: poi decide l'utente.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [goTo])

    // Di ritorno dalla posta: si guarda se la password e' stata copiata. Sul
    // web il browser lo permette solo dopo un tocco (vedi useCopied).
    useEffect(() => {
        if (step !== "mail" || Platform.OS === "web") return
        let timer: ReturnType<typeof setTimeout> | undefined
        const sub = AppState.addEventListener("change", (state) => {
            if (state !== "active") return
            // Android da' gli appunti solo a finestra gia' attiva.
            timer = setTimeout(async () => {
                const text = await getStringAsync().catch(() => "")
                setCopied(temporaryPasswordFrom(text))
            }, 400)
        })
        return () => {
            clearTimeout(timer)
            sub.remove()
        }
    }, [step])

    const backToLogin = useCallback(() => {
        ResetStore.clear()
        setCopied(null)
        setNewPassword("")
        setRepeated("")
        goTo("login")
    }, [goTo])

    useEffect(() => {
        if (step === "login" || Platform.OS === "web") return
        const sub = BackHandler.addEventListener("hardwareBackPress", () => {
            if (!isLoading) backToLogin()
            return true
        })
        return () => sub.remove()
    }, [step, isLoading, backToLogin])

    /** Login; con una password temporanea si passa alla scelta di quella nuova. */
    const enter = async (user: string, pass: string) => {
        const result = await ApiService.login(
            DEFAULT_CODICE_FISCALE,
            user,
            pass,
        )
        if (result?.deveCambiarePassword) {
            setPassword(pass)
            setGenerated(generatePassword())
            goTo("cambia")
            return false
        }
        await SecureAuthService.saveCredentials(
            DEFAULT_CODICE_FISCALE,
            user,
            pass,
        )
        const reset = await ResetStore.load()
        await ResetStore.clear()
        await PendingPassword.clear()
        const requests = reset?.requests ?? 0
        if (requests >= 3)
            Feedback.signal({
                reason: "reset-ripetuto",
                happened: `Per entrare hai chiesto ${requests} volte l'email con la password temporanea.`,
                wrong: "Doveva bastarne una.",
                facts: { atteso: 1, ricevuto: requests },
            })
        onLoginSuccess(!!reset)
        return true
    }

    /**
     * Se la password viene rifiutata prova quella nuova rimasta senza
     * conferma: Axios potrebbe averla accettata.
     */
    const enterOrPending = async (user: string, pass: string) => {
        try {
            return await enter(user, pass)
        } catch (error) {
            const pending = await PendingPassword.load()
            if (
                !isCredentialError(error) ||
                pending?.username !== user ||
                pending.password === pass
            )
                throw error
            return enter(user, pending.password).catch(() => {
                throw error
            })
        }
    }

    const handleLogin = async (pass = cleanPassword(password)) => {
        const user = username.trim()
        if (!user || !pass) {
            showDialog(
                "Campi obbligatori",
                step === "mail"
                    ? "Inserisci la password temporanea che trovi nella mail."
                    : "Inserisci Codice Utente e Password.",
            )
            return
        }
        setIsLoading(true)
        try {
            await enterOrPending(user, pass)
        } catch (error) {
            setCopied(null)
            showDialog("Accesso non riuscito", loginError(error))
        } finally {
            setIsLoading(false)
        }
    }

    const handleReset = async () => {
        const user = username.trim()
        const address = completeEmail(email)
        if (!user || !isEmail(address)) {
            showDialog(
                "Dati mancanti",
                "Inserisci il codice utente e un indirizzo email valido.",
            )
            return
        }
        setIsLoading(true)
        try {
            await ApiService.resetPassword(user, address)
            await ResetStore.save(user, address)
            setEmail(address)
            setPassword("")
            setCopied(null)
            goTo("mail")
        } catch (error: any) {
            if (!isAxiosError(error)) {
                showDialog(
                    "Nessuna conferma",
                    "Il registro non ha risposto. Prima di riprovare controlla la posta: la mail potrebbe essere partita lo stesso.",
                )
            } else if (/trovare l'utente/i.test(error.message)) {
                showDialog(
                    "Dati non trovati",
                    "Codice utente ed email non corrispondono. Controlla il codice o prova l'altra email che hai dato alla scuola. Se nessuna va bene, chiedi in segreteria quale hanno registrato.\n\nLa tua password non è cambiata.",
                )
            } else {
                showDialog("Password non reimpostata", friendlyError(error))
            }
        } finally {
            setIsLoading(false)
        }
    }

    /** Password copiata dalla mail: gia' letta su Android, da leggere sul web. */
    const useCopied = async () => {
        const text = copied ?? (await getStringAsync().catch(() => ""))
        const found = temporaryPasswordFrom(text)
        if (!found) {
            showDialog(
                "Password non trovata",
                "Copia la password temporanea dalla mail e riprova, oppure scrivila nel campo.",
            )
            return
        }
        setPassword(found)
        await handleLogin(found)
    }

    const handleChange = async (chosen: string) => {
        setIsLoading(true)
        let changed = false
        try {
            // Prima di inviarla: se la risposta si perde e' l'unica copia.
            await PendingPassword.save(username.trim(), chosen)
            await ApiService.cambiaPassword(password, chosen)
            changed = true
            // Subito: se l'app si chiudesse ora la password andrebbe persa.
            await SecureAuthService.saveCredentials(
                DEFAULT_CODICE_FISCALE,
                username.trim(),
                chosen,
            )
            if (await enter(username.trim(), chosen)) {
                showDialog(
                    "Password cambiata",
                    installFirst
                        ? "Copiala adesso: ti servirà per entrare nell'app dopo averla aggiunta alla schermata Home."
                        : `Qui resta salvata${canConfirmDeviceOwner ? " e la ritrovi in Impostazioni" : ""}. Ti serve solo per l'app ufficiale, il sito di Axios o un altro telefono.`,
                    [{ text: "Chiudi", style: "cancel" }],
                    [
                        { label: "Codice utente", value: username.trim() },
                        { label: "Nuova password", value: chosen },
                    ],
                )
            }
        } catch (error: any) {
            if (changed || !isAxiosError(error)) {
                // Cambiata, o forse: si prova a entrare con quella nuova.
                setPassword(chosen)
                ResetStore.clear()
                goTo("login")
                showDialog(
                    changed ? "Password cambiata" : "Nessuna conferma",
                    changed
                        ? "Ora accedi con la nuova password."
                        : "Il registro non ha risposto. Tocca Accedi: provo con la nuova password, che ho salvato. Se non funziona scrivi quella temporanea.",
                )
            } else {
                await PendingPassword.clear()
                showDialog("Password non cambiata", friendlyError(error))
            }
        } finally {
            setIsLoading(false)
        }
    }

    const stepNumber = { login: 0, dati: 1, mail: 2, cambia: 3 }[step]
    const title = {
        login: appName?.trim() || "Registro Axios",
        dati: "Reimposta la password",
        mail: "Controlla la posta",
        cambia: "Nuova password",
    }[step]
    const secondary = { color: colors.textSecondary }

    const userField = (
        <AuthField
            label="Codice utente"
            theme={theme}
            value={username}
            onChangeText={(text) => {
                setTyped(true)
                setUsername(text)
            }}
            placeholder="Inserisci codice utente"
            autoComplete="username"
            textContentType="username"
            importantForAutofill="yes"
            editable={!isLoading}
        />
    )

    const link = (label: string, onPress: () => void) => (
        <Pressable
            onPress={onPress}
            disabled={isLoading}
            accessibilityRole="button"
            style={styles.link}
        >
            <Text style={[styles.linkText, { color: colors.tint }]}>
                {label}
            </Text>
        </Pressable>
    )

    return (
        <KeyboardAvoidingView
            behavior={Platform.OS === "web" ? undefined : "padding"}
            style={[styles.container, { backgroundColor: colors.background }]}
        >
            <ScrollView
                ref={scroll}
                contentContainerStyle={styles.content}
                keyboardShouldPersistTaps="handled"
            >
                <View
                    style={[
                        styles.card,
                        {
                            backgroundColor: colors.card,
                            borderColor: colors.border,
                        },
                    ]}
                >
                    {stepNumber > 0 && (
                        <View
                            style={styles.progress}
                            accessible
                            accessibilityLabel={`Passo ${stepNumber} di 3`}
                        >
                            {[1, 2, 3].map((n) => (
                                <View
                                    key={n}
                                    style={[
                                        styles.progressBar,
                                        {
                                            backgroundColor:
                                                n <= stepNumber
                                                    ? colors.accent
                                                    : colors.border,
                                        },
                                    ]}
                                />
                            ))}
                        </View>
                    )}
                    <Text
                        accessibilityRole="header"
                        style={[styles.title, { color: colors.textPrimary }]}
                    >
                        {title}
                    </Text>

                    {step === "login" && (
                        <>
                            {(notice || installFirst) && (
                                <View
                                    accessibilityRole="alert"
                                    style={[
                                        styles.help,
                                        styles.noticeBox,
                                        {
                                            backgroundColor: colors.cardAlt,
                                            borderColor: colors.warning,
                                        },
                                    ]}
                                >
                                    <Text
                                        style={[
                                            styles.text,
                                            { color: colors.textPrimary },
                                        ]}
                                    >
                                        {notice ||
                                            "Prima di accedere aggiungi l'app alla schermata Home e aprila da lì: altrimenti dovrai rifare l'accesso."}
                                    </Text>
                                    {!notice &&
                                        link("Fammi vedere come", () =>
                                            window.location.assign("/installa"),
                                        )}
                                </View>
                            )}
                            <Text style={[styles.subtitle, secondary]}>
                                Accedi con le stesse credenziali dell'app Axios
                            </Text>
                            {userField}
                            <AuthField
                                label="Password"
                                theme={theme}
                                password
                                value={password}
                                onChangeText={(text) => {
                                    setTyped(true)
                                    setPassword(text)
                                }}
                                placeholder="Inserisci password"
                                autoComplete="current-password"
                                textContentType="password"
                                importantForAutofill="yes"
                                editable={!isLoading}
                                onSubmitEditing={() => handleLogin()}
                            />
                            <ActionButton
                                label="Accedi"
                                theme={theme}
                                loading={isLoading}
                                onPress={() => handleLogin()}
                            />
                            {firstLogin === false &&
                                link("Password dimenticata?", () =>
                                    goTo("dati"),
                                )}
                            {firstLogin && (
                                <View
                                    style={[
                                        styles.help,
                                        {
                                            backgroundColor: colors.cardAlt,
                                            borderColor: colors.accent,
                                        },
                                    ]}
                                >
                                    <Text
                                        style={[
                                            styles.helpTitle,
                                            { color: colors.textPrimary },
                                        ]}
                                    >
                                        Non ricordi la password?
                                    </Text>
                                    <Text style={[styles.text, secondary]}>
                                        Puoi reimpostarla da qui:
                                    </Text>
                                    {RESET_STEPS.map((text, i) => (
                                        <View key={text} style={styles.row}>
                                            <Text
                                                style={[
                                                    styles.number,
                                                    { color: colors.tint },
                                                ]}
                                            >
                                                {i + 1}
                                            </Text>
                                            <Text
                                                style={[
                                                    styles.text,
                                                    styles.rowText,
                                                    secondary,
                                                ]}
                                            >
                                                {text}
                                            </Text>
                                        </View>
                                    ))}
                                    <ActionButton
                                        label="Reimposta la password"
                                        icon="key"
                                        variant="outline"
                                        theme={theme}
                                        disabled={isLoading}
                                        onPress={() => goTo("dati")}
                                        style={styles.helpButton}
                                    />
                                </View>
                            )}
                            <Text style={[styles.notice, secondary]}>
                                App non ufficiale e open source, non affiliata
                                ad Axios Italia né alla scuola. Le credenziali
                                restano salvate solo su questo dispositivo e
                                servono solo per accedere al registro Axios.
                                L'app invia un conteggio anonimo delle
                                installazioni (tipo di app e versione).{" "}
                                <Text
                                    style={styles.noticeLink}
                                    onPress={() => Linking.openURL(SOURCE_URL)}
                                >
                                    Codice sorgente
                                </Text>
                            </Text>
                        </>
                    )}

                    {step === "dati" && (
                        <>
                            <Text style={[styles.subtitle, secondary]}>
                                Axios ti invia per email una password
                                temporanea. Quella attuale smetterà di
                                funzionare, anche nell'app ufficiale.
                            </Text>
                            {userField}
                            <AuthField
                                label="Email registrata a scuola"
                                theme={theme}
                                value={email}
                                onChangeText={setEmail}
                                placeholder="nome.cognome"
                                keyboardType="email-address"
                                autoComplete="email"
                                textContentType="emailAddress"
                                editable={!isLoading}
                                onSubmitEditing={handleReset}
                                hint={
                                    email.trim() && !email.includes("@")
                                        ? "Invio a " + completeEmail(email)
                                        : "Per l'email della scuola basta nome.cognome. In alternativa scrivi per intero quella personale."
                                }
                            />
                            <ActionButton
                                label="Invia la password temporanea"
                                theme={theme}
                                loading={isLoading}
                                onPress={handleReset}
                            />
                            {link("Torna all'accesso", backToLogin)}
                        </>
                    )}

                    {step === "mail" && (
                        <>
                            <Text style={[styles.subtitle, secondary]}>
                                La password temporanea è stata inviata a{" "}
                                <Text style={{ color: colors.textPrimary }}>
                                    {email}
                                </Text>
                                . Copiala e torna qui: va bene anche copiare
                                tutta la mail.
                            </Text>
                            <ActionButton
                                label="Apri la posta"
                                icon="envelope"
                                variant={copied ? "secondary" : "primary"}
                                theme={theme}
                                disabled={isLoading}
                                onPress={() => {
                                    openMail().catch(() => {})
                                }}
                            />
                            {(copied || Platform.OS === "web") && (
                                <ActionButton
                                    label="Usa la password copiata"
                                    icon="clipboard"
                                    variant={copied ? "primary" : "secondary"}
                                    theme={theme}
                                    loading={isLoading}
                                    onPress={useCopied}
                                    style={styles.spaced}
                                />
                            )}
                            <View style={styles.separator} />
                            <AuthField
                                label="Oppure scrivila qui"
                                theme={theme}
                                password
                                value={password}
                                onChangeText={(text) =>
                                    // Incollata: puo' esserci anche il resto
                                    // della riga o della mail.
                                    setPassword((old) =>
                                        text.length > old.length + 1
                                            ? cleanPassword(text)
                                            : text,
                                    )
                                }
                                placeholder="Password temporanea"
                                autoComplete="off"
                                editable={!isLoading}
                                onSubmitEditing={() => handleLogin()}
                            />
                            <ActionButton
                                label="Continua"
                                variant="secondary"
                                theme={theme}
                                loading={isLoading}
                                disabled={!password.trim()}
                                onPress={() => handleLogin()}
                            />
                            <Text style={[styles.notice, secondary]}>
                                Non arriva? Aspetta qualche minuto e guarda
                                nello spam. Se ne chiedi un'altra vale solo
                                l'ultima.
                            </Text>
                            {link("Richiedi un'altra mail", () => goTo("dati"))}
                            {link("Torna all'accesso", backToLogin)}
                        </>
                    )}

                    {step === "cambia" && (
                        <>
                            <Text style={[styles.subtitle, secondary]}>
                                La password è temporanea o scaduta: Axios chiede
                                di cambiarla.
                            </Text>
                            {generated ? (
                                <>
                                    <View
                                        style={[
                                            styles.help,
                                            styles.generated,
                                            {
                                                backgroundColor: colors.cardAlt,
                                                borderColor: colors.accent,
                                            },
                                        ]}
                                    >
                                        <Text
                                            selectable
                                            style={[
                                                styles.generatedText,
                                                { color: colors.textPrimary },
                                            ]}
                                        >
                                            {generated}
                                        </Text>
                                        <Text style={[styles.text, secondary]}>
                                            Creata per te. Non devi impararla:
                                            la ricorda l'app.
                                        </Text>
                                    </View>
                                    <ActionButton
                                        label="Usa questa ed entra"
                                        theme={theme}
                                        loading={isLoading}
                                        onPress={() => handleChange(generated)}
                                    />
                                    {link("Preferisco sceglierla io", () =>
                                        setGenerated(null),
                                    )}
                                </>
                            ) : (
                                <>
                                    <AuthField
                                        label="Nuova password"
                                        theme={theme}
                                        password
                                        value={newPassword}
                                        onChangeText={setNewPassword}
                                        placeholder="Nuova password"
                                        autoComplete="new-password"
                                        textContentType="newPassword"
                                        hint="Axios non accetta le ultime 10 password che hai usato."
                                        editable={!isLoading}
                                    />
                                    <View style={styles.rules}>
                                        {PASSWORD_RULES.map(({ label, ok }) => {
                                            const done = ok(newPassword)
                                            return (
                                                <View
                                                    key={label}
                                                    style={styles.row}
                                                    accessible
                                                    accessibilityLabel={`${label}: ${done ? "sì" : "no"}`}
                                                >
                                                    <AppIcon
                                                        name={
                                                            done
                                                                ? "check-circle"
                                                                : "circle-o"
                                                        }
                                                        size={15}
                                                        color={
                                                            done
                                                                ? colors.success
                                                                : colors.textSecondary
                                                        }
                                                        style={styles.ruleIcon}
                                                    />
                                                    <Text
                                                        style={[
                                                            styles.text,
                                                            styles.rowText,
                                                            secondary,
                                                        ]}
                                                    >
                                                        {label}
                                                    </Text>
                                                </View>
                                            )
                                        })}
                                    </View>
                                    <AuthField
                                        label="Ripeti la nuova password"
                                        theme={theme}
                                        password
                                        value={repeated}
                                        onChangeText={setRepeated}
                                        placeholder="Ripeti la nuova password"
                                        autoComplete="new-password"
                                        textContentType="newPassword"
                                        editable={!isLoading}
                                        hint={
                                            repeated && repeated !== newPassword
                                                ? "Le due password non sono uguali."
                                                : undefined
                                        }
                                    />
                                    <ActionButton
                                        label="Salva ed entra"
                                        theme={theme}
                                        loading={isLoading}
                                        disabled={
                                            !isValidPassword(newPassword) ||
                                            repeated !== newPassword
                                        }
                                        onPress={() =>
                                            handleChange(newPassword)
                                        }
                                    />
                                    {link("Creala per me", () =>
                                        setGenerated(generatePassword()),
                                    )}
                                </>
                            )}
                            {link("Torna all'accesso", backToLogin)}
                        </>
                    )}
                </View>
            </ScrollView>
        </KeyboardAvoidingView>
    )
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    content: { flexGrow: 1, justifyContent: "center", padding: 20 },
    card: {
        alignSelf: "center",
        width: "100%",
        maxWidth: 480,
        borderRadius: 16,
        padding: 24,
        borderWidth: 1,
    },
    progress: { flexDirection: "row", gap: 6, marginBottom: 18 },
    progressBar: { flex: 1, height: 4, borderRadius: 2 },
    title: { fontSize: 24, fontWeight: "bold", marginBottom: 4 },
    subtitle: { fontSize: 14, lineHeight: 20, marginBottom: 24 },
    text: { fontSize: 13, lineHeight: 19 },
    help: { borderRadius: 12, borderWidth: 1, padding: 16, marginTop: 24 },
    helpTitle: { fontSize: 16, fontWeight: "bold", marginBottom: 4 },
    helpButton: { marginTop: 14 },
    generated: { marginTop: 0, marginBottom: 16, gap: 6 },
    generatedText: { fontSize: 22, fontWeight: "bold" },
    row: { flexDirection: "row", alignItems: "flex-start", marginTop: 8 },
    rowText: { flex: 1 },
    number: { width: 20, fontSize: 13, lineHeight: 19, fontWeight: "bold" },
    rules: { marginTop: -8, marginBottom: 18 },
    ruleIcon: { width: 22, lineHeight: 19 },
    spaced: { marginTop: 10 },
    separator: { height: 24 },
    link: { alignSelf: "center", padding: 10, marginTop: 6 },
    linkText: { fontSize: 14, fontWeight: "600" },
    notice: {
        fontSize: 12,
        lineHeight: 17,
        marginTop: 18,
        textAlign: "center",
    },
    noticeBox: { marginTop: 0, marginBottom: 16 },
    noticeLink: { textDecorationLine: "underline" },
})
