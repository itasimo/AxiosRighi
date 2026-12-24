// Barra mostrata mentre si guarda un anno scolastico passato.
// Un tocco torna all'anno corrente.
import { riempi, testi } from "../testi"
import React from "react"
import { Pressable, StyleSheet, Text } from "react-native"
import { getColors, type ThemeMode } from "../constants/colors"
import { SchoolYear } from "../services/schoolYear"
import { AppIcon } from "./AppIcon"

export const SchoolYearBanner: React.FC<{
    theme?: ThemeMode
    year: string | null
}> = ({ theme = "dark", year }) => {
    const colors = getColors(theme)
    if (!year) return null
    return (
        <Pressable
            onPress={() => SchoolYear.select(null)}
            accessibilityRole="button"
            accessibilityLabel={riempi(
                testi.schoolYearBanner.staiGuardandoLAnnoTocca,
                { year },
            )}
            style={[
                styles.bar,
                {
                    backgroundColor: colors.accent + "26",
                    borderColor: colors.accent,
                },
            ]}
        >
            <AppIcon name="history" size={13} color={colors.accent} />
            <Text style={[styles.text, { color: colors.textPrimary }]}>
                {riempi(testi.schoolYearBanner.annoToccaPerTornareAll, {
                    year,
                })}
            </Text>
        </Pressable>
    )
}

const styles = StyleSheet.create({
    bar: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        borderBottomWidth: 1,
        paddingVertical: 6,
    },
    text: { fontSize: 12, fontWeight: "600" },
})
