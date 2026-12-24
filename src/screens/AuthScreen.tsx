import { riempi, testi } from "../testi"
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
    maintenanceText,
} from "../utils/errors"
import { isMaintenance } from "../utils/maintenance"
import { LoginGuard } from "../services/loginGuard"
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

/** Ogni quanto riprovare mentre Axios e' in manutenzione. */
const RETRY_MS = 2 * 60 * 1000

const SOURCE_URL = "https://github.com/itasimo/AxiosRighi"

const RESET_STEPS = [
    testi.auth.scriviCodiceUtenteEdEmail,
    testi.auth.copiaLaPasswordTemporaneaChe,
    testi.auth.fattoLaNuovaPasswordLa,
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
    /** Accesso gia' salvato, ma Axios e' in manutenzione. */
    waiting?: boolean
    theme?: ThemeMode
    /** Nome app personalizzato (null/assente = predefinito). */
    appName?: string | null
}

/** Perche' non si e' entrati, con cosa fare. */
const loginError = (e: unknown) =>
    isCredentialError(e) && !/blocc|scadut|disabilit/i.test(axiosMessage(e))
        ? testi.auth.codiceUtenteOPasswordNon
        : friendlyError(e, testi.comuni.ilRegistroNonRispondeRiprova)

/** iPhone nel browser: l'app sulla Home ha una memoria separata. */
const installFirst =
    Platform.OS === "web" && WebInstall.isIOS() && !WebInstall.isStandalone()

