import { riempi, testi } from "../testi"
import React, { useCallback, useEffect, useState } from "react"
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    useWindowDimensions,
} from "react-native"
import { RefreshControl } from "../components/RefreshControl"
import { SchoolYear } from "../services/schoolYear"
import { ListState, type LoadStatus } from "../components/ListState"
import { ApiService } from "../services/apiService"
import { StorageService } from "../services/storage"
import { getColors, ThemeMode } from "../constants/colors"
import { getSubjectColor, textOn } from "../utils/colorHasher"

const DAY_ORDER = ["lun", "mar", "mer", "gio", "ven", "sab"]
const DAY_LABEL: { [k: string]: string } = {
    lun: testi.comuni.lun,
    mar: testi.comuni.mar,
    mer: testi.comuni.mer,
    gio: testi.comuni.gio,
    ven: testi.comuni.ven,
    sab: testi.comuni.sab,
}

const dayKey = (g: string): string =>
    String(g || "")
        .toLowerCase()
        .replace(/[^a-z]/g, "")
        .slice(0, 3)

const minutesOf = (ora: string): number => {
    const s = String(ora || "")
        .replace(",", ":")
        .trim()
    const parts = s.split(":")
    if (parts.length >= 2) {
        const h = parseInt(parts[0], 10)
        const m = parseInt(parts[1], 10)
        if (!isNaN(h) && !isNaN(m)) return h * 60 + m
    }
    return 0
}

const fmt = (mins: number): string => {
    const h = Math.floor(mins / 60)
    const m = mins % 60
    return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0")
}

