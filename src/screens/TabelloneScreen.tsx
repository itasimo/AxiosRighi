import React, { useEffect, useState, useCallback } from "react"
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    ActivityIndicator,
    TouchableOpacity,
} from "react-native"
import { RefreshControl } from "../components/RefreshControl"
import { SkeletonList } from "../components/ui"
import { TabelloneService, Sostituzione } from "../services/tabelloneService"
import { ApiService } from "../services/apiService"
import { StorageService } from "../services/storage"
import { getColors } from "../constants/colors"
import { AppIcon } from "../components/AppIcon"

interface TabelloneScreenProps {
    theme?: "dark" | "light"
}

const TIPOLOGIA_META: {
    [key: string]: { label: string; icon: string; color: string }
} = {
    uscita_anticipata: {
        label: "Uscita anticipata",
        icon: "sign-out",
        color: "#F59E0B",
    },
    entrata_posticipata: {
        label: "Entrata posticipata",
        icon: "clock-o",
        color: "#38BDF8",
    },
    orario_modificato: {
        label: "Orario modificato",
        icon: "random",
        color: "#8B5CF6",
    },
    docente_sostituto: {
        label: "Docente sostituto",
        icon: "user-md",
        color: "#10B981",
    },
}

const formatTimestamp = (iso: string): string => {
    try {
        return new Date(iso).toLocaleString("it-IT", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        })
    } catch {
        return iso
    }
}

/** Decimal hours (9.1666…) → "09:10". */
const formatHours = (value: any): string => {
    const h = Number(value)
    if (!isFinite(h)) return String(value ?? "")
    const total = Math.round(h * 60)
    return (
        String(Math.floor(total / 60)).padStart(2, "0") +
        ":" +
        String(total % 60).padStart(2, "0")
    )
}

/** Readable text for an avviso/agenda/colloquio/impegno entry. */
const describeEntry = (entry: any): string => {
    if (entry == null) return ""
    if (typeof entry !== "object") return String(entry)
    const plain = entry.titolo || entry.descrizione || entry.testo
    if (plain) return String(plain)

    // Colloquio: {docente, postazione, piano, inizio, fine|flne}
    const fine = entry.fine ?? entry.flne
    if (entry.docente || entry.inizio != null) {
        const parts: string[] = []
        if (entry.docente) parts.push(String(entry.docente))
        if (entry.inizio != null) {
            parts.push(
                formatHours(entry.inizio) +
                    (fine != null ? "–" + formatHours(fine) : ""),
            )
        }
        const where: string[] = []
        if (entry.postazione) where.push("Postazione " + entry.postazione)
        if (entry.piano != null && entry.piano !== "") {
            where.push(
                Number(entry.piano) === 0
                    ? "piano terra"
                    : "piano " + entry.piano,
            )
        }
        if (where.length) parts.push(where.join(", "))
        return parts.join(" · ")
    }

    // Unknown shape: list the scalar fields instead of raw JSON.
    return Object.entries(entry)
        .filter(([, v]) => v != null && v !== "" && typeof v !== "object")
        .map(([k, v]) => k.charAt(0).toUpperCase() + k.slice(1) + ": " + v)
        .join(" · ")
}

