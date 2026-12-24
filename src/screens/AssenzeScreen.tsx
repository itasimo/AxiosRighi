import { riempi, testi } from "../testi"
import React, { useCallback, useEffect, useState } from "react"
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    ActivityIndicator,
    Modal,
} from "react-native"
import { RefreshControl } from "../components/RefreshControl"
import { toast } from "../components/ui"
import { ApiService } from "../services/apiService"
import { SchoolYear } from "../services/schoolYear"
import { useHoldApp } from "../services/appBusy"
import { DataCache } from "../services/cache"
import { Feedback } from "../services/feedback"
import { friendlyError } from "../utils/errors"
import { showDialog } from "../components/Dialog"
import { ListState, type LoadStatus } from "../components/ListState"
import { UniversalCard } from "../components/UniversalCard"
import { getColors, ThemeMode } from "../constants/colors"
import { calcoloIndicator } from "../utils/flags"
import type { SchoolRules } from "../utils/schoolRules"

const NL = String.fromCharCode(10)

type FilterKey = "tutte" | "daGiustificare" | "giustificate"

const FILTERS: { key: FilterKey; label: string }[] = [
    { key: "tutte", label: testi.comuni.tutte },
    { key: "daGiustificare", label: testi.assenze.daGiustificare },
    { key: "giustificate", label: testi.assenze.giustificate },
]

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

