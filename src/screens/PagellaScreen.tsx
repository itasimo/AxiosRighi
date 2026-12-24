import { riempi, testi } from "../testi"
import React, { useCallback, useEffect, useState } from "react"
import {
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from "react-native"
import { AppIcon } from "../components/AppIcon"
import { LinkifiedText } from "../components/LinkifiedText"
import { RefreshControl } from "../components/RefreshControl"
import { ActionButton, SkeletonList, toast } from "../components/ui"
import { getColors, type ThemeMode } from "../constants/colors"
import { ApiService } from "../services/apiService"
import { documentError, openPagella } from "../services/documents"
import { SchoolYear } from "../services/schoolYear"
import {
    isSufficiente,
    totaleAssenze,
    type Pagella,
    type PagellaMateria,
} from "../utils/pagella"

const RED = "#EF4444"
const GREEN = "#10B981"

const gradeColor = (valore: number | null, fallback: string) =>
    valore === null ? fallback : isSufficiente(valore) ? GREEN : RED

/** Ultima pagella pubblicata, altrimenti il primo periodo. */
const defaultId = (list: Pagella[]): string | null =>
    ([...list].reverse().find((p) => p.stato === "disponibile") ?? list[0])
        ?.id ?? null

/** "PRIMO QUADRIMESTRE (09/09/2025 - 25/01/2026)" -> senza le date. */
const shortPeriod = (name: string) => name.replace(/\s*\(.*\)\s*$/, "") || name

export const PagellaScreen: React.FC<{ theme?: ThemeMode }> = ({
    theme = "dark",
}) => {
    const colors = getColors(theme)
    const cacheKey = SchoolYear.cacheKey("pagella")
    const [data, setData] = useState<Pagella[]>(
        () => ApiService.peek(cacheKey) ?? [],
    )
    const [loading, setLoading] = useState(() => !ApiService.peek(cacheKey))
    const [refreshing, setRefreshing] = useState(false)
    const [error, setError] = useState(false)
    const [selectedId, setSelectedId] = useState<string | null>(null)
    const [open, setOpen] = useState<Record<string, boolean>>({})
    const [marking, setMarking] = useState(false)
    const [downloading, setDownloading] = useState(false)

    const loadData = useCallback(async () => {
        try {
            setData(await ApiService.getPagelle())
            setError(false)
        } catch (e) {
            console.warn("pagella:", e)
            setError(true)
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

    const current =
        data.find((p) => p.id === selectedId) ??
        data.find((p) => p.id === defaultId(data))

    const markRead = async (pagella: Pagella) => {
        setMarking(true)
        try {
            await ApiService.segnaPagellaLetta(pagella)
            setData((prev) =>
                prev.map((p) =>
                    p.id === pagella.id ? { ...p, letta: true } : p,
                ),
            )
            toast.success(testi.pagella.pagellaSegnataComeLetta)
        } catch {
            toast.error(testi.pagella.nonEStatoPossibileSegnarla)
        } finally {
            setMarking(false)
        }
    }

    const download = async (pagella: Pagella) => {
        setDownloading(true)
        try {
            await openPagella(pagella.periodo, pagella.url)
        } catch (e) {
            console.warn("pagella pdf:", e)
            toast.error(documentError(e))
        } finally {
            setDownloading(false)
        }
    }

    const card = [
        styles.card,
        { backgroundColor: colors.card, borderColor: colors.border },
    ]
    const secondary = { color: colors.textSecondary }
    const primary = { color: colors.textPrimary }

    const renderMessage = (icon: string, title: string, text: string) => (
        <View style={[card, styles.message]}>
            <AppIcon name={icon} size={28} color={colors.textSecondary} />
            <Text style={[styles.messageTitle, primary]}>{title}</Text>
            <Text style={[styles.messageText, secondary]}>{text}</Text>
        </View>
    )

    const renderField = (label: string, value: string) => (
        <View key={label} style={styles.field}>
            <Text style={[styles.fieldLabel, secondary]}>{label}</Text>
            <LinkifiedText
                text={value}
                linkColor={colors.accent}
                style={[styles.fieldText, primary]}
            />
        </View>
    )

    const renderMateria = (m: PagellaMateria, idx: number, p: Pagella) => {
        const key = p.id + "|" + idx
        const obiettivi = m.obiettivi ?? []
        const hasDetails =
            !!m.giudizio ||
            !!m.recupero ||
            m.dettagli.length > 0 ||
            obiettivi.length > 0 ||
            m.carenza.length > 0
        const debito = !!m.recupero || m.carenza.length > 0
        const isOpen = !!open[key]
        const color = gradeColor(m.valore, colors.textSecondary)
        return (
            <View
                key={key}
                style={[
                    idx > 0 && {
                        borderTopWidth: 1,
                        borderTopColor: colors.border,
                    },
                ]}
            >
                <TouchableOpacity
                    disabled={!hasDetails}
                    onPress={() =>
                        setOpen((prev) => ({ ...prev, [key]: !prev[key] }))
                    }
                    accessibilityRole={hasDetails ? "button" : undefined}
                    accessibilityState={
                        hasDetails ? { expanded: isOpen } : undefined
                    }
                    style={styles.row}
                >
                    <View style={styles.rowText}>
                        <Text style={[styles.subject, primary]}>{m.nome}</Text>
                        <View style={styles.rowMeta}>
                            {m.assenze !== null && (
                                <Text style={[styles.meta, secondary]}>
                                    {m.assenze === 1
                                        ? testi.pagella.n1OraDiAssenza
                                        : riempi(testi.pagella.oreDiAssenza, {
                                              assenze: m.assenze,
                                          })}
                                </Text>
                            )}
                            {debito && (
                                <Text style={[styles.meta, styles.debito]}>
                                    {/* Axios non dice sul web se e' gia'
                                        stata recuperata: solo la modalita'. */}
                                    {m.recupero
                                        ? riempi(testi.pagella.recupero, {
                                              recupero: m.recupero,
                                          })
                                        : testi.pagella.carenza}
                                </Text>
                            )}
                        </View>
                    </View>
                    <View
                        style={[
                            styles.grade,
                            { backgroundColor: color + "22" },
                        ]}
                    >
                        <Text
                            style={[styles.gradeText, { color }]}
                            numberOfLines={1}
                        >
                            {m.voto || "–"}
                        </Text>
                    </View>
                    <View style={styles.caret}>
                        {hasDetails && (
                            <AppIcon
                                name={isOpen ? "chevron-up" : "chevron-down"}
                                size={12}
                                color={colors.textSecondary}
                            />
                        )}
                    </View>
                </TouchableOpacity>
                {isOpen && hasDetails && (
                    <View style={styles.details}>
                        {m.dettagli.map((d, i) =>
                            renderField(
                                d.label ||
                                    riempi(testi.pagella.voto, {
                                        valore: i + 1,
                                    }),
                                d.voto,
                            ),
                        )}
                        {obiettivi.length > 0 && (
                            <View style={styles.field}>
                                <Text style={[styles.fieldLabel, secondary]}>
                                    {testi.pagella.obiettivi}
                                </Text>
                                {obiettivi.map((o, i) => (
                                    <View key={i} style={styles.goal}>
                                        {!!o.descrizione && (
                                            <Text
                                                style={[
                                                    styles.fieldText,
                                                    primary,
                                                ]}
                                            >
                                                {o.descrizione}
                                            </Text>
                                        )}
                                        {!!o.livello && (
                                            <Text
                                                style={[
                                                    styles.goalLevel,
                                                    { color: colors.accent },
                                                ]}
                                            >
                                                {o.livello}
                                            </Text>
                                        )}
                                    </View>
                                ))}
                            </View>
                        )}
                        {!!m.giudizio &&
                            renderField(testi.pagella.giudizio, m.giudizio)}
                        {!!m.recupero &&
                            renderField(testi.pagella.recupero2, m.recupero)}
                        {m.carenza.map((c) => renderField(c.label, c.testo))}
                    </View>
                )}
            </View>
        )
    }

    const renderSummary = (p: Pagella) => {
        const assenze = totaleAssenze(p.materie)
        const debiti = p.materie.filter(
            (m) => m.recupero || m.carenza.length > 0,
        ).length
        const stats: { label: string; value: string }[] = []
        if (assenze !== null)
            stats.push({
                label: testi.pagella.oreDiAssenza2,
                value: String(assenze),
            })
        stats.push({ label: testi.pagella.carenze, value: String(debiti) })
        if (p.crediti !== null)
            stats.push({
                label: testi.pagella.crediti,
                value: String(p.crediti),
            })
        return (
            <View style={card}>
                <Text style={[styles.avgLabel, secondary]}>
                    {testi.pagella.media}
                </Text>
                <Text
                    style={[
                        styles.avgValue,
                        { color: gradeColor(p.media, colors.textSecondary) },
                    ]}
                >
                    {p.media === null
                        ? "–"
                        : p.media.toFixed(2).replace(".", ",")}
                </Text>
                {!!p.esito && (
                    <Text style={[styles.esito, primary]}>{p.esito}</Text>
                )}
                <View style={styles.stats}>
                    {stats.map((s) => (
                        <View key={s.label} style={styles.stat}>
                            <Text style={[styles.statValue, primary]}>
                                {s.value}
                            </Text>
                            <Text style={[styles.meta, secondary]}>
                                {s.label}
                            </Text>
                        </View>
                    ))}
                </View>
            </View>
        )
    }

    const renderPagella = (p: Pagella) => {
        if (p.stato === "nonPubblicata") {
            return renderMessage(
                "lock",
                testi.pagella.nonAncoraPubblicata,
                p.visibileDal
                    ? riempi(testi.pagella.laScuolaLaRenderaVisibile, {
                          visibileDal: p.visibileDal,
                      })
                    : testi.pagella.laScuolaNonHaAncora,
            )
        }
        if (p.stato === "vuota") {
            return renderMessage(
                "file-text-o",
                testi.pagella.nessunVoto,
                testi.pagella.perQuestoPeriodoNonCi,
            )
        }
        return (
            <>
                {renderSummary(p)}
                {!!p.giudizio && (
                    <View style={card}>
                        {renderField(testi.pagella.giudizio, p.giudizio)}
                    </View>
                )}
                <View style={[card, styles.listCard]}>
                    {p.materie.map((m, i) => renderMateria(m, i, p))}
                </View>
                {!!p.livelli?.length && (
                    <View style={[card, styles.legend]}>
                        <Text style={[styles.subject, primary]}>
                            {testi.pagella.legendaDeiLivelli}
                        </Text>
                        {p.livelli.map((l) =>
                            renderField(l.nome, l.definizione),
                        )}
                    </View>
                )}
                <ActionButton
                    theme={theme}
                    icon="download"
                    label={testi.pagella.apriIlPdf}
                    loadingLabel={testi.pagella.scarico}
                    loading={downloading}
                    style={styles.action}
                    onPress={() => download(p)}
                />
                {p.letta === false && !!p.ref?.idAlunno && (
                    <ActionButton
                        theme={theme}
                        variant="secondary"
                        icon="check"
                        label={testi.pagella.segnaComeLetta}
                        loadingLabel={testi.comuni.invioInCorso}
                        loading={marking}
                        style={styles.action}
                        onPress={() => markRead(p)}
                    />
                )}
            </>
        )
    }

    return (
        <ScrollView
            style={{ backgroundColor: colors.background }}
            contentContainerStyle={styles.content}
            refreshControl={
                <RefreshControl
                    refreshing={refreshing}
                    onRefresh={onRefresh}
                    tintColor={colors.textPrimary}
                />
            }
        >
            <Text style={[styles.title, primary]}>{testi.comuni.pagella}</Text>

            {data.length > 1 && (
                <View style={styles.periods}>
                    {data.map((p) => {
                        const active = p.id === current?.id
                        return (
                            <TouchableOpacity
                                key={p.id}
                                onPress={() => setSelectedId(p.id)}
                                accessibilityRole="button"
                                accessibilityState={{ selected: active }}
                                style={[
                                    styles.period,
                                    {
                                        backgroundColor: active
                                            ? colors.accent
                                            : colors.card,
                                        borderColor: active
                                            ? colors.accent
                                            : colors.border,
                                    },
                                ]}
                            >
                                <Text
                                    style={[
                                        styles.periodText,
                                        {
                                            color: active
                                                ? "#FFFFFF"
                                                : colors.textSecondary,
                                        },
                                    ]}
                                >
                                    {shortPeriod(p.periodo)}
                                </Text>
                            </TouchableOpacity>
                        )
                    })}
                </View>
            )}

            {loading ? (
                <SkeletonList
                    theme={theme}
                    count={4}
                    style={{ paddingHorizontal: 0 }}
                />
            ) : current ? (
                renderPagella(current)
            ) : error ? (
                renderMessage(
                    "exclamation-circle",
                    testi.pagella.pagellaNonCaricata,
                    testi.pagella.ilRegistroNonHaRisposto,
                )
            ) : (
                renderMessage(
                    "file-text-o",
                    testi.pagella.nessunaPagella,
                    testi.pagella.nonCiSonoPagellePer,
                )
            )}
        </ScrollView>
    )
}

const styles = StyleSheet.create({
    content: { padding: 20, paddingBottom: 40 },
    title: { fontSize: 24, fontWeight: "bold", marginBottom: 16 },
    periods: {
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 8,
        marginBottom: 16,
    },
    period: {
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 20,
        borderWidth: 1,
    },
    periodText: { fontSize: 13, fontWeight: "600" },
    card: { borderRadius: 16, borderWidth: 1, padding: 16, marginBottom: 16 },
    listCard: { paddingVertical: 4 },
    legend: { gap: 12 },
    goal: { marginBottom: 8 },
    goalLevel: { fontSize: 13, fontWeight: "700", marginTop: 2 },
    message: { alignItems: "center", paddingVertical: 32, gap: 10 },
    messageTitle: { fontSize: 17, fontWeight: "bold", textAlign: "center" },
    messageText: { fontSize: 14, lineHeight: 20, textAlign: "center" },
    avgLabel: { fontSize: 12, letterSpacing: 1, textAlign: "center" },
    avgValue: { fontSize: 36, fontWeight: "bold", textAlign: "center" },
    esito: {
        fontSize: 15,
        fontWeight: "600",
        textAlign: "center",
        marginTop: 4,
    },
    stats: { flexDirection: "row", marginTop: 14 },
    stat: { flex: 1, alignItems: "center", gap: 2 },
    statValue: { fontSize: 18, fontWeight: "bold" },
    row: { flexDirection: "row", alignItems: "center", paddingVertical: 12 },
    rowText: { flex: 1, paddingRight: 12 },
    rowMeta: { flexDirection: "row", flexWrap: "wrap", columnGap: 10 },
    subject: { fontSize: 14, fontWeight: "600" },
    meta: { fontSize: 12, marginTop: 2 },
    debito: { color: RED, fontWeight: "600" },
    grade: {
        minWidth: 44,
        maxWidth: 120,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 10,
        alignItems: "center",
    },
    gradeText: { fontSize: 16, fontWeight: "bold" },
    caret: { width: 22, alignItems: "flex-end" },
    details: { paddingBottom: 12, gap: 10 },
    field: { gap: 2 },
    fieldLabel: { fontSize: 12, fontWeight: "600" },
    fieldText: { fontSize: 14, lineHeight: 20 },
    action: { marginBottom: 12 },
})
