// "What if" panel for the grades screen, with two modes:
//  - Simula: add hypothetical grades and see the simulated weighted average.
//  - Obiettivo: pick a target average and get the grade needed next.
// With `subjects` it works on the general average (mean of the subject
// averages). A hypothetical grade there is "a grade in any subject": its
// effect is the mean of the effects it would have in each subject.
// Nothing here is saved.
import { riempi, testi } from "../testi"
import React, { useState } from "react"
import { StyleSheet, Text, View } from "react-native"
import { getColors, type ThemeMode } from "../constants/colors"
import { AppIcon } from "./AppIcon"
import { Slider } from "./Slider"
import { FadeInView, PressableScale } from "./ui"

interface Hypothetical {
    id: number
    score: number
    weight: number
}

export interface SubjectTotals {
    name: string
    weightedSum: number
    totalWeight: number
}

/**
 * Change of the general average (mean of n subject averages) for one grade
 * `g` with weight `w` in a random subject: (1/n²)·Σ w(g − Aₛ)/(Wₛ + w).
 * It is linear in g, so it is returned as a·g − b.
 */
function anySubjectEffect(subjects: SubjectTotals[], w: number) {
    const rows = subjects.filter((s) => s.totalWeight > 0)
    const n = rows.length
    let a = 0
    let b = 0
    for (const s of rows) {
        const k = w / (s.totalWeight + w)
        a += k
        b += k * (s.weightedSum / s.totalWeight)
    }
    return { a: a / (n * n), b: b / (n * n) }
}

type Mode = "simula" | "obiettivo"

const MIN_GRADE = 1
const MAX_GRADE = 10

const fmt = (n: number) => n.toFixed(2).replace(".", ",")
const fmtGrade = (n: number) =>
    Number.isInteger(n)
        ? String(n)
        : n.toFixed(2).replace(/0$/, "").replace(".", ",")

/** Exact grade the next grade (with weight `nextWeight`) needs. */
export function neededGrade(
    target: number,
    sum: number,
    weight: number,
    nextWeight: number,
): number {
    return (target * (weight + nextWeight) - sum) / nextWeight
}

/** How many 10s (each with weight `nextWeight`) reach the target. */
export function tensNeeded(
    target: number,
    sum: number,
    weight: number,
    nextWeight: number,
): number {
    if (target >= MAX_GRADE) return Infinity
    return Math.ceil(
        (target * weight - sum) / (nextWeight * (MAX_GRADE - target)) - 1e-9,
    )
}

/** Default target: the next half point above the current average. */
const defaultTarget = (avg: number | null) =>
    avg === null ? 6 : Math.min(MAX_GRADE, Math.floor(avg * 2) / 2 + 0.5)

