// Impostazioni: colore di ogni materia. Quello automatico dipende dal nome
// (utils/colorHasher.ts); una scelta qui vale in tutta l'app.
import { riempi, testi } from "../testi"
import React, { useState } from "react"
import { StyleSheet, Text, TouchableOpacity, View } from "react-native"
import { ACCENT_PALETTE, getColors, type ThemeMode } from "../constants/colors"
import { getSubjectColor, knownSubjects } from "../utils/colorHasher"
import { subjectKey } from "../utils/subjects"
import { AppIcon } from "./AppIcon"

const PALETTE = [
    ...ACCENT_PALETTE.flatMap((a) =>
        a.color ? [{ name: a.name, color: a.color }] : [],
    ),
    { name: "Giallo", color: "#EAB308" },
    { name: "Lime", color: "#84CC16" },
    { name: "Marrone", color: "#A16207" },
    { name: "Grigio", color: "#94A3B8" },
]

export const SubjectColors: React.FC<{
    theme: ThemeMode
    value: Record<string, string>
    onChange: (value: Record<string, string>) => void
}> = ({ theme, value, onChange }) => {
    const colors = getColors(theme)
    const [subjects] = useState(knownSubjects)
    const [open, setOpen] = useState<string | null>(null)

    if (subjects.length === 0)
        return (
            <Text style={[styles.note, { color: colors.textSecondary }]}>
                {testi.subjectColors.leMaterieCompaionoQuiDopo}
            </Text>
        )

    const choose = (subject: string, color: string | null) => {
        const next = { ...value }
        if (color) next[subjectKey(subject)] = color
        else delete next[subjectKey(subject)]
        onChange(next)
    }

    return (
        <>
            <Text style={[styles.note, { color: colors.textSecondary }]}>
                {testi.subjectColors.ogniMateriaHaGiaUn}
            </Text>
            {subjects.map((subject) => {
                const own = value[subjectKey(subject)] ?? null
                const isOpen = open === subject
                return (
                    <View
                        key={subject}
                        style={[styles.item, { borderColor: colors.border }]}
                    >
                        <TouchableOpacity
                            onPress={() => setOpen(isOpen ? null : subject)}
                            accessibilityRole="button"
                            accessibilityLabel={riempi(
                                testi.subjectColors.coloreDi,
                                { subject },
                            )}
                            accessibilityState={{ expanded: isOpen }}
                            style={styles.head}
                        >
                            <View
                                style={[
                                    styles.dot,
                                    {
                                        backgroundColor:
                                            own ?? getSubjectColor(subject, {}),
                                    },
                                ]}
                            />
                            <Text
                                style={[
                                    styles.name,
                                    { color: colors.textPrimary },
                                ]}
                            >
                                {subject}
                            </Text>
                            <AppIcon
                                name={isOpen ? "caret-down" : "caret-right"}
                                size={14}
                                color={colors.textSecondary}
                            />
                        </TouchableOpacity>
                        {isOpen && (
                            <View style={styles.palette}>
                                <TouchableOpacity
                                    onPress={() => choose(subject, null)}
                                    accessibilityRole="button"
                                    accessibilityLabel={
                                        testi.subjectColors.automatico
                                    }
                                    accessibilityState={{ selected: !own }}
                                    style={[
                                        styles.auto,
                                        {
                                            borderColor: own
                                                ? colors.border
                                                : colors.textPrimary,
                                        },
                                    ]}
                                >
                                    <Text
                                        style={{
                                            color: colors.textPrimary,
                                            fontSize: 12,
                                            fontWeight: "600",
                                        }}
                                    >
                                        {testi.subjectColors.automatico}
                                    </Text>
                                </TouchableOpacity>
                                {PALETTE.map((p) => (
                                    <TouchableOpacity
                                        key={p.color}
                                        onPress={() => choose(subject, p.color)}
                                        accessibilityRole="button"
                                        accessibilityLabel={p.name}
                                        accessibilityState={{
                                            selected: own === p.color,
                                        }}
                                        style={[
                                            styles.swatch,
                                            {
                                                backgroundColor: p.color,
                                                borderColor:
                                                    own === p.color
                                                        ? colors.textPrimary
                                                        : "transparent",
                                            },
                                        ]}
                                    />
                                ))}
                            </View>
                        )}
                    </View>
                )
            })}
        </>
    )
}

const styles = StyleSheet.create({
    note: { fontSize: 13, lineHeight: 18, marginVertical: 12 },
    item: { borderTopWidth: StyleSheet.hairlineWidth },
    head: {
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 48,
    },
    dot: { width: 20, height: 20, borderRadius: 10 },
    name: { flex: 1, fontSize: 14, fontWeight: "600" },
    palette: {
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 10,
        paddingBottom: 14,
    },
    swatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 3 },
    auto: {
        height: 36,
        borderRadius: 18,
        borderWidth: 2,
        paddingHorizontal: 14,
        justifyContent: "center",
    },
})