export const TabelloneScreen: React.FC<TabelloneScreenProps> = ({
    theme = "dark",
}) => {
    const isDark = theme === "dark"
    const colors = getColors(theme)
    // Classe dello studente, usata per evidenziare gli eventi che la
    // riguardano. Le fonti scrivono la classe in modi diversi ("5B LSA",
    // "5BLSA", "5^B"): si confrontano solo lettere e numeri.
    const [storedClasse, setStoredClasse] = useState<string | null>(null)
    useEffect(() => {
        StorageService.getStudentClass()
            .then(setStoredClasse)
            .catch(() => {})
    }, [])
    const compact = (value: any): string =>
        String(value ?? "")
            .toUpperCase()
            .replace(/[^0-9A-Z]/g, "")
    const myClassi = Array.from(
        new Set(
            [ApiService.getStudentInfo()?.classe, storedClasse]
                .map(compact)
                .filter((c) => /^[0-9][A-Z]/.test(c)),
        ),
    )
    const isMyClasse = (value: any): boolean => {
        const c = compact(value)
        return c !== "" && myClassi.includes(c)
    }
    // Cerca la classe dentro un testo/oggetto generico (avvisi, agenda,
    // colloqui non hanno un campo "classe"). Tollera spazi e "^" tra le
    // parti: "5B LSA" trova anche "5^B LSA" e "5BLSA".
    const classeRegexes = myClassi.map((c) => {
        const [, year, letter, rest] = c.match(/^([0-9])([A-Z])(.*)$/) || []
        const body =
            year + "\\s*\\^?\\s*" + letter + (rest ? "\\s*" + rest : "")
        return new RegExp("(^|[^0-9A-Z])" + body + "([^0-9A-Z]|$)")
    })
    const textMentionsMyClasse = (value: any): boolean => {
        if (classeRegexes.length === 0) return false
        const flatten = (v: any): string => {
            if (v == null) return ""
            if (typeof v === "string" || typeof v === "number") return String(v)
            if (Array.isArray(v)) return v.map(flatten).join(" ")
            if (typeof v === "object")
                return Object.values(v).map(flatten).join(" ")
            return ""
        }
        const hay = flatten(value).toUpperCase()
        return classeRegexes.some((re) => re.test(hay))
    }
    const [loading, setLoading] = useState(true)
    const [refreshing, setRefreshing] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [result, setResult] = useState<any | null>(null)

    const loadData = useCallback(async () => {
        try {
            setError(null)
            const data = await TabelloneService.fetchTabellone()
            setResult(data)
        } catch (e: any) {
            console.warn("Errore caricamento tabellone:", e)
            setError(e?.message || "Errore durante il recupero dei dati")
        }
    }, [])

    useEffect(() => {
        ;(async () => {
            setLoading(true)
            await loadData()
            setLoading(false)
        })()
    }, [loadData])

    const onRefresh = async () => {
        setRefreshing(true)
        await loadData()
        setRefreshing(false)
    }

    const renderSostituzione = (item: Sostituzione, idx: number) => {
        const meta =
            TIPOLOGIA_META[item.tipologia] || TIPOLOGIA_META.docente_sostituto
        const mine = isMyClasse(item.classe)
        const cardKey = item.classe + "-" + item.orario + "-" + idx
        return (
            <View
                key={cardKey}
                style={[
                    styles.card,
                    {
                        backgroundColor: mine ? colors.successBg : colors.card,
                        borderColor: mine ? colors.success : colors.border,
                        borderLeftColor: meta.color,
                        borderWidth: mine ? 2 : 1,
                    },
                ]}
            >
                <View style={styles.cardHeader}>
                    <Text style={[styles.classe, { color: meta.color }]}>
                        {item.classe || "CLASSE N/D"}
                    </Text>
                    <View style={styles.badgeRow}>
                        {mine ? (
                            <View
                                style={[
                                    styles.mineBadge,
                                    { backgroundColor: colors.success },
                                ]}
                            >
                                <Text style={styles.mineBadgeText}>
                                    LA TUA CLASSE
                                </Text>
                            </View>
                        ) : null}
                        {item.inCorso ? (
                            <View
                                style={[
                                    styles.liveBadge,
                                    { backgroundColor: colors.warningBg },
                                ]}
                            >
                                <Text
                                    style={[
                                        styles.liveText,
                                        { color: colors.warning },
                                    ]}
                                >
                                    IN CORSO
                                </Text>
                            </View>
                        ) : null}
                    </View>
                </View>

                <Text style={[styles.orario, { color: colors.textPrimary }]}>
                    <AppIcon
                        name={meta.icon}
                        size={14}
                        color={colors.textPrimary}
                    />{" "}
                    {item.orario || "Orario N/D"}
                </Text>

                <View style={styles.footer}>
                    <View
                        style={[styles.badge, { backgroundColor: meta.color }]}
                    >
                        <Text style={styles.badgeText}>{meta.label}</Text>
                    </View>
                </View>

                {item.docenteSostituto ? (
                    <Text
                        style={[
                            styles.sostituto,
                            { color: colors.textSecondary },
                        ]}
                    >
                        Sostituto: {item.docenteSostituto}
                    </Text>
                ) : null}

                {item.istruzioneOriginale ? (
                    <Text
                        style={[
                            styles.istruzione,
                            { color: colors.textSecondary },
                        ]}
                    >
                        {item.istruzioneOriginale}
                    </Text>
                ) : null}
            </View>
        )
    }

    const renderTextList = (
        title: string,
        icon: string,
        items: any[],
        accent: string,
    ) => {
        if (!items || items.length === 0) return null
        return (
            <View style={styles.section}>
                <Text
                    style={[styles.sectionTitle, { color: colors.textPrimary }]}
                >
                    <AppIcon name={icon} size={16} color={colors.textPrimary} />{" "}
                    {title}
                </Text>

                {[...items]
                    .sort(
                        (a, b) =>
                            Number(textMentionsMyClasse(b)) -
                            Number(textMentionsMyClasse(a)),
                    )
                    .map((entry, idx) => {
                        const text = describeEntry(entry)
                        const mine = textMentionsMyClasse(entry)
                        return (
                            <View
                                key={idx}
                                style={[
                                    styles.listItem,
                                    {
                                        backgroundColor: mine
                                            ? colors.successBg
                                            : colors.card,
                                        borderColor: mine
                                            ? colors.success
                                            : colors.border,
                                        borderLeftColor: accent,
                                        borderWidth: mine ? 2 : 1,
                                    },
                                ]}
                            >
                                {mine ? (
                                    <View
                                        style={[
                                            styles.mineBadge,
                                            { backgroundColor: colors.success },
                                        ]}
                                    >
                                        <Text style={styles.mineBadgeText}>
                                            LA TUA CLASSE
                                        </Text>
                                    </View>
                                ) : null}
                                <Text
                                    style={[
                                        styles.listText,
                                        { color: colors.textPrimary },
                                    ]}
                                >
                                    {text}
                                </Text>
                            </View>
                        )
                    })}
            </View>
        )
    }

    if (loading) {
        return (
            <View
                style={[
                    { flex: 1, paddingTop: 16 },
                    isDark ? styles.darkBg : styles.lightBg,
                ]}
            >
                <SkeletonList theme={theme} count={5} />
            </View>
        )
    }

    const dati = result?.dati || {}
    const metadati = result?.metadati || {}

    return (
        <ScrollView
            style={[styles.container, isDark ? styles.darkBg : styles.lightBg]}
            refreshControl={
                <RefreshControl
                    refreshing={refreshing}
                    onRefresh={onRefresh}
                    tintColor={isDark ? "#FFF" : "#000"}
                />
            }
        >
            <View style={styles.header}>
                <Text
                    style={[
                        styles.title,
                        isDark ? styles.textLight : styles.textDark,
                    ]}
                >
                    Tabellone
                </Text>
                <Text
                    style={[styles.subtitle, { color: colors.textSecondary }]}
                >
                    Sostituzioni, avvisi e agenda della scuola
                </Text>
            </View>

            {error ? (
                <View style={styles.errorBox}>
                    <Text style={[styles.errorText, { color: colors.danger }]}>
                        {error}
                    </Text>
                    <TouchableOpacity
                        style={[
                            styles.retryBtn,
                            { backgroundColor: colors.accent },
                        ]}
                        onPress={onRefresh}
                    >
                        <Text style={styles.retryText}>Riprova</Text>
                    </TouchableOpacity>
                </View>
            ) : null}

            {result ? (
                <View>
                    <View style={styles.statsRow}>
                        <View
                            style={[
                                styles.statBox,
                                {
                                    backgroundColor: colors.card,
                                    borderColor: colors.border,
                                },
                            ]}
                        >
                            <Text
                                style={[
                                    styles.statValue,
                                    { color: colors.tint },
                                ]}
                            >
                                {metadati.totaleSostituzioni ?? 0}
                            </Text>
                            <Text
                                style={[
                                    styles.statLabel,
                                    { color: colors.textSecondary },
                                ]}
                            >
                                Sostituzioni
                            </Text>
                        </View>
                        <View
                            style={[
                                styles.statBox,
                                {
                                    backgroundColor: colors.card,
                                    borderColor: colors.border,
                                },
                            ]}
                        >
                            <Text
                                style={[
                                    styles.statValue,
                                    { color: colors.tint },
                                ]}
                            >
                                {metadati.totaleAvvisi ?? 0}
                            </Text>
                            <Text
                                style={[
                                    styles.statLabel,
                                    { color: colors.textSecondary },
                                ]}
                            >
                                Avvisi
                            </Text>
                        </View>
                        <View
                            style={[
                                styles.statBox,
                                {
                                    backgroundColor: colors.card,
                                    borderColor: colors.border,
                                },
                            ]}
                        >
                            <Text
                                style={[
                                    styles.statValue,
                                    { color: colors.tint },
                                ]}
                            >
                                {metadati.totaleEventiAgenda ?? 0}
                            </Text>
                            <Text
                                style={[
                                    styles.statLabel,
                                    { color: colors.textSecondary },
                                ]}
                            >
                                Agenda
                            </Text>
                        </View>
                    </View>

                    {(dati.sostituzioni || []).length > 0 ? (
                        <View style={styles.section}>
                            <Text
                                style={[
                                    styles.sectionTitle,
                                    { color: colors.textPrimary },
                                ]}
                            >
                                Sostituzioni
                            </Text>
                            {[...(dati.sostituzioni || [])]
                                // Prima le sostituzioni della propria classe.
                                .sort(
                                    (a, b) =>
                                        Number(isMyClasse(b.classe)) -
                                        Number(isMyClasse(a.classe)),
                                )
                                .map(renderSostituzione)}
                        </View>
                    ) : null}

                    {renderTextList(
                        "Avvisi",
                        "bullhorn",
                        dati.avvisi || [],
                        colors.info,
                    )}
                    {renderTextList(
                        "Agenda",
                        "calendar",
                        dati.agenda || [],
                        colors.success,
                    )}
                    {renderTextList(
                        "Colloqui",
                        "comments",
                        dati.colloqui || [],
                        "#8B5CF6",
                    )}
                    {renderTextList(
                        "Impegni pomeridiani",
                        "sun-o",
                        dati.impegniPomeridiani || [],
                        "#F59E0B",
                    )}

                    {(dati.sostituzioni || []).length === 0 &&
                    (dati.avvisi || []).length === 0 &&
                    (dati.agenda || []).length === 0 &&
                    (dati.colloqui || []).length === 0 &&
                    (dati.impegniPomeridiani || []).length === 0 ? (
                        <Text
                            style={[
                                styles.empty,
                                { color: colors.textSecondary },
                            ]}
                        >
                            Nessuna informazione disponibile.
                        </Text>
                    ) : null}

                    <Text
                        style={[
                            styles.timestamp,
                            { color: colors.textSecondary },
                        ]}
                    >
                        Aggiornato: {formatTimestamp(result.timestamp)}
                    </Text>
                </View>
            ) : null}
        </ScrollView>
    )
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    darkBg: { backgroundColor: "#000000" },
    lightBg: { backgroundColor: "#FFFFFF" },
    center: { flex: 1, justifyContent: "center", alignItems: "center" },
    loadingText: { marginTop: 12, fontSize: 14 },
    header: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 8 },
    title: { fontSize: 22, fontWeight: "bold" },
    subtitle: { fontSize: 13, marginTop: 4 },
    statsRow: {
        flexDirection: "row",
        paddingHorizontal: 16,
        marginTop: 12,
        gap: 8,
    },
    statBox: {
        flex: 1,
        borderRadius: 12,
        borderWidth: 1,
        paddingVertical: 12,
        alignItems: "center",
    },
    statValue: { fontSize: 22, fontWeight: "900" },
    statLabel: { fontSize: 11, marginTop: 2 },
    section: { marginTop: 18, paddingHorizontal: 16 },
    sectionTitle: { fontSize: 16, fontWeight: "bold", marginBottom: 8 },
    card: {
        borderRadius: 12,
        borderWidth: 1,
        borderLeftWidth: 6,
        padding: 14,
        marginVertical: 5,
    },
    cardHeader: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
    },
    classe: { fontSize: 14, fontWeight: "900" },
    liveBadge: {
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 4,
    },
    liveText: { fontSize: 10, fontWeight: "900" },
    badgeRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    mineBadge: {
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 4,
        marginRight: 6,
    },
    mineBadgeText: { fontSize: 10, fontWeight: "900", color: "#FFFFFF" },
    orario: { fontSize: 15, fontWeight: "600", marginTop: 6 },
    footer: { flexDirection: "row", marginTop: 8 },
    badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4 },
    badgeText: { fontSize: 10, fontWeight: "700", color: "#FFFFFF" },
    sostituto: { fontSize: 12, marginTop: 6 },
    istruzione: { fontSize: 11, marginTop: 4, fontStyle: "italic" },
    listItem: {
        borderRadius: 10,
        borderWidth: 1,
        borderLeftWidth: 5,
        padding: 12,
        marginVertical: 4,
    },
    listText: { fontSize: 14, lineHeight: 20 },
    empty: { textAlign: "center", marginTop: 24, fontSize: 14 },
    timestamp: { textAlign: "center", fontSize: 11, marginVertical: 20 },
    errorBox: { padding: 20, alignItems: "center" },
    errorText: { fontSize: 14, textAlign: "center", marginBottom: 12 },
    retryBtn: {
        paddingHorizontal: 20,
        paddingVertical: 10,
        borderRadius: 8,
    },
    retryText: { color: "#FFFFFF", fontWeight: "700" },
    textLight: { color: "#FFFFFF" },
    textDark: { color: "#111827" },
})
