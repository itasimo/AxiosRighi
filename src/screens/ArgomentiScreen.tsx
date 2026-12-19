import React, { useCallback, useEffect, useMemo, useState } from "react"
import { View, Text, StyleSheet, ScrollView } from "react-native"
import { RefreshControl } from "../components/RefreshControl"
import { PressableScale, SkeletonList } from "../components/ui"
import { ApiService } from "../services/apiService"
import { UniversalCard } from "../components/UniversalCard"
import { getColors, ThemeMode } from "../constants/colors"

const parseDay = (value?: string): number => {
    if (!value) return 0
    const parts = value.split("/")
    if (parts.length === 3) {
        return new Date(
            parseInt(parts[2]),
            parseInt(parts[1]) - 1,
            parseInt(parts[0]),
        ).getTime()
    }
    const parsed = new Date(value).getTime()
    return isNaN(parsed) ? 0 : parsed
}

const MONTHS = [
    "Gennaio",
    "Febbraio",
    "Marzo",
    "Aprile",
    "Maggio",
    "Giugno",
    "Luglio",
    "Agosto",
    "Settembre",
    "Ottobre",
    "Novembre",
    "Dicembre",
]
const DAY = 24 * 60 * 60 * 1000

type DateFilter = { key: string; label: string; test: (ms: number) => boolean }

const Chips: React.FC<{
    items: { key: string; label: string }[]
    selected: string
    onSelect: (key: string) => void
    colors: ReturnType<typeof getColors>
}> = ({ items, selected, onSelect, colors }) => (
    <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}
    >
        {items.map((item) => {
            const active = item.key === selected
            return (
                <PressableScale
                    key={item.key}
                    onPress={() => onSelect(item.key)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[
                        styles.chip,
                        {
                            backgroundColor: active
                                ? colors.accent
                                : colors.card,
                            borderColor: active ? colors.accent : colors.border,
                        },
                    ]}
                >
                    <Text
                        style={[
                            styles.chipText,
                            {
                                color: active
                                    ? "#FFFFFF"
                                    : colors.textSecondary,
                            },
                        ]}
                    >
                        {item.label}
                    </Text>
                </PressableScale>
            )
        })}
    </ScrollView>
)