export const AssenzeScreen: React.FC<{ theme?: ThemeMode }> = ({
    theme = "dark",
}) => {
    const [data, setData] = useState<any[]>(
        () => ApiService.peek("assenze") ?? [],
    )
    const [status, setStatus] = useState<LoadStatus>(() =>
        ApiService.peek("assenze") ? "ok" : "loading",
    )
    const [refreshing, setRefreshing] = useState(false)
    const [filter, setFilter] = useState<FilterKey>("tutte")
    const [selected, setSelected] = useState<any | null>(null)
    const [motivo, setMotivo] = useState<string | null>(null)
    // null = non ancora caricati, [] = la scuola non chiede il motivo.
    const [motivi, setMotivi] = useState<string[] | null>(null)
    const [submitting, setSubmitting] = useState(false)
    const [regole, setRegole] = useState<SchoolRules | null>(null)
    const colors = getColors(theme)

    const loadData = useCallback(async () => {
        try {
            const list = await ApiService.getAssenze()
            setData(list)
            setStatus("ok")
            if (!SchoolYear.isPast())
                Feedback.checkGiustificate(
                    list
                        .filter((a) => a?.giustificata !== true)
                        .map((a) => String(a?.id)),
                )
        } catch (e) {
            console.warn(e)
            setStatus((now) => (now === "ok" ? now : "error"))
        }
    }, [])

    // I motivi servono solo a chi puo' giustificare: Axios li rifiuta agli
    // altri, e non e' un errore.
    const loadMotivi = useCallback(async () => {
        try {
            const rules = await ApiService.getRegole()
            setRegole(rules)
            if (rules.giustifica)
                setMotivi(await ApiService.getOpzioni("motivi"))
        } catch (e) {
            console.warn("motivi:", e)
        }
    }, [])

    useEffect(() => {
        loadData()
        loadMotivi()
    }, [loadData, loadMotivi])
    useHoldApp(!!selected)

    // Stesse condizioni dell'app ufficiale.
    const bloccata = (item: any): string | null => {
        if (SchoolYear.isPast()) return testi.assenze.annoPassatoSolaLettura
        if (item?.giustificabile === false)
            return testi.assenze.nonGiustificabileDallApp
        if (regole?.giustifica === false)
            return testi.assenze.questoAccountNonEAutorizzato
        return null
    }

    const onRefresh = async () => {
        setRefreshing(true)
        await loadData()
        setRefreshing(false)
    }

    const totale = data.length
    const giustificate = data.filter((a) => a?.giustificata === true).length
    const daGiustificare = totale - giustificate

    const filtered = data
        .filter((item) => {
            if (filter === "giustificate") return item?.giustificata === true
            if (filter === "daGiustificare") return item?.giustificata !== true
            return true
        })
        .sort((a, b) => parseDay(b?.data) - parseDay(a?.data))

    const groups: { key: string; label: string; items: any[] }[] = []
    for (const item of filtered) {
        const label = item?.quadrimestre || testi.comuni.assenze
        const existing = groups.find((g) => g.label === label)
        if (existing) existing.items.push(item)
        else
            groups.push({
                key: label + "-" + groups.length,
                label,
                items: [item],
            })
    }

    const renderStat = (
        label: string,
        value: number,
        color: string,
        background: string,
    ) => (
        <View
            style={[
                styles.statBox,
                { backgroundColor: background, borderColor: colors.border },
            ]}
        >
            <Text style={[styles.statValue, { color }]}>{value}</Text>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
                {label}
            </Text>
        </View>
    )

    const openGiustifica = (item: any) => {
        if (item?.giustificata === true || bloccata(item)) return
        if (motivi === null) loadMotivi()
        setSelected(item)
        // Preselezionato solo se la scuola lo rende facoltativo.
        setMotivo(motivi?.find((m) => m === "Non specificato") ?? null)
    }

    const pronta = motivi !== null && (motivi.length === 0 || motivo !== null)

    const submitGiustifica = async () => {
        if (!selected || !pronta) return
        setSubmitting(true)
        try {
            await ApiService.giustificaAssenza(selected, motivo)
            setData((prev) =>
                prev.map((a) =>
                    a.id === selected.id
                        ? {
                              ...a,
                              giustificata: true,
                              giustificataDa: testi.assenze.tu,
                          }
                        : a,
                ),
            )
            Feedback.giustificata(String(selected.id))
            setSelected(null)
            toast.success(testi.assenze.giustificazioneInviataAllaScuola)
        } catch (e) {
            setSelected(null)
            showDialog(
                testi.assenze.giustificazioneNonConfermata,
                friendlyError(e, testi.assenze.laScuolaNonLHa),
            )
            // Se la richiesta era arrivata lo stesso, l'elenco lo mostra.
            loadData()
        } finally {
            setSubmitting(false)
        }
    }

    const cardFor = (item: any, idx: number) => {
        const justified = item?.giustificata === true
        const blocco = bloccata(item)
        const lines: string[] = []
        if (item?.orario) {
            lines.push(
                riempi(testi.assenze.ora, {
                    orario: item.orario,
                    valore: item?.ora
                        ? riempi(testi.assenze.oraNumero, { ora: item.ora })
                        : "",
                }),
            )
        }
        lines.push(item?.motivo || testi.assenze.nessunMotivoIndicato)
        if (justified) {
            const da = item?.giustificataDa
            const automatica = da === "Permanente" || da === "Periodica"
            const who = da || "N/D"
            const when = item?.giustificataData
                ? riempi(testi.assenze.quando, { data: item.giustificataData })
                : ""
            lines.push(
                automatica
                    ? riempi(testi.assenze.giustificazione, {
                          da: da.toLowerCase(),
                          when,
                      })
                    : riempi(testi.assenze.giustificataDa, { who, when }),
            )
        }

        return (
            <UniversalCard
                key={(item?.id || "assenza") + "-" + idx}
                subject={item?.tipo || testi.comuni.assenza}
                date={item?.data || ""}
                title={
                    justified
                        ? undefined
                        : (blocco ?? testi.assenze.toccaPerGiustificare)
                }
                content={lines.join(NL)}
                type={item?.tipo || testi.comuni.assenza}
                badgeText={
                    justified
                        ? testi.comuni.giustificata
                        : testi.comuni.daGiustificare
                }
                badgeColor={justified ? "#10B981" : "#EF4444"}
                indicator={calcoloIndicator(item?.calcolata, theme)}
                onPress={
                    justified || blocco ? undefined : () => openGiustifica(item)
                }
                theme={theme}
            />
        )
    }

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
                    {testi.assenze.assenzeEGiustificazioni}
                </Text>
                <Text
                    style={[styles.subtitle, { color: colors.textSecondary }]}
                >
                    {SchoolYear.isPast()
                        ? testi.assenze.totaleDellAnnoScelto
                        : testi.assenze.totaleDiQuestAnnoScolastico}
                </Text>
            </View>

            <View
                style={[
                    styles.statsRow,
                    // Zeri non veri finche' i dati non arrivano.
                    status !== "ok" && { display: "none" },
                ]}
            >
                {renderStat(
                    testi.assenze.totale,
                    totale,
                    colors.tint,
                    colors.cardAlt,
                )}
                {renderStat(
                    testi.assenze.giustificate,
                    giustificate,
                    colors.success,
                    colors.cardAlt,
                )}
                {renderStat(
                    testi.assenze.daGiustificare,
                    daGiustificare,
                    colors.danger,
                    colors.cardAlt,
                )}
            </View>

            <View style={styles.filterRow}>
                {FILTERS.map((f) => {
                    const active = filter === f.key
                    return (
                        <TouchableOpacity
                            key={f.key}
                            activeOpacity={0.8}
                            onPress={() => setFilter(f.key)}
                            style={[
                                styles.filterChip,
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
                                    styles.filterText,
                                    {
                                        color: active
                                            ? "#FFFFFF"
                                            : colors.textSecondary,
                                    },
                                ]}
                            >
                                {f.label}
                            </Text>
                        </TouchableOpacity>
                    )
                })}
            </View>

            {filtered.length === 0 ? (
                <ListState
                    status={status}
                    empty={
                        totale === 0
                            ? testi.comuni.nessunaAssenzaRegistrata
                            : filter === "daGiustificare"
                              ? testi.assenze.nienteDaGiustificare
                              : testi.assenze.nessunaAssenzaGiustificata
                    }
                    onRetry={loadData}
                    theme={theme}
                />
            ) : (
                groups.map((group) => (
                    <View key={group.key}>
                        <View style={styles.groupHeader}>
                            <Text
                                style={[
                                    styles.groupTitle,
                                    { color: colors.textSecondary },
                                ]}
                            >
                                {group.label}
                            </Text>
                            <Text
                                style={[
                                    styles.groupCount,
                                    { color: colors.tint },
                                ]}
                            >
                                {group.items.length}
                            </Text>
                        </View>
                        {group.items.map(cardFor)}
                    </View>
                ))
            )}

            {data.some((a) => a?.giustificata !== true && !bloccata(a)) && (
                <Text style={[styles.note, { color: colors.textSecondary }]}>
                    {testi.assenze.toccaUnAssenzaDaGiustificare}
                </Text>
            )}

            <Modal
                visible={!!selected}
                transparent
                animationType="fade"
                onRequestClose={() => setSelected(null)}
            >
                <View style={styles.modalBackdrop}>
                    <View
                        style={[
                            styles.modalCard,
                            {
                                backgroundColor: colors.card,
                                borderColor: colors.border,
                            },
                        ]}
                    >
                        <Text
                            style={[
                                styles.modalTitle,
                                { color: colors.textPrimary },
                            ]}
                        >
                            {testi.assenze.giustifica}
                        </Text>
                        <Text
                            style={[
                                styles.modalSub,
                                { color: colors.textSecondary },
                            ]}
                        >
                            {selected?.data
                                ? selected.data +
                                  " - " +
                                  (selected?.tipo || testi.comuni.assenza)
                                : ""}
                        </Text>

                        <Text
                            style={[
                                styles.modalLabel,
                                { color: colors.textSecondary },
                            ]}
                        >
                            {motivi?.length === 0
                                ? testi.assenze.laScuolaNonChiedeIl
                                : motivi === null
                                  ? testi.assenze.caricoIMotiviSeNon
                                  : testi.assenze.scegliIlMotivo}
                        </Text>
                        <ScrollView
                            style={[
                                !motivi?.length && {
                                    display: "none",
                                },
                                styles.dropdown,
                                {
                                    backgroundColor: colors.cardAlt,
                                    borderColor: colors.border,
                                },
                            ]}
                            nestedScrollEnabled
                        >
                            {(motivi ?? []).map((m) => {
                                const active = motivo === m
                                return (
                                    <TouchableOpacity
                                        key={m}
                                        onPress={() => setMotivo(m)}
                                        style={[
                                            styles.option,
                                            active && {
                                                backgroundColor: colors.accent,
                                            },
                                        ]}
                                    >
                                        <Text
                                            style={[
                                                styles.optionText,
                                                {
                                                    color: active
                                                        ? "#FFFFFF"
                                                        : colors.textPrimary,
                                                },
                                            ]}
                                        >
                                            {m}
                                        </Text>
                                    </TouchableOpacity>
                                )
                            })}
                        </ScrollView>

                        <View style={styles.modalActions}>
                            <TouchableOpacity
                                style={[
                                    styles.btn,
                                    {
                                        backgroundColor: colors.cardAlt,
                                        borderColor: colors.border,
                                    },
                                ]}
                                onPress={() => setSelected(null)}
                                disabled={submitting}
                            >
                                <Text
                                    style={[
                                        styles.btnText,
                                        { color: colors.textPrimary },
                                    ]}
                                >
                                    {testi.comuni.annulla}
                                </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[
                                    styles.btn,
                                    { backgroundColor: colors.accent },
                                    !pronta && { opacity: 0.4 },
                                ]}
                                onPress={submitGiustifica}
                                disabled={submitting || !pronta}
                            >
                                {submitting ? (
                                    <ActivityIndicator
                                        color="#FFFFFF"
                                        size="small"
                                    />
                                ) : (
                                    <Text
                                        style={[
                                            styles.btnText,
                                            { color: "#FFFFFF" },
                                        ]}
                                    >
                                        {testi.assenze.giustifica}
                                    </Text>
                                )}
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>
        </ScrollView>
    )
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    header: { padding: 20, paddingBottom: 8 },
    title: { fontSize: 22, fontWeight: "bold" },
    subtitle: { fontSize: 12, marginTop: 6 },
    statsRow: {
        flexDirection: "row",
        gap: 8,
        paddingHorizontal: 16,
        marginBottom: 12,
    },
    statBox: {
        flex: 1,
        borderRadius: 12,
        borderWidth: 1,
        paddingVertical: 12,
        alignItems: "center",
    },
    statValue: { fontSize: 20, fontWeight: "bold" },
    statLabel: { fontSize: 10, marginTop: 4, textAlign: "center" },
    filterRow: {
        flexDirection: "row",
        gap: 8,
        paddingHorizontal: 16,
        marginBottom: 6,
    },
    filterChip: {
        flex: 1,
        paddingVertical: 9,
        borderRadius: 18,
        borderWidth: 1,
        alignItems: "center",
    },
    filterText: { fontSize: 12, fontWeight: "600" },
    groupHeader: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        paddingHorizontal: 20,
        marginTop: 14,
        marginBottom: 4,
    },
    groupTitle: {
        fontSize: 12,
        fontWeight: "700",
        letterSpacing: 0.6,
        textTransform: "uppercase",
    },
    groupCount: { fontSize: 12, fontWeight: "bold" },
    loadingBox: { paddingVertical: 30, alignItems: "center" },
    emptyText: {
        textAlign: "center",
        marginTop: 18,
        marginBottom: 10,
        fontStyle: "italic",
        fontSize: 13,
        paddingHorizontal: 20,
    },
    note: {
        textAlign: "center",
        fontSize: 11,
        lineHeight: 16,
        paddingHorizontal: 26,
        marginTop: 18,
        marginBottom: 24,
        fontStyle: "italic",
    },
    modalBackdrop: {
        flex: 1,
        backgroundColor: "rgba(0,0,0,0.55)",
        justifyContent: "center",
        paddingHorizontal: 20,
    },
    modalCard: {
        borderRadius: 16,
        borderWidth: 1,
        padding: 18,
        maxHeight: "85%",
    },
    modalTitle: { fontSize: 18, fontWeight: "bold" },
    modalSub: { fontSize: 13, marginTop: 4, marginBottom: 12 },
    modalLabel: {
        fontSize: 11,
        fontWeight: "800",
        letterSpacing: 1,
        textTransform: "uppercase",
        marginBottom: 6,
    },
    dropdown: { borderRadius: 10, borderWidth: 1, maxHeight: 220 },
    option: { paddingVertical: 11, paddingHorizontal: 14 },
    optionText: { fontSize: 14 },
    modalActions: { flexDirection: "row", gap: 10, marginTop: 16 },
    btn: {
        flex: 1,
        paddingVertical: 12,
        borderRadius: 10,
        borderWidth: 1,
        alignItems: "center",
        justifyContent: "center",
    },
    btnText: { fontSize: 14, fontWeight: "700" },
})