export const AuthScreen: React.FC<AuthScreenProps> = ({
    onLoginSuccess,
    notice,
    mustChange,
    waiting: startWaiting = false,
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
    const [waiting, setWaiting] = useState(startWaiting)
    /** Tentativo automatico in corso: vero se si e' entrati. */
    const retrying = useRef<Promise<boolean> | null>(null)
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
        setWaiting(false)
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
                happened: riempi(testi.auth.perEntrareHaiChiestoVolte, {
                    requests,
                }),
                wrong: testi.auth.dovevaBastarneUna,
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

    /** Axios chiuso: l'accesso resta salvato e si riprova da soli. */
    const saveForLater = async (user: string, pass: string) => {
        await SecureAuthService.saveCredentials(
            DEFAULT_CODICE_FISCALE,
            user,
            pass,
        )
        // Credenziali nuove: un rifiuto precedente non le riguarda.
        await LoginGuard.succeeded()
        setTyped(false)
        setFirstLogin(false)
        setWaiting(true)
        scroll.current?.scrollTo({ y: 0, animated: true })
        showDialog(
            testi.auth.accessoSalvato,
            maintenanceText() + " " + testi.auth.entriDaSoloAppenaRiapre,
        )
    }

    const retrySaved = async (): Promise<boolean> => {
        if ((await LoginGuard.automatic()) !== "si") return false
        const saved = await SecureAuthService.getCredentials()
        if (!saved.username || !saved.password) return false
        try {
            await enterOrPending(saved.username, saved.password)
            return true
        } catch (error) {
            // Ancora chiuso, o senza rete: si riprova piu' tardi.
            if (!isCredentialError(error)) return false
            setWaiting(false)
            showDialog(testi.auth.accessoNonRiuscito, loginError(error))
            return false
        }
    }

    // In attesa di Axios: ogni due minuti e quando si riapre l'app, ma non
    // mentre l'utente sta correggendo i dati.
    useEffect(() => {
        if (!waiting || typed || isLoading || step !== "login") return
        const retry = () => {
            if (retrying.current || AppState.currentState !== "active") return
            retrying.current = retrySaved().finally(
                () => (retrying.current = null),
            )
        }
        const timer = setInterval(retry, RETRY_MS)
        const sub = AppState.addEventListener("change", retry)
        return () => {
            clearInterval(timer)
            sub.remove()
        }
        // retrySaved legge le credenziali salvate, non lo stato.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [waiting, typed, isLoading, step])

    const handleLogin = async (pass = cleanPassword(password)) => {
        const user = username.trim()
        if (!user || !pass) {
            showDialog(
                testi.auth.campiObbligatori,
                step === "mail"
                    ? testi.auth.inserisciLaPasswordTemporaneaChe
                    : testi.auth.inserisciCodiceUtenteEPassword,
            )
            return
        }
        setIsLoading(true)
        try {
            if (await retrying.current) return
            await enterOrPending(user, pass)
        } catch (error) {
            if (isMaintenance(error) && step === "login") {
                await saveForLater(user, pass)
                return
            }
            if (isCredentialError(error)) setWaiting(false)
            setCopied(null)
            showDialog(testi.auth.accessoNonRiuscito, loginError(error))
        } finally {
            setIsLoading(false)
        }
    }

    const handleReset = async () => {
        const user = username.trim()
        const address = completeEmail(email)
        if (!user || !isEmail(address)) {
            showDialog(
                testi.auth.datiMancanti,
                testi.auth.inserisciIlCodiceUtenteE,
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
            if (isMaintenance(error)) {
                showDialog(testi.auth.passwordNonReimpostata, maintenanceText())
            } else if (!isAxiosError(error)) {
                showDialog(
                    testi.auth.nessunaConferma,
                    testi.auth.ilRegistroNonHaRisposto,
                )
            } else if (/trovare l'utente/i.test(error.message)) {
                showDialog(
                    testi.auth.datiNonTrovati,
                    testi.auth.codiceUtenteEdEmailNon,
                )
            } else {
                showDialog(
                    testi.auth.passwordNonReimpostata,
                    friendlyError(error),
                )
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
                testi.auth.passwordNonTrovata,
                testi.auth.copiaLaPasswordTemporaneaDalla,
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
                    testi.auth.passwordCambiata,
                    installFirst
                        ? testi.auth.copialaAdessoTiServiraPer
                        : riempi(testi.auth.quiRestaSalvataTiServe, {
                              valore: canConfirmDeviceOwner
                                  ? testi.auth.eLaRitroviInImpostazioni
                                  : "",
                          }),
                    [{ text: testi.comuni.chiudi, style: "cancel" }],
                    [
                        {
                            label: testi.comuni.codiceUtente,
                            value: username.trim(),
                        },
                        { label: testi.auth.nuovaPassword, value: chosen },
                    ],
                )
            }
        } catch (error: any) {
            if (changed || !(isAxiosError(error) || isMaintenance(error))) {
                // Cambiata, o forse: si prova a entrare con quella nuova.
                setPassword(chosen)
                ResetStore.clear()
                goTo("login")
                showDialog(
                    changed
                        ? testi.auth.passwordCambiata
                        : testi.auth.nessunaConferma,
                    changed
                        ? testi.auth.oraAccediConLaNuova
                        : testi.auth.ilRegistroNonHaRisposto2,
                )
            } else {
                await PendingPassword.clear()
                showDialog(testi.auth.passwordNonCambiata, friendlyError(error))
            }
        } finally {
            setIsLoading(false)
        }
    }

    const stepNumber = { login: 0, dati: 1, mail: 2, cambia: 3 }[step]
    const title = {
        login: appName?.trim() || testi.auth.registroAxios,
        dati: testi.auth.reimpostaLaPassword,
        mail: testi.auth.controllaLaPosta,
        cambia: testi.auth.nuovaPassword,
    }[step]
    const secondary = { color: colors.textSecondary }

    const userField = (
        <AuthField
            label={testi.comuni.codiceUtente}
            theme={theme}
            value={username}
            onChangeText={(text) => {
                setTyped(true)
                setUsername(text)
            }}
            placeholder={testi.auth.inserisciCodiceUtente}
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
                            accessibilityLabel={riempi(testi.auth.passo, {
                                numero: stepNumber,
                            })}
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
                            {waiting && (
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
                                            styles.helpTitle,
                                            { color: colors.textPrimary },
                                        ]}
                                    >
                                        {testi.auth.accessoSalvato}
                                    </Text>
                                    <Text
                                        style={[
                                            styles.text,
                                            { color: colors.textPrimary },
                                        ]}
                                    >
                                        {maintenanceText()}{" "}
                                        {testi.auth.entriDaSoloAppenaRiapre}
                                    </Text>
                                </View>
                            )}
                            {((notice && !waiting) || installFirst) && (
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
                                            testi.auth.primaDiAccedereAggiungiL}
                                    </Text>
                                    {!notice &&
                                        link(testi.auth.fammiVedereCome, () =>
                                            window.location.assign("/installa"),
                                        )}
                                </View>
                            )}
                            <Text style={[styles.subtitle, secondary]}>
                                {testi.auth.accediConLeStesseCredenziali}
                            </Text>
                            {userField}
                            <AuthField
                                label={testi.comuni.password}
                                theme={theme}
                                password
                                value={password}
                                onChangeText={(text) => {
                                    setTyped(true)
                                    setPassword(text)
                                }}
                                placeholder={testi.auth.inserisciPassword}
                                autoComplete="current-password"
                                textContentType="password"
                                importantForAutofill="yes"
                                editable={!isLoading}
                                onSubmitEditing={() => handleLogin()}
                            />
                            <ActionButton
                                label={
                                    waiting && typed
                                        ? testi.auth.salvaLeModifiche
                                        : testi.auth.accedi
                                }
                                theme={theme}
                                loading={isLoading}
                                onPress={() => handleLogin()}
                            />
                            {firstLogin === false &&
                                link(testi.auth.passwordDimenticata, () =>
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
                                        {testi.auth.nonRicordiLaPassword}
                                    </Text>
                                    <Text style={[styles.text, secondary]}>
                                        {testi.auth.puoiReimpostarlaDaQui}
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
                                        label={testi.auth.reimpostaLaPassword}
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
                                {testi.auth.appNonUfficialeEOpen}{" "}
                                <Text
                                    style={styles.noticeLink}
                                    onPress={() => Linking.openURL(SOURCE_URL)}
                                >
                                    {testi.auth.codiceSorgente}
                                </Text>
                            </Text>
                        </>
                    )}

                    {step === "dati" && (
                        <>
                            <Text style={[styles.subtitle, secondary]}>
                                {testi.auth.axiosTiInviaPerEmail}
                            </Text>
                            {userField}
                            <AuthField
                                label={testi.auth.emailRegistrataAScuola}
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
                                        ? riempi(testi.auth.invioA, {
                                              completeEmail:
                                                  completeEmail(email),
                                          })
                                        : testi.auth.perLEmailDellaScuola
                                }
                            />
                            <ActionButton
                                label={testi.auth.inviaLaPasswordTemporanea}
                                theme={theme}
                                loading={isLoading}
                                onPress={handleReset}
                            />
                            {link(testi.auth.tornaAllAccesso, backToLogin)}
                        </>
                    )}

                    {step === "mail" && (
                        <>
                            <Text style={[styles.subtitle, secondary]}>
                                {testi.auth.laPasswordTemporaneaEStata}{" "}
                                <Text style={{ color: colors.textPrimary }}>
                                    {email}
                                </Text>
                                {testi.auth.copialaETornaQuiVa}
                            </Text>
                            <ActionButton
                                label={testi.auth.apriLaPosta}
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
                                    label={testi.auth.usaLaPasswordCopiata}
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
                                label={testi.auth.oppureScrivilaQui}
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
                                placeholder={testi.auth.passwordTemporanea}
                                autoComplete="off"
                                editable={!isLoading}
                                onSubmitEditing={() => handleLogin()}
                            />
                            <ActionButton
                                label={testi.auth.continua}
                                variant="secondary"
                                theme={theme}
                                loading={isLoading}
                                disabled={!password.trim()}
                                onPress={() => handleLogin()}
                            />
                            <Text style={[styles.notice, secondary]}>
                                {testi.auth.nonArrivaAspettaQualcheMinuto}
                            </Text>
                            {link(testi.auth.richiediUnAltraMail, () =>
                                goTo("dati"),
                            )}
                            {link(testi.auth.tornaAllAccesso, backToLogin)}
                        </>
                    )}

                    {step === "cambia" && (
                        <>
                            <Text style={[styles.subtitle, secondary]}>
                                {testi.auth.scegliUnaNuovaPassword}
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
                                            {testi.auth.creataPerTeNonDevi}
                                        </Text>
                                    </View>
                                    <ActionButton
                                        label={testi.auth.usaQuestaEdEntra}
                                        theme={theme}
                                        loading={isLoading}
                                        onPress={() => handleChange(generated)}
                                    />
                                    {link(
                                        testi.auth.preferiscoSceglierlaIo,
                                        () => setGenerated(null),
                                    )}
                                </>
                            ) : (
                                <>
                                    <AuthField
                                        label={testi.auth.nuovaPassword}
                                        theme={theme}
                                        password
                                        value={newPassword}
                                        onChangeText={setNewPassword}
                                        placeholder={testi.auth.nuovaPassword}
                                        autoComplete="new-password"
                                        textContentType="newPassword"
                                        hint={
                                            testi.auth.axiosNonAccettaLeUltime
                                        }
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
                                                    accessibilityLabel={`${label}: ${done ? testi.auth.si : "no"}`}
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
                                        label={testi.auth.ripetiLaNuovaPassword}
                                        theme={theme}
                                        password
                                        value={repeated}
                                        onChangeText={setRepeated}
                                        placeholder={
                                            testi.auth.ripetiLaNuovaPassword
                                        }
                                        autoComplete="new-password"
                                        textContentType="newPassword"
                                        editable={!isLoading}
                                        hint={
                                            repeated && repeated !== newPassword
                                                ? testi.auth
                                                      .leDuePasswordNonSono
                                                : undefined
                                        }
                                    />
                                    <ActionButton
                                        label={testi.auth.salvaEdEntra}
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
                                    {link(testi.auth.crealaPerMe, () =>
                                        setGenerated(generatePassword()),
                                    )}
                                </>
                            )}
                            {link(testi.auth.tornaAllAccesso, backToLogin)}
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
