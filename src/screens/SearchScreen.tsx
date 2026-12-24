// Global search across compiti, verifiche, voti, circolari, argomenti,
// note and annotazioni. Searches the cached data first (instant, works
// offline) and refreshes it in the background.
import { riempi, testi } from "../testi"
import React, { useEffect, useMemo, useState } from "react"
import {
    ActivityIndicator,
    FlatList,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native"
import { ApiService } from "../services/apiService"
import { getColors } from "../constants/colors"
import { AppIcon } from "../components/AppIcon"
import { FadeInView, PressableScale } from "../components/ui"
import { getSubjectColor } from "../utils/colorHasher"

interface Result {
    id: string
    kind: string
    icon: string
    tab: string
    subject: string
    title: string
    text: string
    date: string
    haystack: string
}

type Sources = Record<string, any[]>

const SOURCES: {
    key: string
    load: () => Promise<any[]>
}[] = [
    { key: "compiti", load: () => ApiService.getCompiti() },
    { key: "verifiche", load: () => ApiService.getVerifiche() },
    { key: "voti", load: () => ApiService.getVoti() },
    { key: "comunicazioni", load: () => ApiService.getComunicazioniMobile() },
    { key: "argomenti", load: () => ApiService.getArgomenti() },
    { key: "note", load: () => ApiService.getNote() },
    { key: "annotazioni", load: () => ApiService.getAnnotazioni() },
]

const stripAccents = new RegExp(
    "[" + String.fromCharCode(0x0300) + "-" + String.fromCharCode(0x036f) + "]",
    "g",
)
const norm = (v: string) =>
    v.toLowerCase().normalize("NFD").replace(stripAccents, "")

const plain = (v: any) =>
    String(v ?? "")
        .replace(/<[^>]*>/g, " ")
        .replace(/&nbsp;/g, " ")
        .replace(/\s+/g, " ")
        .trim()

function toResults(sources: Sources): Result[] {
    const out: Result[] = []
    const push = (
        key: string,
        list: any[] | undefined,
        map: (item: any) => Omit<Result, "id" | "haystack">,
    ) => {
        ;(list || []).forEach((item, i) => {
            const r = map(item)
            out.push({
                ...r,
                id: key + ":" + i,
                haystack: norm(
                    [r.kind, r.subject, r.title, r.text, r.date].join(" "),
                ),
            })
        })
    }
    push("compiti", sources.compiti, (c) => ({
        kind: "Compito",
        icon: "pencil",
        tab: "Compiti",
        subject: plain(c?.materia),
        title: "",
        text: plain(c?.compito || c?.descrizione),
        date: plain(c?.perGiorno),
    }))
    push("verifiche", sources.verifiche, (v) => ({
        kind: "Verifica",
        icon: "flask",
        tab: "Compiti",
        subject: plain(v?.materia),
        title: "",
        text: plain(v?.verifica || v?.descrizione),
        date: plain(v?.perGiorno),
    }))
    push("voti", sources.voti, (v) => ({
        kind: "Voto",
        icon: "star",
        tab: "Voti",
        subject: plain(v?.materia),
        title: plain((v?.tipo || testi.comuni.voto) + ": " + (v?.voto ?? "")),
        text: plain(v?.commento || v?.argomento || v?.descrizione),
        date: plain(v?.data),
    }))
    push("comunicazioni", sources.comunicazioni, (c) => ({
        kind: "Circolare",
        icon: "bullhorn",
        tab: "Comunicazioni",
        subject: plain(c?.autore || testi.comuni.circolare),
        title: plain(c?.titolo),
        text: plain(c?.testo),
        date: plain(c?.data),
    }))
    push("argomenti", sources.argomenti, (a) => ({
        kind: "Argomento",
        icon: "book",
        tab: "Argomenti",
        subject: plain(a?.materia),
        title: "",
        text: plain(a?.argomento),
        date: plain(a?.data),
    }))
    push("note", sources.note, (n) => ({
        kind: "Nota",
        icon: "exclamation-triangle",
        tab: "Note",
        subject: plain(n?.materia || testi.comuni.nota),
        title: plain(n?.autore),
        text: plain(n?.nota),
        date: plain(n?.data),
    }))
    push("annotazioni", sources.annotazioni, (n) => ({
        kind: "Annotazione",
        icon: "sticky-note",
        tab: "Annotazioni",
        subject: plain(n?.materia || testi.comuni.annotazione),
        title: plain(n?.autore || n?.docente),
        text: plain(
            n?.annotazione || n?.descrizione || n?.testo || n?.commento,
        ),
        date: plain(n?.data || n?.date),
    }))
    return out
}

/** ~140 characters of text around the first match. */
function snippet(text: string, terms: string[]): string {
    if (text.length <= 140) return text
    const n = norm(text)
    const at = Math.min(
        ...terms.map((t) => n.indexOf(t)).filter((i) => i >= 0),
        Number.MAX_SAFE_INTEGER,
    )
    if (at === Number.MAX_SAFE_INTEGER || at < 50) {
        return text.slice(0, 140) + "…"
    }
    const start = Math.max(0, at - 50)
    return "…" + text.slice(start, start + 140) + "…"
}

const MAX_RESULTS = 80

export const SearchScreen: React.FC<{
    theme?: "dark" | "light"
    onNavigate?: (tab: string) => void
}> = ({ theme = "dark", onNavigate }) => {
    const colors = getColors(theme)
    const [query, setQuery] = useState("")
    const [sources, setSources] = useState<Sources>(() => {
        // Note and annotazioni share the raw "note" cache entry, so they
        // only appear once loaded below.
        const seed: Sources = {}
        for (const s of SOURCES) {
            if (s.key === "note" || s.key === "annotazioni") continue
            const v = ApiService.peek(s.key)
            if (Array.isArray(v)) seed[s.key] = v
        }
        return seed
    })
    const [pending, setPending] = useState(SOURCES.length)

    useEffect(() => {
        let alive = true
        SOURCES.forEach((s) =>
            s
                .load()
                .then((list) => {
                    if (alive && Array.isArray(list)) {
                        setSources((prev) => ({ ...prev, [s.key]: list }))
                    }
                })
                .catch((e) => console.warn("search " + s.key + ":", e))
                .finally(() => alive && setPending((n) => n - 1)),
        )
        return () => {
            alive = false
        }
    }, [])

    const all = useMemo(() => toResults(sources), [sources])
    const terms = useMemo(
        () =>
            norm(query)
                .split(/\s+/)
                .filter((t) => t.length > 0),
        [query],
    )
    const results = useMemo(() => {
        if (terms.length === 0 || terms.join("").length < 2) return []
        return all.filter((r) => terms.every((t) => r.haystack.includes(t)))
    }, [all, terms])

    const searching = terms.join("").length >= 2

    return (
        <View
            style={[styles.container, { backgroundColor: colors.background }]}
        >
            <View
                style={[
                    styles.inputWrap,
                    {
                        backgroundColor: colors.card,
                        borderColor: colors.border,
                    },
                ]}
            >
                <AppIcon name="search" size={16} color={colors.textSecondary} />
                <TextInput
                    value={query}
                    onChangeText={setQuery}
                    autoFocus
                    placeholder={testi.search.cercaCompitiCircolariVoti}
                    placeholderTextColor={colors.textSecondary}
                    returnKeyType="search"
                    autoCorrect={false}
                    style={[styles.input, { color: colors.textPrimary }]}
                    accessibilityLabel={testi.search.cercaNelRegistro}
                />
                {pending > 0 ? (
                    <ActivityIndicator size="small" color={colors.accent} />
                ) : query ? (
                    <PressableScale
                        onPress={() => setQuery("")}
                        accessibilityLabel={testi.search.cancellaRicerca}
                        hitSlop={10}
                    >
                        <AppIcon
                            name="times-circle"
                            size={16}
                            color={colors.textSecondary}
                        />
                    </PressableScale>
                ) : null}
            </View>

            {searching && (
                <Text style={[styles.count, { color: colors.textSecondary }]}>
                    {results.length === 0
                        ? testi.search.nessunRisultato
                        : results.length === 1
                          ? testi.search.unRisultato
                          : riempi(testi.search.piuRisultati, {
                                numero: results.length,
                            })}
                    {results.length > MAX_RESULTS
                        ? riempi(testi.search.mostratiIPrimi, { MAX_RESULTS })
                        : ""}
                </Text>
            )}

            {!searching ? (
                <FadeInView style={styles.empty}>
                    <AppIcon name="search" size={34} color={colors.border} />
                    <Text
                        style={[
                            styles.emptyText,
                            { color: colors.textSecondary },
                        ]}
                    >
                        {testi.search.scriviAlmenoDueLettereFunziona}
                    </Text>
                </FadeInView>
            ) : (
                <FlatList
                    data={results.slice(0, MAX_RESULTS)}
                    keyExtractor={(r) => r.id}
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={styles.list}
                    renderItem={({ item }) => (
                        <PressableScale
                            pressedScale={0.98}
                            onPress={() => onNavigate?.(item.tab)}
                            accessibilityRole="button"
                            style={[
                                styles.row,
                                {
                                    backgroundColor: colors.card,
                                    borderColor: colors.border,
                                    borderLeftColor: item.subject
                                        ? getSubjectColor(item.subject)
                                        : colors.accent,
                                },
                            ]}
                        >
                            <View style={styles.rowHead}>
                                <AppIcon
                                    name={item.icon}
                                    size={12}
                                    color={colors.accent}
                                />
                                <Text
                                    style={[
                                        styles.kind,
                                        { color: colors.accent },
                                    ]}
                                >
                                    {item.kind.toUpperCase()}
                                </Text>
                                <Text
                                    style={[
                                        styles.subject,
                                        { color: colors.textSecondary },
                                    ]}
                                    numberOfLines={1}
                                >
                                    {item.subject}
                                </Text>
                                {item.date ? (
                                    <Text
                                        style={[
                                            styles.date,
                                            { color: colors.textSecondary },
                                        ]}
                                    >
                                        {item.date}
                                    </Text>
                                ) : null}
                            </View>
                            {item.title ? (
                                <Text
                                    style={[
                                        styles.title,
                                        { color: colors.textPrimary },
                                    ]}
                                    numberOfLines={2}
                                >
                                    {item.title}
                                </Text>
                            ) : null}
                            {item.text ? (
                                <Text
                                    style={[
                                        styles.text,
                                        { color: colors.textPrimary },
                                    ]}
                                    numberOfLines={3}
                                >
                                    {snippet(item.text, terms)}
                                </Text>
                            ) : null}
                        </PressableScale>
                    )}
                />
            )}
        </View>
    )
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    inputWrap: {
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        margin: 16,
        marginBottom: 8,
        paddingHorizontal: 14,
        borderRadius: 14,
        borderWidth: 1,
    },
    input: { flex: 1, fontSize: 16, paddingVertical: 12 },
    count: {
        fontSize: 12,
        fontWeight: "600",
        marginHorizontal: 20,
        marginBottom: 6,
    },
    empty: {
        alignItems: "center",
        paddingHorizontal: 40,
        paddingTop: 60,
        gap: 14,
    },
    emptyText: { fontSize: 14, textAlign: "center", lineHeight: 20 },
    list: { paddingHorizontal: 16, paddingBottom: 24 },
    row: {
        borderWidth: 1,
        borderLeftWidth: 4,
        borderRadius: 12,
        padding: 12,
        marginBottom: 10,
    },
    rowHead: { flexDirection: "row", alignItems: "center", gap: 6 },
    kind: { fontSize: 10, fontWeight: "800", letterSpacing: 0.5 },
    subject: { flex: 1, fontSize: 12, fontWeight: "600" },
    date: { fontSize: 11 },
    title: { fontSize: 14, fontWeight: "700", marginTop: 6 },
    text: { fontSize: 13, lineHeight: 18, marginTop: 4 },
})