export const OrarioScreen: React.FC<{ theme?: ThemeMode }> = ({
    theme = "dark",
}) => {
    const [data, setData] = useState<any[]>(() => {
        const school = ApiService.peek("orarioScuola")
        return school?.length ? school : (ApiService.peek("orario") ?? [])
    })
    const [status, setStatus] = useState<LoadStatus>("loading")
    const [className, setClassName] = useState<string | null>(null)
    const [refreshing, setRefreshing] = useState(false)
    const colors = getColors(theme)
    const { width } = useWindowDimensions()
    /** Celle con la linea colorata o colorate per intero. */
    const [full, setFull] = useState(false)
    useEffect(() => {
        StorageService.getUserSettings().then((s) =>
            setFull(s.orarioStyle === "pieno"),
        )
    }, [])

    const loadData = useCallback(async () => {
        try {
            setClassName(await StorageService.getStudentClass())
            let rows: any[] = []
            try {
                rows = await ApiService.getOrarioFromSchool()
            } catch (e) {
                console.warn("orario scuola:", e)
            }
            if (!rows || rows.length === 0) {
                rows = await ApiService.getOrario()
            }
            setData(Array.isArray(rows) ? rows : [])
            setStatus("ok")
        } catch (e) {
            console.warn("orario:", e)
            setStatus((now) => (now === "ok" ? now : "error"))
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

    const byDay: { [k: string]: { [t: string]: any } } = {}
    const times = new Set<string>()
    for (const day of data) {
        const key = dayKey(day?.giorno)
        if (!byDay[key]) byDay[key] = {}
        const lessons = Array.isArray(day?.orario) ? day.orario : []
        for (const l of lessons) {
            const ora = String(l?.ora || "")
            if (!ora) continue
            const norm = fmt(minutesOf(ora))
            times.add(norm)
            byDay[key][norm] = l
        }
    }
    const todayKey = DAY_ORDER[(new Date().getDay() + 6) % 7]
    const dayKeys = DAY_ORDER.filter((k) => !!byDay[k])
    const slots = Array.from(times).sort((a, b) => minutesOf(a) - minutesOf(b))

    // Intervalli fissi: il primo inizia alle 11:05; il secondo (solo per le
    // classi con 7h) inizia alle 14:05, quando le classi con 6h escono.
    interface Row {
        kind: "slot" | "break"
        start: number
        end: number
    }
    const breakByEnd: { [t: string]: { start: number; end: number } } = {}
    const addBreak = (startStr: string, endStr: string) => {
        breakByEnd[fmt(minutesOf(endStr))] = {
            start: minutesOf(startStr),
            end: minutesOf(endStr),
        }
    }
    addBreak("11:05", "11:20")
    if (slots.some((s) => minutesOf(s) >= minutesOf("14:15"))) {
        addBreak("14:05", "14:15")
    }

    const breakList = Object.keys(breakByEnd).map((k) => breakByEnd[k])

    const rows: Row[] = []
    for (let i = 0; i < slots.length; i++) {
        const start = minutesOf(slots[i])
        let next = i + 1 < slots.length ? minutesOf(slots[i + 1]) : start + 55
        for (const b of breakList) {
            if (b.start > start && b.start < next) next = b.start
        }
        const br = breakByEnd[slots[i]]
        if (br) rows.push({ kind: "break", start: br.start, end: br.end })
        rows.push({ kind: "slot", start, end: next })
    }

    const timeW = 48
    const hPad = 12
    const nDays = Math.max(dayKeys.length, 1)
    const cellW = Math.max(46, Math.floor((width - hPad * 2 - timeW) / nDays))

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
                    {testi.comuni.orario}
                </Text>
                {className ? (
                    <Text
                        style={[
                            styles.subtitle,
                            { color: colors.textSecondary },
                        ]}
                    >
                        {riempi(testi.orario.classe, { className })}
                    </Text>
                ) : null}
            </View>

            {dayKeys.length === 0 || slots.length === 0 ? (
                <ListState
                    status={status}
                    empty={
                        SchoolYear.isPast()
                            ? testi.orario.lOrarioDegliAnniPassati
                            : testi.orario.lOrarioDellaTuaClasse
                    }
                    onRetry={loadData}
                    theme={theme}
                />
            ) : (
                // Sugli schermi stretti la tabella scorre di lato.
                <ScrollView
                    horizontal
                    contentContainerStyle={{
                        flexDirection: "column",
                        paddingHorizontal: hPad,
                        paddingBottom: 28,
                    }}
                >
                    <View style={styles.row}>
                        <View style={{ width: timeW }} />
                        {dayKeys.map((k) => (
                            <View
                                key={k}
                                style={[
                                    styles.headerCell,
                                    {
                                        width: cellW,
                                        borderColor: colors.border,
                                        backgroundColor:
                                            k === todayKey
                                                ? colors.todayColumn
                                                : colors.cardAlt,
                                    },
                                ]}
                            >
                                <Text
                                    style={[
                                        styles.headerText,
                                        { color: colors.textPrimary },
                                    ]}
                                >
                                    {DAY_LABEL[k]}
                                </Text>
                            </View>
                        ))}
                    </View>

                    {rows.map((row, ri) => {
                        if (row.kind === "break") {
                            return (
                                <View key={"b" + ri} style={styles.row}>
                                    <View
                                        style={{
                                            width: timeW,
                                            justifyContent: "center",
                                        }}
                                    >
                                        <Text
                                            style={[
                                                styles.breakTime,
                                                { color: colors.textSecondary },
                                            ]}
                                        >
                                            {fmt(row.start)}
                                        </Text>
                                    </View>
                                    <View
                                        style={[
                                            styles.breakCell,
                                            {
                                                width: cellW * dayKeys.length,
                                                borderColor: colors.border,
                                            },
                                        ]}
                                    >
                                        <Text
                                            style={[
                                                styles.breakText,
                                                { color: colors.textSecondary },
                                            ]}
                                        >
                                            {testi.orario.intervallo}
                                        </Text>
                                    </View>
                                </View>
                            )
                        }
                        const startStr = fmt(row.start)
                        const endStr = fmt(row.end)
                        return (
                            <View key={"s" + ri} style={styles.row}>
                                <View
                                    style={[
                                        styles.timeCell,
                                        {
                                            width: timeW,
                                            borderColor: colors.border,
                                        },
                                    ]}
                                >
                                    <Text
                                        style={[
                                            styles.timeText,
                                            { color: colors.textPrimary },
                                        ]}
                                    >
                                        {startStr}
                                    </Text>
                                    <Text
                                        style={[
                                            styles.timeSub,
                                            { color: colors.textSecondary },
                                        ]}
                                    >
                                        {endStr}
                                    </Text>
                                </View>
                                {dayKeys.map((k) => {
                                    const lesson = byDay[k][startStr]
                                    const accent = lesson
                                        ? getSubjectColor(lesson.materia || "")
                                        : colors.border
                                    return (
                                        <View
                                            key={k}
                                            style={[
                                                styles.cell,
                                                {
                                                    width: cellW,
                                                    borderColor: colors.border,
                                                    backgroundColor:
                                                        lesson && full
                                                            ? accent
                                                            : k === todayKey
                                                              ? colors.todayColumn
                                                              : lesson
                                                                ? colors.card
                                                                : colors.cardAlt,
                                                    borderLeftColor: accent,
                                                    borderLeftWidth: 3,
                                                },
                                            ]}
                                        >
                                            {lesson ? (
                                                <Text
                                                    style={[
                                                        styles.cellText,
                                                        {
                                                            color: full
                                                                ? textOn(accent)
                                                                : colors.textPrimary,
                                                        },
                                                    ]}
                                                    numberOfLines={4}
                                                >
                                                    {(
                                                        lesson.materia || ""
                                                    ).toUpperCase()}
                                                </Text>
                                            ) : null}
                                        </View>
                                    )
                                })}
                            </View>
                        )
                    })}
                </ScrollView>
            )}
        </ScrollView>
    )
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    header: { padding: 20, paddingBottom: 10 },
    title: { fontSize: 22, fontWeight: "bold" },
    subtitle: { fontSize: 13, marginTop: 4 },
    empty: { padding: 20, fontStyle: "italic", textAlign: "center" },
    row: { flexDirection: "row" },
    headerCell: {
        minHeight: 34,
        borderWidth: 1,
        justifyContent: "center",
        alignItems: "center",
    },
    headerText: { fontSize: 12, fontWeight: "800" },
    timeCell: {
        minHeight: 54,
        borderWidth: 1,
        justifyContent: "center",
        alignItems: "center",
        paddingVertical: 4,
    },
    timeText: { fontSize: 11, fontWeight: "700" },
    timeSub: { fontSize: 9, marginTop: 1 },
    cell: {
        minHeight: 54,
        borderWidth: 1,
        justifyContent: "center",
        alignItems: "center",
        paddingHorizontal: 3,
        paddingVertical: 4,
    },
    cellText: { fontSize: 10, fontWeight: "700", textAlign: "center" },
    breakCell: {
        borderWidth: 1,
        justifyContent: "center",
        alignItems: "center",
        paddingVertical: 3,
    },
    breakText: { fontSize: 10, fontStyle: "italic" },
    breakTime: { fontSize: 9, textAlign: "center" },
})