export const ArgomentiScreen: React.FC<{ theme?: ThemeMode }> = ({
    theme = "dark",
}) => {
    const [data, setData] = useState<any[]>(
        () => ApiService.peek("argomenti") ?? [],
    )
    const [loading, setLoading] = useState(() => !ApiService.peek("argomenti"))
    const [refreshing, setRefreshing] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const colors = getColors(theme)

    const loadData = useCallback(async () => {
        try {
            setError(null)
            setData(await ApiService.getArgomenti())
        } catch (e: any) {
            console.warn(e)
            setError("Impossibile caricare gli argomenti.")
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        loadData()
    }, [loadData])

    const onRefresh = async () => {
        setRefreshing(true)
        await loadData()
        setRefreshing(false)
    }

    const [subject, setSubject] = useState("Tutte")
    const [period, setPeriod] = useState("all")

    const subjects = useMemo(() => {
        const set = new Set<string>()
        for (const item of data) if (item?.materia) set.add(item.materia)
        return [
            "Tutte",
            ...Array.from(set).sort((a, b) => a.localeCompare(b, "it")),
        ]
    }, [data])

    const dateFilters = useMemo<DateFilter[]>(() => {
        const now = new Date()
        const today = new Date(
            now.getFullYear(),
            now.getMonth(),
            now.getDate(),
        ).getTime()
        const filters: DateFilter[] = [
            { key: "all", label: "Tutte le date", test: () => true },
            {
                key: "7",
                label: "Ultimi 7 giorni",
                test: (ms) => ms > today - 7 * DAY,
            },
            {
                key: "30",
                label: "Ultimi 30 giorni",
                test: (ms) => ms > today - 30 * DAY,
            },
        ]
        // One chip per month that has lessons, newest first.
        const months = new Map<string, number>()
        for (const item of data) {
            const ms = parseDay(item?.giorno)
            if (!ms) continue
            const d = new Date(ms)
            const key = d.getFullYear() + "-" + d.getMonth()
            if (!months.has(key)) months.set(key, ms)
        }
        Array.from(months.entries())
            .sort((a, b) => b[1] - a[1])
            .forEach(([key, ms]) => {
                const d = new Date(ms)
                const y = d.getFullYear()
                const m = d.getMonth()
                filters.push({
                    key: "m" + key,
                    label: MONTHS[m] + " " + y,
                    test: (v) => {
                        const x = new Date(v)
                        return x.getFullYear() === y && x.getMonth() === m
                    },
                })
            })
        return filters
    }, [data])

    // Fall back to "all" if a filter disappeared after a refresh.
    const activeSubject = subjects.includes(subject) ? subject : "Tutte"
    const activePeriod =
        dateFilters.find((f) => f.key === period) ?? dateFilters[0]
    const filtering = activeSubject !== "Tutte" || activePeriod.key !== "all"

    const filtered = data.filter(
        (item) =>
            (activeSubject === "Tutte" || item?.materia === activeSubject) &&
            activePeriod.test(parseDay(item?.giorno)),
    )

    const groups: { giorno: string; items: any[] }[] = []
    for (const item of filtered) {
        const g = item?.giorno || ""
        const existing = groups.find((x) => x.giorno === g)
        if (existing) existing.items.push(item)
        else groups.push({ giorno: g, items: [item] })
    }
    groups.sort((a, b) => parseDay(b.giorno) - parseDay(a.giorno))

    return (
        <ScrollView
            style={[styles.container, { backgroundColor: colors.background }]}
            refreshControl={
                <RefreshControl
                    refreshing={refreshing}
                    onRefresh={onRefresh}
                    tintColor={colors.textPrimary}
                />
            }
        >
            <View style={styles.header}>
                <Text style={[styles.title, { color: colors.textPrimary }]}>
                    Argomenti
                </Text>
            </View>

            {data.length > 0 && (
                <View style={styles.filters}>
                    <Chips
                        items={subjects.map((s) => ({ key: s, label: s }))}
                        selected={activeSubject}
                        onSelect={setSubject}
                        colors={colors}
                    />
                    <Chips
                        items={dateFilters}
                        selected={activePeriod.key}
                        onSelect={setPeriod}
                        colors={colors}
                    />
                    {filtering && (
                        <View style={styles.summaryRow}>
                            <Text
                                style={[
                                    styles.summary,
                                    { color: colors.textSecondary },
                                ]}
                            >
                                {filtered.length === 1
                                    ? "1 argomento"
                                    : filtered.length + " argomenti"}
                            </Text>
                            <PressableScale
                                onPress={() => {
                                    setSubject("Tutte")
                                    setPeriod("all")
                                }}
                                accessibilityRole="button"
                                hitSlop={8}
                            >
                                <Text
                                    style={[
                                        styles.reset,
                                        { color: colors.accent },
                                    ]}
                                >
                                    Rimuovi filtri
                                </Text>
                            </PressableScale>
                        </View>
                    )}
                </View>
            )}

            {loading ? (
                <SkeletonList
                    theme={theme}
                    count={4}
                    style={{ paddingHorizontal: 0 }}
                />
            ) : error ? (
                <Text style={[styles.empty, { color: colors.danger }]}>
                    {error}
                </Text>
            ) : groups.length === 0 ? (
                <Text style={[styles.empty, { color: colors.textSecondary }]}>
                    {filtering
                        ? "Nessun argomento con questi filtri."
                        : "Nessun argomento registrato."}
                </Text>
            ) : (
                groups.map((group) => (
                    <View key={group.giorno}>
                        <Text
                            style={[
                                styles.dayLabel,
                                { color: colors.textPrimary },
                            ]}
                        >
                            {group.giorno}
                        </Text>
                        {group.items.map((item: any, idx: number) => {
                            const ore = Array.isArray(item?.ore)
                                ? item.ore.filter((o: any) =>
                                      String(o || "").trim(),
                                  )
                                : []
                            return (
                                <UniversalCard
                                    key={(item?.id || "arg") + "-" + idx}
                                    subject={item?.materia || "Materia"}
                                    date={
                                        ore.length
                                            ? "Ora " + ore.join(", ")
                                            : ""
                                    }
                                    content={
                                        item?.argomento ||
                                        "Nessun argomento indicato."
                                    }
                                    type={item?.materia}
                                    theme={theme}
                                />
                            )
                        })}
                    </View>
                ))
            )}
        </ScrollView>
    )
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    header: { padding: 20, paddingBottom: 6 },
    title: { fontSize: 22, fontWeight: "bold" },
    filters: { gap: 8, marginTop: 6 },
    chipRow: { paddingHorizontal: 16, gap: 8 },
    chip: {
        paddingHorizontal: 14,
        paddingVertical: 7,
        borderRadius: 16,
        borderWidth: 1,
    },
    chipText: { fontSize: 13, fontWeight: "700" },
    summaryRow: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        paddingHorizontal: 20,
    },
    summary: { fontSize: 12, fontWeight: "600" },
    reset: { fontSize: 12, fontWeight: "800" },
    empty: { padding: 20, fontStyle: "italic", textAlign: "center" },
    dayLabel: {
        fontSize: 18,
        fontWeight: "800",
        paddingHorizontal: 20,
        marginTop: 18,
        marginBottom: 4,
    },
})
