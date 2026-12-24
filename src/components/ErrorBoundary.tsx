// Un errore in una schermata non deve chiudere tutta l'app: al suo posto un
// messaggio e "Riprova", con le altre sezioni ancora utilizzabili.
import React from "react"
import { StyleSheet, Text, View } from "react-native"
import { getColors, type ThemeMode } from "../constants/colors"
import { ErrorReporter } from "../services/diagnostics"
import { ActionButton } from "./ui"

interface Props {
    theme: ThemeMode
    /** Schermata, per la segnalazione. */
    name: string
    children: React.ReactNode
}

export class ErrorBoundary extends React.Component<Props, { failed: boolean }> {
    state = { failed: false }

    static getDerivedStateFromError() {
        return { failed: true }
    }

    componentDidCatch(error: unknown) {
        ErrorReporter.report(error, {
            context: "schermata " + this.props.name,
        }).catch(() => {})
    }

    render() {
        if (!this.state.failed) return this.props.children
        const colors = getColors(this.props.theme)
        return (
            <View style={[styles.box, { backgroundColor: colors.background }]}>
                <Text style={[styles.title, { color: colors.textPrimary }]}>
                    Questa pagina non si è aperta
                </Text>
                <Text style={[styles.text, { color: colors.textSecondary }]}>
                    Il resto dell'app funziona. Riprova, oppure apri un'altra
                    sezione.
                </Text>
                <ActionButton
                    label="Riprova"
                    icon="refresh"
                    theme={this.props.theme}
                    onPress={() => this.setState({ failed: false })}
                />
            </View>
        )
    }
}

const styles = StyleSheet.create({
    box: { flex: 1, justifyContent: "center", padding: 28, gap: 12 },
    title: { fontSize: 18, fontWeight: "bold", textAlign: "center" },
    text: { fontSize: 14, lineHeight: 20, textAlign: "center" },
})
