import { riempi, testi } from "../testi"
import React, { useEffect, useRef, useState } from "react"
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    useWindowDimensions,
} from "react-native"
import { RefreshControl } from "../components/RefreshControl"
import Svg, { Polyline, Circle, Line, Text as SvgText } from "react-native-svg"
import { ApiService } from "../services/apiService"
import { ListState, type LoadStatus } from "../components/ListState"
import { Gradual } from "../components/Gradual"
import { UniversalCard } from "../components/UniversalCard"
import { GradeSimulator } from "../components/GradeSimulator"
import { getColors } from "../constants/colors"
import {
    formatAverage,
    generalAverage,
    gradeColor,
    gradePeriods,
    gradeScore,
    gradesOfPeriod,
    gradeWeight,
    hasWeight,
    isGradeEligibleForMedia,
    weightedAverage,
} from "../utils/grades"

export const VotiScreen: React.FC<{ theme?: "dark" | "light" }> = ({
    theme = "dark",
}) => {
    "use memo"
    const { width: windowWidth } = useWindowDimensions()
    const [anno, setVoti] = useState<any[]>(() => ApiService.peek("voti") ?? [])
    // Periodo scelto: undefined = quello in corso, null = tutto l'anno.
    const [scelta, setScelta] = useState<string | null | undefined>(undefined)
    const [selectedSubject, setSelectedSubject] = useState<string>("Tutti")
    const [selectedPoint, setSelectedPoint] = useState<any | null>(null)
    const [refreshing, setRefreshing] = useState(false)
    const [status, setStatus] = useState<LoadStatus>(() =>
        ApiService.peek("voti") ? "ok" : "loading",
    )
    const chartScrollRef = useRef<ScrollView>(null)
    // Grafico aperto sugli ultimi voti: subito e di nuovo dopo il layout
    // (su Android il primo scrollToEnd puo' arrivare prima delle misure).
    const scrollChartToEnd = () => {
        const go = () =>
            chartScrollRef.current?.scrollToEnd({ animated: false })
        go()
        requestAnimationFrame(go)
        setTimeout(go, 120)
    }
    const colors = getColors(theme)

    const loadData = async () => {
        try {
            const data = await ApiService.getVoti()
            setVoti(data)
            setStatus("ok")
        } catch (e) {
            console.warn("Error loading voti:", e)
            setStatus((now) => (now === "ok" ? now : "error"))
        }
    }

    useEffect(() => {
        loadData()
    }, [])

    // Come l'app ufficiale, le medie riguardano un periodo alla volta.
    const periods = gradePeriods(anno)
    const periodo =
        scelta === undefined
            ? (periods[periods.length - 1]?.key ?? null)
            : scelta
    const voti = gradesOfPeriod(anno, periodo)
    // Il portale (anni passati) non indica il peso dei voti.
    const conPesi = voti.length === 0 || voti.some(hasWeight)

    const onRefresh = async () => {
        setRefreshing(true)
        await loadData()
        setSelectedPoint(null)
        setRefreshing(false)
    }

    const subjects = [
        "Tutti",
        ...Array.from(
            new Set(anno.map((v) => String(v?.materia ?? "")).filter(Boolean)),
        ).sort((a, b) => a.localeCompare(b, "it")),
    ]

    const parseDay = (value?: string): number => {
        if (!value) return 0
        const str = String(value).trim()
        // Formati possibili: "DD/MM/YYYY", "YYYY-MM-DD", con eventuale orario.
        const datePart = str.split(" ")[0].split("T")[0]
        const sep = datePart.indexOf("/") >= 0 ? "/" : "-"
        const parts = datePart.split(sep)
        if (parts.length === 3) {
            let d: number, m: number, y: number
            if (parts[0].length === 4) {
                // YYYY-MM-DD
                y = parseInt(parts[0], 10)
                m = parseInt(parts[1], 10)
                d = parseInt(parts[2], 10)
            } else {
                // DD/MM/YYYY (o DD-MM-YYYY)
                d = parseInt(parts[0], 10)
                m = parseInt(parts[1], 10)
                y = parseInt(parts[2], 10)
                if (y < 100) y += 2000
            }
            if (!isNaN(d) && !isNaN(m) && !isNaN(y) && m >= 1 && m <= 12) {
                return new Date(y, m - 1, d).getTime()
            }
        }
        const parsed = new Date(str).getTime()
        return isNaN(parsed) ? 0 : parsed
    }

    const displayedVoti = [
        ...(selectedSubject === "Tutti"
            ? voti
            : voti.filter((v) => v.materia === selectedSubject)),
    ].sort((a, b) => parseDay(b.data) - parseDay(a.data))

    // Per materia: media pesata (Σ voto·peso / Σ peso).
    // Generale: media delle medie di ogni materia, come in pagella, così una
    // materia con tanti voti non pesa più delle altre.
    const subjectStats = weightedAverage(displayedVoti)
    const averageValue =
        selectedSubject === "Tutti" ? generalAverage(voti) : subjectStats.value
    const totalWeightedScore = subjectStats.weightedSum
    const totalWeight = subjectStats.totalWeight

    // Per-subject totals for the simulator on the general average.
    const subjectTotals = Array.from(
        new Set(voti.map((v) => String(v.materia ?? ""))),
    )
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b))
        .map((name) => {
            const avg = weightedAverage(voti.filter((v) => v.materia === name))
            return {
                name,
                weightedSum: avg.weightedSum,
                totalWeight: avg.totalWeight,
            }
        })

    // Chart data based on selected subject.
    // Include anche i voti che non contano in media (puntini blu).
    const chartVoti = [...displayedVoti]
        .filter((v) => gradeScore(v).isValid)
        .sort((a, b) => parseDay(a.data) - parseDay(b.data))
    const chartWidth = Math.max(200, Math.min(320, windowWidth - 72))
    const chartHeight = 170
    // Asse Y fisso a sinistra; il grafico scorre in orizzontale quando i
    // voti sono tanti (spaziatura minima), aperto sugli ultimi.
    const AXIS_W = 26
    const PAD_X = 10
    const PAD_Y = 14
    const MONTH_H = 16
    const MIN_SPACING = 16
    const visibleWidth = chartWidth - AXIS_W
    const n = chartVoti.length
    const plotWidth = Math.max(
        visibleWidth,
        2 * PAD_X + Math.max(0, n - 1) * MIN_SPACING,
    )
    const dense = (plotWidth - 2 * PAD_X) / Math.max(1, n - 1) < 22
    const yFor = (score: number) =>
        chartHeight - PAD_Y - (score / 10) * (chartHeight - 2 * PAD_Y)
    const xFor = (idx: number) =>
        n === 1
            ? plotWidth / 2
            : PAD_X + (idx / (n - 1)) * (plotWidth - 2 * PAD_X)
    const points = chartVoti.map((v, idx) => {
        const parsed = gradeScore(v)
        return {
            x: xFor(idx),
            y: yFor(parsed.score),
            score: parsed.score,
            eligible: isGradeEligibleForMedia(v),
            voto: v.voto,
            materia: v.materia,
            tipo: v.tipo,
            data: v.data,
            commento: v.commento || v.argomento || v.descrizione || "",
        }
    })
    // Linea: media progressiva (come la media in alto, voto dopo voto),
    // piu' leggibile del zig-zag tra voti di materie diverse.
    const runningAverage = chartVoti
        .map((_, idx) => {
            const upTo = chartVoti.slice(0, idx + 1)
            const value =
                selectedSubject === "Tutti"
                    ? generalAverage(upTo)
                    : weightedAverage(upTo).value
            return value === null ? null : { x: xFor(idx), y: yFor(value) }
        })
        .filter((p): p is { x: number; y: number } => p !== null)
    const polylinePoints = runningAverage
        .map((p) => String(p.x) + "," + String(p.y))
        .join(" ")
    // Etichetta del mese al primo voto di ogni mese.
    const MONTHS = [
        "gen",
        "feb",
        "mar",
        "apr",
        "mag",
        "giu",
        "lug",
        "ago",
        "set",
        "ott",
        "nov",
        "dic",
    ]
    const monthLabels: { x: number; label: string }[] = []
    let lastMonth = -1
    let lastLabelX = -Infinity
    chartVoti.forEach((v, idx) => {
        const t = parseDay(v.data)
        if (!t) return
        const m = new Date(t).getMonth()
        if (m === lastMonth) return
        lastMonth = m
        const x = xFor(idx)
        if (x - lastLabelX < 26) return
        lastLabelX = x
        monthLabels.push({ x, label: MONTHS[m] })
    })
    const LEGEND_ITEMS: { color: string; label: string }[] = [
        { color: "#EF4444", label: testi.voti.insufficienza },
        { color: "#10B981", label: testi.voti.sufficienza },
        { color: "#3B82F6", label: testi.comuni.nonConta },
        { color: colors.tint, label: testi.voti.media },
    ]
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
                    {testi.comuni.voti}
                </Text>
            </View>

            {periods.length > 1 && (
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.pillScroll}
                >
                    {[
                        ...periods,
                        { key: null, nome: testi.voti.tuttoLAnno },
                    ].map((p) => {
                        const isSelected = p.key === periodo
                        return (
                            <TouchableOpacity
                                key={p.key ?? "anno"}
                                style={[
                                    styles.pill,
                                    {
                                        backgroundColor: isSelected
                                            ? colors.accent
                                            : colors.card,
                                        borderColor: isSelected
                                            ? colors.accent
                                            : colors.border,
                                    },
                                ]}
                                onPress={() => {
                                    setScelta(p.key)
                                    setSelectedPoint(null)
                                }}
                            >
                                <Text
                                    style={[
                                        styles.pillText,
                                        { color: colors.textSecondary },
                                        isSelected && styles.pillTextSelected,
                                    ]}
                                >
                                    {p.nome}
                                </Text>
                            </TouchableOpacity>
                        )
                    })}
                </ScrollView>
            )}

            {/* Materie in cima: media, simulatore e grafico seguono la scelta */}
            <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.pillScroll}
            >
                {subjects.map((subj, idx) => {
                    const isSelected = subj === selectedSubject
                    return (
                        <TouchableOpacity
                            key={idx}
                            style={[
                                styles.pill,
                                {
                                    backgroundColor: colors.card,
                                    borderColor: colors.border,
                                },
                                isSelected && {
                                    backgroundColor: colors.accent,
                                    borderColor: colors.accent,
                                },
                            ]}
                            onPress={() => {
                                setSelectedSubject(subj)
                                setSelectedPoint(null)
                            }}
                        >
                            <Text
                                style={[
                                    styles.pillText,
                                    { color: colors.textSecondary },
                                    isSelected && styles.pillTextSelected,
                                ]}
                            >
                                {subj}
                            </Text>
                        </TouchableOpacity>
                    )
                })}
            </ScrollView>

            <View style={styles.headerBody}>
                <View
                    style={[
                        styles.avgCard,
                        {
                            backgroundColor: colors.card,
                            borderColor: colors.border,
                        },
                    ]}
                >
                    <Text
                        style={[
                            styles.avgLabel,
                            { color: colors.textSecondary },
                        ]}
                    >
                        {selectedSubject === "Tutti"
                            ? testi.voti.mediaGenerale
                            : riempi(testi.voti.media2, {
                                  valore: conPesi
                                      ? testi.voti.pesata
                                      : testi.voti.aritmetica,
                                  selectedSubject:
                                      selectedSubject.toUpperCase(),
                              })}
                    </Text>
                    <Text
                        style={[
                            styles.avgValue,
                            averageValue === null
                                ? { color: colors.textSecondary }
                                : averageValue < 6
                                  ? styles.textRed
                                  : styles.textGreen,
                        ]}
                    >
                        {formatAverage(averageValue)}
                    </Text>
                    <Text
                        style={[
                            styles.avgHint,
                            { color: colors.textSecondary },
                        ]}
                    >
                        {selectedSubject === "Tutti"
                            ? testi.voti.mediaDiTutteLeMaterie
                            : subjectStats.count === 1
                              ? testi.voti.n1VotoInMedia
                              : riempi(testi.voti.votiInMedia, {
                                    count: subjectStats.count,
                                })}
                    </Text>
                    {!conPesi && (
                        <Text
                            style={[
                                styles.avgHint,
                                {
                                    color: colors.textSecondary,
                                    textAlign: "center",
                                },
                            ]}
                        >
                            {testi.voti.ilPortaleNonIndicaI}
                        </Text>
                    )}
                </View>
                <GradeSimulator
                    key={selectedSubject + "|" + periodo}
                    weightedSum={totalWeightedScore}
                    totalWeight={totalWeight}
                    subjects={
                        selectedSubject === "Tutti" ? subjectTotals : undefined
                    }
                    subjectLabel={
                        selectedSubject === "Tutti"
                            ? testi.voti.mediaGeneraleVotiInUna
                            : selectedSubject
                    }
                    theme={theme}
                />
            </View>

            {/* SVG Line Chart with Interactive Tooltip */}
            <View
                style={[
                    styles.chartCard,
                    {
                        backgroundColor: colors.card,
                        borderColor: colors.border,
                    },
                ]}
            >
                <Text
                    style={[styles.chartTitle, { color: colors.textPrimary }]}
                >
                    {riempi(testi.voti.andamentoVoti, { selectedSubject })}
                </Text>
                <View style={styles.legendRow}>
                    {LEGEND_ITEMS.map((item) => (
                        <View key={item.label} style={styles.legendItem}>
                            <View
                                style={[
                                    styles.legendDot,
                                    { backgroundColor: item.color },
                                ]}
                            />
                            <Text
                                style={[
                                    styles.legendText,
                                    { color: colors.textSecondary },
                                ]}
                            >
                                {item.label}
                            </Text>
                        </View>
                    ))}
                </View>

                {selectedPoint && (
                    <View style={styles.tooltipBubble}>
                        <Text style={styles.tooltipText}>
                            {selectedPoint.materia} • {selectedPoint.tipo}:{" "}
                            <Text
                                style={{
                                    fontWeight: "bold",
                                    color: !selectedPoint.eligible
                                        ? "#3B82F6"
                                        : selectedPoint.score < 6
                                          ? "#EF4444"
                                          : "#10B981",
                                }}
                            >
                                {selectedPoint.voto}
                            </Text>{" "}
                            ({selectedPoint.data})
                        </Text>
                        {selectedPoint.commento ? (
                            <Text style={styles.tooltipComment}>
                                {selectedPoint.commento}
                            </Text>
                        ) : null}
                    </View>
                )}

                {points.length > 0 ? (
                    <View style={[styles.svg, { flexDirection: "row" }]}>
                        <Svg width={AXIS_W} height={chartHeight + MONTH_H}>
                            {[2, 4, 6, 8, 10].map((mark) => (
                                <SvgText
                                    key={"label-" + mark}
                                    x={AXIS_W - 6}
                                    y={yFor(mark) + 4}
                                    fontSize="11"
                                    fontWeight="bold"
                                    textAnchor="end"
                                    fill={colors.textSecondary}
                                >
                                    {String(mark)}
                                </SvgText>
                            ))}
                        </Svg>
                        <ScrollView
                            // key: ricrea la vista (e la posizione) quando
                            // cambiano materia o numero di voti.
                            key={selectedSubject + "|" + periodo + "|" + n}
                            ref={chartScrollRef}
                            horizontal
                            removeClippedSubviews={false}
                            style={{
                                width: visibleWidth,
                                height: chartHeight + MONTH_H,
                            }}
                            contentOffset={{
                                x: Math.max(0, plotWidth - visibleWidth),
                                y: 0,
                            }}
                            showsHorizontalScrollIndicator={
                                plotWidth > visibleWidth
                            }
                            onLayout={scrollChartToEnd}
                            onContentSizeChange={scrollChartToEnd}
                        >
                            <View
                                collapsable={false}
                                style={{
                                    width: plotWidth,
                                    height: chartHeight + MONTH_H,
                                }}
                            >
                                <Svg
                                    width={plotWidth}
                                    height={chartHeight + MONTH_H}
                                >
                                    {[2, 4, 6, 8, 10].map((mark) => (
                                        <Line
                                            key={"mark-" + mark}
                                            x1={0}
                                            y1={yFor(mark)}
                                            x2={plotWidth}
                                            y2={yFor(mark)}
                                            stroke={colors.border}
                                            strokeDasharray="4 4"
                                        />
                                    ))}

                                    {monthLabels.map((m) => (
                                        <SvgText
                                            key={"month-" + m.x}
                                            x={m.x}
                                            y={chartHeight + MONTH_H - 4}
                                            fontSize="10"
                                            textAnchor="middle"
                                            fill={colors.textSecondary}
                                        >
                                            {m.label}
                                        </SvgText>
                                    ))}

                                    {runningAverage.length > 1 && (
                                        <Polyline
                                            points={polylinePoints}
                                            fill="none"
                                            stroke={colors.tint}
                                            strokeWidth="3"
                                            strokeLinejoin="round"
                                        />
                                    )}

                                    {points.map((p, pIdx) => {
                                        const selected =
                                            selectedPoint &&
                                            selectedPoint.x === p.x &&
                                            selectedPoint.y === p.y
                                        return (
                                            <Circle
                                                key={pIdx}
                                                cx={p.x}
                                                cy={p.y}
                                                r={
                                                    selected
                                                        ? "8"
                                                        : dense
                                                          ? "4.5"
                                                          : "6"
                                                }
                                                fill={
                                                    !p.eligible
                                                        ? "#3B82F6"
                                                        : p.score < 6
                                                          ? "#EF4444"
                                                          : "#10B981"
                                                }
                                                stroke={colors.card}
                                                strokeWidth={dense ? "1" : "2"}
                                                onPress={() =>
                                                    setSelectedPoint(p)
                                                }
                                            />
                                        )
                                    })}
                                </Svg>
                            </View>
                        </ScrollView>
                    </View>
                ) : (
                    <Text
                        style={[styles.noData, { color: colors.textSecondary }]}
                    >
                        {testi.voti.nessunVotoDisponibilePerIl}
                    </Text>
                )}
            </View>

            {anno.length === 0 && (
                <ListState
                    status={status}
                    empty={testi.comuni.nessunVotoRegistrato}
                    onRetry={loadData}
                    theme={theme}
                />
            )}
            {/* Voti List */}
            <Gradual>
                {displayedVoti.map((v, idx) => {
                    const isEligible = isGradeEligibleForMedia(v)
                    const badgeText = isEligible
                        ? hasWeight(v)
                            ? riempi(testi.voti.peso, {
                                  gradeWeight: gradeWeight(v),
                              })
                            : testi.comuni.conta
                        : testi.comuni.nonConta
                    const badgeColor = gradeColor(v)

                    const vistoDa =
                        v?.info?.vistoDa || v?.vistoDa || v?.lettoDa || null

                    return (
                        <UniversalCard
                            key={idx}
                            subject={v.materia}
                            date={v.data}
                            title={v.tipo || testi.comuni.voto}
                            grade={{
                                text: String(v.voto ?? ""),
                                color: badgeColor,
                            }}
                            content={
                                v.commento || v.argomento || v.descrizione || ""
                            }
                            badgeText={badgeText}
                            badgeColor={badgeColor}
                            sideNote={
                                vistoDa
                                    ? riempi(testi.voti.lettoDa, { vistoDa })
                                    : undefined
                            }
                            theme={theme}
                        />
                    )
                })}
            </Gradual>
        </ScrollView>
    )
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    header: { paddingHorizontal: 20, paddingTop: 20 },
    headerBody: { paddingHorizontal: 20, paddingBottom: 4 },
    title: { fontSize: 22, fontWeight: "bold", marginBottom: 12 },
    avgCard: {
        padding: 16,
        borderRadius: 12,
        borderWidth: 1,
        alignItems: "center",
    },
    avgLabel: { fontSize: 11, fontWeight: "bold", letterSpacing: 0.5 },
    avgValue: { fontSize: 32, fontWeight: "900", marginTop: 4 },
    avgHint: { fontSize: 11, marginTop: 2 },
    textRed: { color: "#EF4444" },
    textGreen: { color: "#10B981" },
    pillScroll: { paddingHorizontal: 20, marginBottom: 14, flexGrow: 0 },
    pill: {
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: 20,
        borderWidth: 1,
        marginRight: 8,
    },
    pillText: { fontSize: 13, fontWeight: "600" },
    pillTextSelected: { color: "#FFFFFF", fontWeight: "bold" },
    chartCard: {
        margin: 20,
        borderRadius: 16,
        borderWidth: 1,
        padding: 16,
        alignItems: "center",
    },
    chartTitle: { fontSize: 14, fontWeight: "bold", marginBottom: 12 },
    legendRow: {
        flexDirection: "row",
        flexWrap: "wrap",
        marginBottom: 10,
    },
    legendItem: {
        flexDirection: "row",
        alignItems: "center",
        marginRight: 12,
        marginBottom: 4,
    },
    legendDot: { width: 8, height: 8, borderRadius: 4, marginRight: 4 },
    legendText: { fontSize: 10 },

    svg: { marginTop: 10 },
    noData: { paddingVertical: 40, fontStyle: "italic" },
    tooltipBubble: {
        backgroundColor: "#1E293B",
        padding: 8,
        borderRadius: 8,
        marginBottom: 10,
        alignSelf: "stretch",
    },
    tooltipText: { color: "#FFFFFF", fontSize: 11, textAlign: "center" },
    tooltipComment: {
        color: "#CBD5E1",
        fontSize: 11,
        textAlign: "center",
        marginTop: 4,
    },
})
