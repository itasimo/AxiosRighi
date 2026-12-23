import React, { useCallback, useEffect, useState } from "react"
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    ActivityIndicator,
    Modal,
    Alert,
} from "react-native"
import { RefreshControl } from "../components/RefreshControl"
import { SkeletonList, toast } from "../components/ui"
import { ApiService } from "../services/apiService"
import { SchoolYear } from "../services/schoolYear"
import { UniversalCard } from "../components/UniversalCard"
import { getColors, ThemeMode } from "../constants/colors"
import { calcoloIndicator, calcoloLabel } from "../utils/flags"
import type { SchoolRules } from "../utils/schoolRules"

const NL = String.fromCharCode(10)

type FilterKey = "tutte" | "daGiustificare" | "giustificate"

const FILTERS: { key: FilterKey; label: string }[] = [
    { key: "tutte", label: "Tutte" },
    { key: "daGiustificare", label: "Da giustificare" },
    { key: "giustificate", label: "Giustificate" },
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
    const [loading, setLoading] = useState(() => !ApiService.peek("assenze"))
    const [refreshing, setRefreshing] = useState(false)
    const [, setError] = useState<string | null>(null)
    const [filter, setFilter] = useState<FilterKey>("tutte")
    const [selected, setSelected] = useState<any | null>(null)
    // Id del motivo: null = ancora da scegliere, "" = non specificato.
    const [motivo, setMotivo] = useState<string | null>(null)
    const [motivi, setMotivi] = useState<{ id: string; nome: string }[]>([])
    const [submitting, setSubmitting] = useState(false)
    const [regole, setRegole] = useState<SchoolRules | null>(null)
    const colors = getColors(theme)

    const loadData = useCallback(async () => {
        try {
            setError(null)
            setData(await ApiService.getAssenze())
        } catch (e: any) {
            console.warn(e)
            setError("Impossibile caricare le assenze.")
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        loadData()
        ApiService.getRegole()
            .then(setRegole)
            .catch(() => {})
        ApiService.getStrutturali()
            .then((s) =>
                setMotivi(
                    (s?.motiviGiustifica ?? []).map((m) => ({
                        id: String(m.id),
                        nome: String(m.nome).replace(/\s+/g, " ").trim(),
                    })),
                ),
            )
            .catch(() => {})
    }, [loadData])

    // Stesse condizioni dell'app ufficiale.
    const bloccata = (item: any): string | null => {
        if (SchoolYear.isPast()) return "Anno passato: sola lettura"
        if (item?.giustificabile === false) return "Non giustificabile dall'app"
        if (regole?.giustifica === false)
            return "Questo account non è autorizzato a giustificare"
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
        const label = item?.quadrimestre || "Assenze"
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
        setSelected(item)
        setMotivo(
            regole?.motivo === "nascosto" || regole?.motivo === "facoltativo"
                ? ""
                : null,
        )
    }

    const submitGiustifica = async () => {
        if (!selected || motivo === null) return
        setSubmitting(true)
        try {
            await ApiService.giustificaAssenza(
                selected.id,
                motivo,
                selected.tipo || "Assenza",
            )
            setData((prev) =>
                prev.map((a) =>
                    a.id === selected.id
                        ? {
                              ...a,
                              giustificata: true,
                              giustificataDa: "Tu",
                          }
                        : a,
                ),
            )
            setSelected(null)
            Alert.alert("Fatto", "Giustificazione inviata correttamente.")
        } catch (e: any) {
            // The error dialog (with the log) opens from ApiService; the toast
            // covers network errors, which don't produce a report.
            setSelected(null)
            toast.error(e?.message || "Impossibile giustificare.")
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
                "Ora: " +
                    item.orario +
                    (item?.ora ? " - " + item.ora + " ora" : ""),
            )
        }
        lines.push(item?.motivo || "Nessun motivo indicato")
        const calcolo = calcoloLabel(item?.calcolata)
        if (calcolo) lines.push(calcolo)
        if (justified) {
            const da = item?.giustificataDa
            const automatica = da === "Permanente" || da === "Periodica"
            const who = da || "N/D"
            const when = item?.giustificataData
                ? " il " + item.giustificataData
                : ""
            lines.push(
                automatica
                    ? "Giustificazione " + da.toLowerCase() + when
                    : "Giustificata da " + who + when,
            )
        }

        return (
            <UniversalCard
                key={(item?.id || "assenza") + "-" + idx}
                subject={item?.tipo || "Assenza"}
                date={item?.data || ""}
                title={
                    justified ? undefined : (blocco ?? "Tocca per giustificare")
                }
                content={lines.join(NL)}
                type={item?.tipo || "Assenza"}
                badgeText={justified ? "GIUSTIFICATA" : "DA GIUSTIFICARE"}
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
                    Assenze e Giustificazioni
                </Text>
                <Text
                    style={[styles.subtitle, { color: colors.textSecondary }]}
                >
                    Totale anno scolastico in corso
                </Text>
            </View>

            <View style={styles.statsRow}>
                {renderStat("Totale", totale, colors.tint, colors.cardAlt)}
                {renderStat(
                    "Giustificate",
                    giustificate,
                    colors.success,
                    colors.cardAlt,
                )}
                {renderStat(
                    "Da giustificare",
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

            {loading ? (
                <SkeletonList
                    theme={theme}
                    count={4}
                    style={{ paddingHorizontal: 0 }}
                />
            ) : filtered.length === 0 ? (
                <Text
                    style={[styles.emptyText, { color: colors.textSecondary }]}
                >
                    {totale === 0
                        ? "Nessuna assenza registrata."
                        : "Nessuna corrispondenza con il filtro attivo."}
                </Text>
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

            <Text style={[styles.note, { color: colors.textSecondary }]}>
                Tocca una assenza da giustificare per aprirla.
            </Text>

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
                            Giustifica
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
                                  (selected?.tipo || "Assenza")
                                : ""}
                        </Text>

                        <Text
                            style={[
                                styles.modalLabel,
                                { color: colors.textSecondary },
                            ]}
                        >
                            {regole?.motivo === "nascosto"
                                ? "La scuola non chiede il motivo"
                                : motivi.length === 0
                                  ? "Motivi non disponibili: controlla la connessione e riapri la pagina"
                                  : "Scegli il motivo"}
                        </Text>
                        <ScrollView
                            style={[
                                (regole?.motivo === "nascosto" ||
                                    motivi.length === 0) && {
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
                            {[
                                ...(regole?.motivo === "facoltativo"
                                    ? [{ id: "", nome: "Non specificato" }]
                                    : []),
                                ...motivi,
                            ].map((m) => {
                                const active = motivo === m.id
                                return (
                                    <TouchableOpacity
                                        key={m.id}
                                        onPress={() => setMotivo(m.id)}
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
                                            {m.nome}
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
                                    Annulla
                                </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[
                                    styles.btn,
                                    { backgroundColor: colors.accent },
                                    motivo === null && { opacity: 0.4 },
                                ]}
                                onPress={submitGiustifica}
                                disabled={submitting || motivo === null}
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
                                        Giustifica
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
