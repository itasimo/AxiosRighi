import React, { useEffect, useState } from "react"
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
import { UniversalCard } from "../components/UniversalCard"
import { GradeSimulator } from "../components/GradeSimulator"
import { getColors } from "../constants/colors"
import {
    formatAverage,
    generalAverage,
    gradeWeight,
    isGradeEligibleForMedia,
    parseGrade as parseGradeShared,
    weightedAverage,
} from "../utils/grades"

export const VotiScreen: React.FC<{ theme?: "dark" | "light" }> = ({
    theme = "dark",
}) => {
    const { width: windowWidth } = useWindowDimensions()
    const [voti, setVoti] = useState<any[]>(() => ApiService.peek("voti") ?? [])
    const [selectedSubject, setSelectedSubject] = useState<string>("Tutti")
    const [selectedPoint, setSelectedPoint] = useState<any | null>(null)
    const [refreshing, setRefreshing] = useState(false)
    const colors = getColors(theme)

    const loadData = async () => {
        try {
            const data = await ApiService.getVoti()
            setVoti(data)
        } catch (e) {
            console.warn("Error loading voti:", e)
        }
    }

    useEffect(() => {
        loadData()
    }, [])

    const onRefresh = async () => {
        setRefreshing(true)
        await loadData()
        setSelectedPoint(null)
        setRefreshing(false)
    }

    const subjects = [
        "Tutti",
        ...Array.from(new Set(voti.map((v) => v.materia))).sort((a, b) =>
            String(a).localeCompare(String(b), "it"),
        ),
    ]

    const parseGrade = (votoStr: string) => parseGradeShared(votoStr)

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
        .filter((v) => parseGrade(v.voto).isValid)
        .sort((a, b) => parseDay(a.data) - parseDay(b.data))
    const chartWidth = Math.max(200, Math.min(320, windowWidth - 72))
    const chartHeight = 170
    // Left gutter for the 2-4-6-8-10 axis labels.
    const PAD_L = 30
    const PAD_R = 14
    const PAD_Y = 14
    const yFor = (score: number) =>
        chartHeight - PAD_Y - (score / 10) * (chartHeight - 2 * PAD_Y)
    const points = chartVoti.map((v, idx) => {
        const parsed = parseGrade(v.voto)
        const x =
            chartVoti.length === 1
                ? (PAD_L + chartWidth - PAD_R) / 2
                : PAD_L +
                  (idx / (chartVoti.length - 1)) * (chartWidth - PAD_L - PAD_R)
        const y = yFor(parsed.score)
        return {
            x,
            y,
            score: parsed.score,
            eligible: isGradeEligibleForMedia(v),
            voto: v.voto,
            materia: v.materia,
            tipo: v.tipo,
            data: v.data,
            commento: v.commento || v.argomento || v.descrizione || "",
        }
    })
    const eligiblePoints = points.filter((p) => p.eligible)
    const polylinePoints = eligiblePoints
        .map((p) => String(p.x) + "," + String(p.y))
        .join(" ")
    const LEGEND_ITEMS: { color: string; label: string }[] = [
        { color: "#EF4444", label: "Insufficienza" },
        { color: "#10B981", label: "Sufficienza" },
        { color: "#3B82F6", label: "Non incluso in media" },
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
                    Registro Voti
                </Text>
            </View>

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
                            ? "MEDIA GENERALE"
                            : `MEDIA PESATA (${selectedSubject.toUpperCase()})`}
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
                            ? "Media delle medie di ogni materia"
                            : subjectStats.count === 1
                              ? "1 voto in media"
                              : subjectStats.count + " voti in media"}
                    </Text>
                </View>
                <GradeSimulator
                    key={selectedSubject}
                    weightedSum={totalWeightedScore}
                    totalWeight={totalWeight}
                    subjects={
                        selectedSubject === "Tutti" ? subjectTotals : undefined
                    }
                    subjectLabel={
                        selectedSubject === "Tutti"
                            ? "Media generale · voti in una materia qualsiasi"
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
                    Andamento Voti ({selectedSubject})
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
                    <Svg
                        width={chartWidth}
                        height={chartHeight}
                        style={styles.svg}
                    >
                        {[2, 4, 6, 8, 10].map((mark) => {
                            const markY = yFor(mark)
                            return (
                                <React.Fragment key={"mark-" + mark}>
                                    <Line
                                        x1={PAD_L - 6}
                                        y1={markY}
                                        x2={chartWidth - PAD_R + 6}
                                        y2={markY}
                                        stroke={colors.border}
                                        strokeDasharray="4 4"
                                    />
                                    <SvgText
                                        x={PAD_L - 10}
                                        y={markY + 4}
                                        fontSize="11"
                                        fontWeight="bold"
                                        textAnchor="end"
                                        fill={colors.textSecondary}
                                    >
                                        {String(mark)}
                                    </SvgText>
                                </React.Fragment>
                            )
                        })}

                        {eligiblePoints.length > 1 && (
                            <Polyline
                                points={polylinePoints}
                                fill="none"
                                stroke={colors.tint}
                                strokeWidth="3"
                            />
                        )}

                        {points.map((p, pIdx) => (
                            <Circle
                                key={pIdx}
                                cx={p.x}
                                cy={p.y}
                                r={
                                    selectedPoint &&
                                    selectedPoint.x === p.x &&
                                    selectedPoint.y === p.y
                                        ? "8"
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
                                strokeWidth="2"
                                onPress={() => setSelectedPoint(p)}
                            />
                        ))}
                    </Svg>
                ) : (
                    <Text
                        style={[styles.noData, { color: colors.textSecondary }]}
                    >
                        Nessun voto disponibile per il grafico.
                    </Text>
                )}
            </View>

            {/* Voti List */}
            {displayedVoti.map((v, idx) => {
                const isEligible = isGradeEligibleForMedia(v)
                const parsed = parseGrade(v.voto)
                const badgeText = isEligible
                    ? `Peso: ${gradeWeight(v)}%`
                    : "Non incluso in media"
                const badgeColor = isEligible
                    ? parsed.score < 6
                        ? "#EF4444"
                        : "#10B981"
                    : "#3B82F6"

                const vistoDa =
                    v?.info?.vistoDa || v?.vistoDa || v?.lettoDa || null

                return (
                    <UniversalCard
                        key={idx}
                        subject={v.materia}
                        date={v.data}
                        title={v.tipo + ": " + v.voto}
                        content={
                            v.commento ||
                            v.argomento ||
                            v.descrizione ||
                            "Nessuna descrizione"
                        }
                        badgeText={badgeText}
                        badgeColor={badgeColor}
                        sideNote={vistoDa ? "Letto da " + vistoDa : undefined}
                        theme={theme}
                    />
                )
            })}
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