export const GradeSimulator: React.FC<{
    /** Σ score·weight of the grades that count, for the selected subject. */
    weightedSum: number
    /** Σ weight of the grades that count. */
    totalWeight: number
    subjectLabel: string
    /** General mode: per-subject totals, the average is their mean. */
    subjects?: SubjectTotals[]
    theme?: ThemeMode
}> = ({ weightedSum, totalWeight, subjectLabel, subjects, theme = "dark" }) => {
    const colors = getColors(theme)
    const subjectRows = (subjects ?? []).filter((s) => s.totalWeight > 0)
    // General mode needs at least one subject with grades.
    const general = subjectRows.length > 0
    const current = general
        ? subjectRows.reduce(
              (acc, s) => acc + s.weightedSum / s.totalWeight,
              0,
          ) / subjectRows.length
        : totalWeight > 0
          ? weightedSum / totalWeight
          : null
    const effect = (g: number, w: number) => {
        const { a, b } = anySubjectEffect(subjectRows, w)
        return a * g - b
    }

    const [open, setOpen] = useState(false)
    const [mode, setMode] = useState<Mode>("simula")
    const [items, setItems] = useState<Hypothetical[]>([])
    const [nextId, setNextId] = useState(1)
    const [score, setScore] = useState(7)
    const [weight, setWeight] = useState(100)
    const [target, setTarget] = useState(() => defaultTarget(current))
    const [nextWeight, setNextWeight] = useState(100)

    const gradeTint = (g: number) =>
        g < 5 ? colors.danger : g < 6 ? colors.warning : colors.success

    // Simulated totals (real grades + hypothetical ones).
    const simSum =
        weightedSum + items.reduce((s, i) => s + i.score * i.weight, 0)
    const simWeight = totalWeight + items.reduce((s, i) => s + i.weight, 0)
    const simulated = general
        ? current! +
          items.reduce((acc, i) => acc + effect(i.score, i.weight), 0)
        : simWeight > 0
          ? simSum / simWeight
          : null
    const delta =
        simulated !== null && current !== null && items.length > 0
            ? simulated - current
            : null

    const segment = (key: Mode, label: string, icon: string) => {
        const active = mode === key
        return (
            <PressableScale
                key={key}
                pressedScale={0.97}
                onPress={() => setMode(key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[
                    styles.segment,
                    active && { backgroundColor: colors.accent },
                ]}
            >
                <AppIcon
                    name={icon}
                    size={12}
                    color={active ? "#FFFFFF" : colors.textSecondary}
                />
                <Text
                    style={[
                        styles.segmentText,
                        { color: active ? "#FFFFFF" : colors.textSecondary },
                    ]}
                >
                    {label}
                </Text>
            </PressableScale>
        )
    }

    const sectionLabel = (text: string) => (
        <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
            {text}
        </Text>
    )

    // ---------------------------------------------------------------- Simula
    const renderSimula = () => (
        <FadeInView key="simula" distance={4} duration={160}>
            {sectionLabel(testi.gradeSimulator.voto)}
            <Slider
                value={score}
                min={MIN_GRADE}
                max={MAX_GRADE}
                step={0.25}
                onChange={setScore}
                format={fmtGrade}
                tint={gradeTint(score)}
                minLabel="1"
                maxLabel="10"
                accessibilityLabel={testi.gradeSimulator.votoIpotetico}
                theme={theme}
            />
            {sectionLabel(testi.gradeSimulator.peso)}
            <Slider
                value={weight}
                min={10}
                max={200}
                step={5}
                onChange={setWeight}
                format={(v) => v + "%"}
                minLabel="10%"
                maxLabel="200%"
                accessibilityLabel={testi.gradeSimulator.pesoDelVotoIpotetico}
                theme={theme}
            />

            <PressableScale
                onPress={() => {
                    setItems((list) => [
                        ...list,
                        {
                            id: nextId,
                            score,
                            weight,
                        },
                    ])
                    setNextId((n) => n + 1)
                }}
                accessibilityRole="button"
                style={[styles.addBtn, { backgroundColor: colors.accent }]}
            >
                <AppIcon name="plus" size={12} color="#FFFFFF" />
                <Text style={styles.addText} numberOfLines={1}>
                    {riempi(testi.gradeSimulator.aggiungi, {
                        fmtGrade: fmtGrade(score),
                        valore:
                            weight !== 100
                                ? riempi(testi.gradeSimulator.conPeso, {
                                      weight,
                                  })
                                : "",
                    })}
                </Text>
            </PressableScale>

            {items.length > 0 && (
                <View style={styles.chips}>
                    {items.map((item) => (
                        <FadeInView key={item.id} distance={4} duration={140}>
                            <PressableScale
                                onPress={() =>
                                    setItems((list) =>
                                        list.filter((i) => i.id !== item.id),
                                    )
                                }
                                accessibilityLabel={riempi(
                                    testi.gradeSimulator.rimuoviVoto,
                                    { fmtGrade: fmtGrade(item.score) },
                                )}
                                style={[
                                    styles.chip,
                                    {
                                        backgroundColor:
                                            gradeTint(item.score) + "22",
                                        borderColor: gradeTint(item.score),
                                    },
                                ]}
                            >
                                <Text
                                    style={[
                                        styles.chipText,
                                        { color: colors.textPrimary },
                                    ]}
                                >
                                    {fmtGrade(item.score)}
                                </Text>
                                {item.weight !== 100 && (
                                    <Text
                                        style={[
                                            styles.chipWeight,
                                            { color: colors.textSecondary },
                                        ]}
                                    >
                                        {item.weight}%
                                    </Text>
                                )}
                                <AppIcon
                                    name="times"
                                    size={11}
                                    color={colors.textSecondary}
                                />
                            </PressableScale>
                        </FadeInView>
                    ))}
                    <PressableScale
                        onPress={() => setItems([])}
                        accessibilityLabel={
                            testi.gradeSimulator.rimuoviTuttiIVotiIpotetici
                        }
                        style={[styles.chip, { borderColor: colors.border }]}
                    >
                        <Text
                            style={[
                                styles.chipWeight,
                                { color: colors.textSecondary },
                            ]}
                        >
                            {testi.gradeSimulator.svuota}
                        </Text>
                    </PressableScale>
                </View>
            )}

            <View
                style={[
                    styles.compare,
                    {
                        backgroundColor: colors.cardAlt,
                        borderColor: colors.border,
                    },
                ]}
            >
                <View style={styles.compareCol}>
                    {sectionLabel(testi.gradeSimulator.attuale)}
                    <Text
                        style={[
                            styles.compareValue,
                            {
                                color:
                                    current === null
                                        ? colors.textSecondary
                                        : gradeTint(current),
                            },
                        ]}
                    >
                        {current === null ? "–" : fmt(current)}
                    </Text>
                </View>
                <AppIcon
                    name="long-arrow-right"
                    size={18}
                    color={colors.textSecondary}
                />
                <View style={styles.compareCol}>
                    {sectionLabel(testi.gradeSimulator.simulata)}
                    <Text
                        style={[
                            styles.compareValue,
                            {
                                color:
                                    simulated === null || items.length === 0
                                        ? colors.textSecondary
                                        : gradeTint(simulated),
                            },
                        ]}
                    >
                        {simulated === null || items.length === 0
                            ? "–"
                            : fmt(simulated)}
                    </Text>
                    {delta !== null && (
                        <Text
                            style={[
                                styles.delta,
                                {
                                    color:
                                        delta >= 0
                                            ? colors.success
                                            : colors.danger,
                                },
                            ]}
                        >
                            <AppIcon
                                name={delta >= 0 ? "caret-up" : "caret-down"}
                                size={13}
                                color={
                                    delta >= 0 ? colors.success : colors.danger
                                }
                            />
                            {(delta >= 0 ? " +" : " ") + fmt(delta)}
                        </Text>
                    )}
                </View>
            </View>
            {items.length === 0 && (
                <Text style={[styles.hint, { color: colors.textSecondary }]}>
                    {testi.gradeSimulator.aggiungiUnoOPiuVoti}
                </Text>
            )}
            {general && (
                <Text style={[styles.hint, { color: colors.textSecondary }]}>
                    {testi.gradeSimulator.ogniVotoContaComePreso}
                </Text>
            )}
        </FadeInView>
    )

    // ------------------------------------------------------------- Obiettivo
    const renderObiettivo = () => {
        // General mode: the grade "in any subject" whose expected effect
        // brings the general average (with the simulated grades) to target.
        const goal = general
            ? riempi(testi.gradeSimulator.portareLaMediaGeneraleA, {
                  fmtGrade: fmtGrade(target),
              })
            : riempi(testi.gradeSimulator.arrivareA, {
                  fmtGrade: fmtGrade(target),
              })
        const where = general ? testi.gradeSimulator.inUnaMateriaQualsiasi : ""
        const base = simulated ?? current
        let exact: number
        let tens: number
        if (general) {
            const { a, b } = anySubjectEffect(subjectRows, nextWeight)
            const gap = target - (base ?? 0)
            exact = (gap + b) / a
            const per10 = a * MAX_GRADE - b
            tens = per10 > 0 ? Math.ceil(gap / per10 - 1e-9) : Infinity
        } else {
            exact =
                simWeight > 0
                    ? neededGrade(target, simSum, simWeight, nextWeight)
                    : target
            tens =
                simWeight > 0
                    ? tensNeeded(target, simSum, simWeight, nextWeight)
                    : Infinity
        }
        // Grades go in quarter steps: round up so the target is reached.
        const needed = Math.ceil(exact * 4 - 1e-9) / 4
        let big: string
        let bigIcon: string | null = null
        let caption: string
        let tone: string
        if (needed <= MIN_GRADE) {
            big = ""
            bigIcon = "check-circle"
            caption = general
                ? riempi(testi.gradeSimulator.obiettivoAlSicuroLaMedia, {
                      fmtGrade: fmtGrade(target),
                      where,
                  })
                : riempi(testi.gradeSimulator.obiettivoAlSicuroRestiAd, {
                      fmtGrade: fmtGrade(target),
                  })
            tone = colors.success
        } else if (needed <= MAX_GRADE) {
            big = fmtGrade(needed)
            caption = riempi(testi.gradeSimulator.eIlVotoMinimoChe, {
                where,
                nextWeight,
                goal,
            })
            tone =
                needed < 6
                    ? colors.success
                    : needed <= 8
                      ? colors.accent
                      : colors.warning
        } else {
            big = Number.isFinite(tens) ? tens + "×10" : ""
            if (!Number.isFinite(tens)) bigIcon = "times-circle"
            caption = Number.isFinite(tens)
                ? riempi(testi.gradeSimulator.conUnSoloVotoNon, {
                      tens,
                      where,
                      nextWeight,
                      goal,
                  })
                : testi.gradeSimulator.unaMediaDi10Si
            tone = colors.danger
        }

        const pos = (v: number): `${number}%` => {
            const c = Math.min(MAX_GRADE, Math.max(MIN_GRADE, v))
            return `${((c - MIN_GRADE) / (MAX_GRADE - MIN_GRADE)) * 100}%`
        }

        return (
            <FadeInView key="obiettivo" distance={4} duration={160}>
                {sectionLabel(
                    general
                        ? testi.gradeSimulator.mediaGeneraleDaRaggiungere
                        : testi.gradeSimulator.mediaDaRaggiungere,
                )}
                <Slider
                    value={target}
                    min={4}
                    max={MAX_GRADE}
                    step={0.25}
                    onChange={setTarget}
                    format={fmtGrade}
                    tint={gradeTint(target)}
                    minLabel="4"
                    maxLabel="10"
                    accessibilityLabel={testi.gradeSimulator.mediaObiettivo}
                    theme={theme}
                />
                {sectionLabel(testi.gradeSimulator.pesoDellaProssimaProva)}
                <Slider
                    value={nextWeight}
                    min={10}
                    max={200}
                    step={5}
                    onChange={setNextWeight}
                    format={(v) => v + "%"}
                    minLabel="10%"
                    maxLabel="200%"
                    accessibilityLabel={
                        testi.gradeSimulator.pesoDellaProssimaProva2
                    }
                    theme={theme}
                />

                {base !== null && (
                    <View style={styles.scale}>
                        <View
                            style={[
                                styles.scaleTrack,
                                { backgroundColor: colors.border },
                            ]}
                        />
                        <View
                            style={[
                                styles.scaleMarker,
                                {
                                    left: pos(base),
                                    backgroundColor: colors.textSecondary,
                                },
                            ]}
                        />
                        <View
                            style={[
                                styles.scaleMarker,
                                styles.scaleTarget,
                                {
                                    left: pos(target),
                                    backgroundColor: gradeTint(target),
                                },
                            ]}
                        />
                        <View style={styles.scaleLegend}>
                            <Text
                                style={[
                                    styles.scaleText,
                                    { color: colors.textSecondary },
                                ]}
                            >
                                <AppIcon
                                    name="circle"
                                    size={10}
                                    color={colors.textSecondary}
                                />{" "}
                                {items.length > 0
                                    ? testi.gradeSimulator.simulataMinuscolo
                                    : testi.gradeSimulator
                                          .attualeMinuscolo}{" "}
                                {fmt(base)}
                            </Text>
                            <Text
                                style={[
                                    styles.scaleText,
                                    { color: gradeTint(target) },
                                ]}
                            >
                                <AppIcon
                                    name="diamond"
                                    size={10}
                                    color={gradeTint(target)}
                                />{" "}
                                {testi.gradeSimulator.obiettivo}
                                {fmtGrade(target)}
                            </Text>
                        </View>
                    </View>
                )}

                <View
                    style={[
                        styles.result,
                        { backgroundColor: tone + "1A", borderColor: tone },
                    ]}
                >
                    {bigIcon ? (
                        <AppIcon name={bigIcon} size={34} color={tone} />
                    ) : (
                        <Text style={[styles.resultBig, { color: tone }]}>
                            {big}
                        </Text>
                    )}
                    <Text
                        style={[
                            styles.resultCaption,
                            { color: colors.textPrimary },
                        ]}
                    >
                        {caption}
                    </Text>
                </View>
                {items.length > 0 && (
                    <Text
                        style={[styles.hint, { color: colors.textSecondary }]}
                    >
                        {riempi(testi.gradeSimulator.ilCalcoloIncludeIVoti, {
                            length: items.length,
                        })}
                    </Text>
                )}
            </FadeInView>
        )
    }

    return (
        <View
            style={[
                styles.card,
                { backgroundColor: colors.card, borderColor: colors.border },
            ]}
        >
            <PressableScale
                onPress={() => setOpen((o) => !o)}
                pressedScale={0.98}
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                style={styles.toggle}
            >
                <View
                    style={[
                        styles.toggleIcon,
                        { backgroundColor: colors.accent + "22" },
                    ]}
                >
                    <AppIcon
                        name="calculator"
                        size={15}
                        color={colors.accent}
                    />
                </View>
                <View style={{ flex: 1 }}>
                    <Text
                        style={[
                            styles.toggleText,
                            { color: colors.textPrimary },
                        ]}
                    >
                        {testi.gradeSimulator.simulatoreEObiettivo}
                    </Text>
                    <Text
                        style={[
                            styles.toggleSub,
                            { color: colors.textSecondary },
                        ]}
                        numberOfLines={1}
                    >
                        {subjectLabel}
                    </Text>
                </View>
                <AppIcon
                    name={open ? "chevron-up" : "chevron-down"}
                    size={12}
                    color={colors.textSecondary}
                />
            </PressableScale>

            {open && (
                <FadeInView distance={4} duration={160}>
                    <View
                        style={[
                            styles.segments,
                            { backgroundColor: colors.cardAlt },
                        ]}
                    >
                        {segment(
                            "simula",
                            testi.gradeSimulator.simulaVoti,
                            "flask",
                        )}
                        {segment(
                            "obiettivo",
                            testi.gradeSimulator.obiettivoMedia,
                            "bullseye",
                        )}
                    </View>
                    {mode === "simula" ? renderSimula() : renderObiettivo()}
                    <View style={{ height: 14 }} />
                </FadeInView>
            )}
        </View>
    )
}

const styles = StyleSheet.create({
    card: {
        borderRadius: 14,
        borderWidth: 1,
        marginTop: 12,
        paddingHorizontal: 14,
    },
    toggle: {
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingVertical: 12,
    },
    toggleIcon: {
        width: 34,
        height: 34,
        borderRadius: 10,
        alignItems: "center",
        justifyContent: "center",
    },
    toggleText: { fontSize: 15, fontWeight: "700" },
    toggleSub: { fontSize: 12, marginTop: 1 },
    segments: {
        flexDirection: "row",
        borderRadius: 12,
        padding: 4,
        marginBottom: 14,
    },
    segment: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        paddingVertical: 9,
        borderRadius: 9,
    },
    segmentText: { fontSize: 13, fontWeight: "700" },
    sectionLabel: {
        fontSize: 11,
        fontWeight: "700",
        letterSpacing: 0.6,
        marginTop: 4,
    },
    hint: { fontSize: 12, lineHeight: 17, marginTop: 10, textAlign: "center" },
    addBtn: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        borderRadius: 12,
        paddingVertical: 12,
        marginTop: 14,
    },
    addText: { color: "#FFFFFF", fontWeight: "700", fontSize: 14 },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
    chip: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        borderWidth: 1,
        borderRadius: 16,
        paddingHorizontal: 11,
        paddingVertical: 6,
    },
    chipText: { fontSize: 14, fontWeight: "800" },
    chipWeight: { fontSize: 11, fontWeight: "700" },
    compare: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-around",
        borderWidth: 1,
        borderRadius: 12,
        paddingVertical: 12,
        marginTop: 14,
    },
    compareCol: { alignItems: "center", minWidth: 90 },
    compareValue: { fontSize: 26, fontWeight: "900", marginTop: 2 },
    delta: { fontSize: 12, fontWeight: "800", marginTop: 2 },
    notice: {
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingVertical: 8,
    },
    noticeText: { flex: 1, fontSize: 13, lineHeight: 19 },
    scale: { marginTop: 14, height: 34 },
    scaleTrack: { height: 4, borderRadius: 2, marginTop: 5 },
    scaleMarker: {
        position: "absolute",
        top: 1,
        width: 12,
        height: 12,
        marginLeft: -6,
        borderRadius: 6,
    },
    scaleTarget: { borderRadius: 2, transform: [{ rotate: "45deg" }] },
    scaleLegend: {
        flexDirection: "row",
        justifyContent: "space-between",
        marginTop: 8,
    },
    scaleText: { fontSize: 11, fontWeight: "700" },
    result: {
        flexDirection: "row",
        alignItems: "center",
        gap: 14,
        borderWidth: 1,
        borderRadius: 12,
        padding: 14,
        marginTop: 12,
    },
    resultBig: {
        fontSize: 30,
        fontWeight: "900",
        minWidth: 56,
        textAlign: "center",
    },
    resultCaption: { flex: 1, fontSize: 13, lineHeight: 19, fontWeight: "600" },
})
