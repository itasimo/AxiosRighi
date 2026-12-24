// Al posto di un elenco che non c'e': sta caricando, non e' arrivato, oppure
// e' davvero vuoto. Tre casi diversi: "nessun voto" quando manca internet
// farebbe credere una cosa falsa.
import { testi } from "../testi"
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
                    ? testi.listState.nonRiescoACaricareQuesta
                    : empty}
            </Text>
            {status === "error" && (
                <ActionButton
                    label={testi.comuni.riprova}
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
