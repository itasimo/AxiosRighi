// Al posto di un elenco che non c'e': sta caricando, non e' arrivato, oppure
// e' davvero vuoto. Tre casi diversi: "nessun voto" quando manca internet
// farebbe credere una cosa falsa.
import React from "react"
import { StyleSheet, Text, View } from "react-native"
import { getColors, type ThemeMode } from "../constants/colors"
import { ActionButton, SkeletonList } from "./ui"

export type LoadStatus = "loading" | "ok" | "error"

export const ListState: React.FC<{
    status: LoadStatus
    /** Frase se non c'e' nulla. */
    empty: string
    onRetry: () => void
    theme: ThemeMode
}> = ({ status, empty, onRetry, theme }) => {
    const colors = getColors(theme)
    if (status === "loading") return <SkeletonList theme={theme} count={4} />
    return (
        <View style={styles.box}>
            <Text style={[styles.text, { color: colors.textSecondary }]}>
                {status === "error"
                    ? "Non riesco a caricare questa pagina. Controlla internet e riprova."
                    : empty}
            </Text>
            {status === "error" && (
                <ActionButton
                    label="Riprova"
                    icon="refresh"
                    variant="outline"
                    theme={theme}
                    onPress={onRetry}
                />
            )}
        </View>
    )
}

const styles = StyleSheet.create({
    box: { paddingHorizontal: 28, paddingVertical: 36, gap: 16 },
    text: { fontSize: 14, lineHeight: 21, textAlign: "center" },
})
