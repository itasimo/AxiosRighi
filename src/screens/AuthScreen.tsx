import React, { useState, useEffect } from "react"
import {
    View,
    Text,
    TextInput,
    TouchableOpacity,
    StyleSheet,
    ActivityIndicator,
    KeyboardAvoidingView,
    Linking,
    Platform,
} from "react-native"
import {
    SecureAuthService,
    DEFAULT_CODICE_FISCALE,
} from "../services/secureAuth"
import { showDialog } from "../components/Dialog"
import { ApiService } from "../services/apiService"
import { getColors, ThemeMode } from "../constants/colors"

const SOURCE_URL = "https://github.com/itasimo/AxiosRighi"

interface AuthScreenProps {
    onLoginSuccess: () => void
    theme?: ThemeMode
    /** Nome app personalizzato (null/assente = predefinito). */
    appName?: string | null
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
    onLoginSuccess,
    theme = "dark",
    appName,
}) => {
    const [username, setUsername] = useState("")
    const [password, setPassword] = useState("")
    const [isLoading, setIsLoading] = useState(false)
    const colors = getColors(theme)

    useEffect(() => {
        ;(async () => {
            const saved = await SecureAuthService.getCredentials()
            if (saved.username) setUsername(saved.username)
            if (saved.password) setPassword(saved.password)
        })()
    }, [])

    const handleLogin = async () => {
        if (!username.trim() || !password.trim()) {
            showDialog(
                "Campi obbligatori",
                "Inserisci Codice Utente e Password.",
            )
            return
        }

        setIsLoading(true)
        try {
            // Codice Fiscale is hardcoded as requested
            await ApiService.login(
                DEFAULT_CODICE_FISCALE,
                username.trim(),
                password.trim(),
            )
            await SecureAuthService.saveCredentials(
                DEFAULT_CODICE_FISCALE,
                username.trim(),
                password.trim(),
            )
            onLoginSuccess()
        } catch (error: any) {
            showDialog(
                "Errore di Accesso",
                error?.message ||
                    "Credenziali non valide o errore di connessione.",
            )
        } finally {
            setIsLoading(false)
        }
    }

    return (
        <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            style={[styles.container, { backgroundColor: colors.background }]}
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
                <Text style={[styles.title, { color: colors.textPrimary }]}>
                    {appName && appName.trim()
                        ? appName.trim()
                        : "Registro Axios"}
                </Text>
                <Text
                    style={[styles.subtitle, { color: colors.textSecondary }]}
                >
                    Accedi con le tue credenziali
                </Text>

                <View style={styles.inputGroup}>
                    <Text
                        style={[styles.label, { color: colors.textSecondary }]}
                    >
                        CODICE UTENTE
                    </Text>
                    <TextInput
                        style={[
                            styles.input,
                            {
                                backgroundColor: colors.cardAlt,
                                borderColor: colors.border,
                                color: colors.textPrimary,
                            },
                        ]}
                        value={username}
                        onChangeText={setUsername}
                        placeholder="Inserisci codice utente"
                        placeholderTextColor={colors.textSecondary}
                        autoCapitalize="none"
                        autoCorrect={false}
                        autoComplete="username"
                        textContentType="username"
                        importantForAutofill="yes"
                    />
                </View>

                <View style={styles.inputGroup}>
                    <Text
                        style={[styles.label, { color: colors.textSecondary }]}
                    >
                        PASSWORD
                    </Text>
                    <TextInput
                        style={[
                            styles.input,
                            {
                                backgroundColor: colors.cardAlt,
                                borderColor: colors.border,
                                color: colors.textPrimary,
                            },
                        ]}
                        value={password}
                        onChangeText={setPassword}
                        placeholder="Inserisci password"
                        placeholderTextColor={colors.textSecondary}
                        autoCapitalize="none"
                        autoCorrect={false}
                        secureTextEntry
                        autoComplete="current-password"
                        textContentType="password"
                        importantForAutofill="yes"
                    />
                </View>

                <TouchableOpacity
                    style={[
                        styles.button,
                        { backgroundColor: colors.textPrimary },
                        isLoading && styles.buttonDisabled,
                    ]}
                    onPress={handleLogin}
                    disabled={isLoading}
                >
                    {isLoading ? (
                        <ActivityIndicator color={colors.card} />
                    ) : (
                        <Text
                            style={[styles.buttonText, { color: colors.card }]}
                        >
                            Accedi
                        </Text>
                    )}
                </TouchableOpacity>

                <Text style={[styles.notice, { color: colors.textSecondary }]}>
                    App non ufficiale e open source, non affiliata ad Axios
                    Italia né alla scuola. Le credenziali restano salvate solo
                    su questo dispositivo e servono solo per accedere al
                    registro Axios.{" "}
                    <Text
                        style={styles.noticeLink}
                        onPress={() => Linking.openURL(SOURCE_URL)}
                    >
                        Codice sorgente
                    </Text>
                </Text>
            </View>
        </KeyboardAvoidingView>
    )
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        justifyContent: "center",
        padding: 20,
    },
    card: {
        borderRadius: 16,
        padding: 24,
        borderWidth: 1,
    },
    title: {
        fontSize: 24,
        fontWeight: "bold",
        marginBottom: 4,
    },
    subtitle: {
        fontSize: 14,
        marginBottom: 24,
    },
    inputGroup: {
        marginBottom: 16,
    },
    label: {
        fontSize: 11,
        fontWeight: "700",
        marginBottom: 6,
        letterSpacing: 0.5,
    },
    input: {
        borderRadius: 8,
        paddingHorizontal: 14,
        paddingVertical: 12,
        fontSize: 15,
        borderWidth: 1,
    },
    button: {
        borderRadius: 8,
        paddingVertical: 14,
        alignItems: "center",
        marginTop: 12,
    },
    buttonDisabled: {
        opacity: 0.6,
    },
    buttonText: {
        fontSize: 16,
        fontWeight: "bold",
    },
    notice: {
        fontSize: 12,
        lineHeight: 17,
        marginTop: 18,
        textAlign: "center",
    },
    noticeLink: {
        textDecorationLine: "underline",
    },
})
