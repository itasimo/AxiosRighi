import React, { useEffect, useState } from "react"
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    Modal,
    Linking,
    ActivityIndicator,
    Platform,
} from "react-native"
import { RefreshControl } from "../components/RefreshControl"
import * as IntentLauncher from "expo-intent-launcher"
import { ApiService } from "../services/apiService"
import { StorageService } from "../services/storage"
import { UniversalCard } from "../components/UniversalCard"
import { LinkifiedText } from "../components/LinkifiedText"

const MIME_TYPES: Record<string, string> = {
    pdf: "application/pdf",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    bmp: "image/bmp",
    svg: "image/svg+xml",
    txt: "text/plain",
    csv: "text/csv",
    html: "text/html",
    htm: "text/html",
    xml: "text/xml",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xls: "application/vnd.ms-excel",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ppt: "application/vnd.ms-powerpoint",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    zip: "application/zip",
    mp3: "audio/mpeg",
    mp4: "video/mp4",
    m4a: "audio/mp4",
}

// Limite di caratteri per la preview della descrizione nelle card.
const PREVIEW_MAX_CHARS = 140

// Accorcia il testo della card (la descrizione completa resta nel dettaglio).
const previewText = (value: unknown, max = PREVIEW_MAX_CHARS): string => {
    const text = String(value ?? "")
        .replace(/\s+/g, " ")
        .trim()
    if (!text) return ""
    if (text.length <= max) return text
    // Taglia sull ultimo spazio per non spezzare una parola a meta.
    const cut = text.slice(0, max)
    const lastSpace = cut.lastIndexOf(" ")
    const base = lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut
    return base.replace(/[\s,;:.\-]+$/, "") + "..."
}
export const ComunicazioniScreen: React.FC<{ theme?: "dark" | "light" }> = ({
    theme = "dark",
}) => {
    const [comunicazioni, setComunicazioni] = useState<any[]>([])
    const [loadingMore, setLoadingMore] = useState(false)
    const [archiveLoaded, setArchiveLoaded] = useState(false)
    const [refreshing, setRefreshing] = useState(false)
    const [selectedItem, setSelectedItem] = useState<any | null>(null)
    const [readKeys, setReadKeys] = useState<Set<string>>(new Set())
    const [unreadKeys, setUnreadKeys] = useState<Set<string>>(new Set())

    const isDark = theme === "dark"

    const safeDecode = (value: string) => {
        try {
            return decodeURIComponent(value)
        } catch {
            return value
        }
    }

    const guessMimeType = (att: any, url: string): string | null => {
        const decodedUrl = safeDecode(url || "")
        const queryFile = /(?:^|[?&])filename=([^&]+)/i.exec(url || "")
        const candidates = [
            String(att?.nome || ""),
            decodedUrl.split("?")[0],
            queryFile ? safeDecode(queryFile[1]) : "",
        ]
        for (const candidate of candidates) {
            const ext = candidate.split(".").pop()?.toLowerCase() || ""
            if (MIME_TYPES[ext]) return MIME_TYPES[ext]
        }
        return null
    }

    const openAttachment = async (att: any) => {
        const url = att?.downloadLink || att?.link
        if (!url) {
            console.warn("No download link for attachment:", att?.nome)
            return
        }

        const mimeType = guessMimeType(att, url)

        if (Platform.OS === "android" && mimeType) {
            try {
                await IntentLauncher.startActivityAsync(
                    "android.intent.action.VIEW",
                    {
                        data: url,
                        type: mimeType,
                    },
                )
                return
            } catch (e) {
                console.warn(
                    "No app available for",
                    mimeType,
                    "- falling back:",
                    e,
                )
            }
        }

        try {
            await Linking.openURL(url)
        } catch (e) {
            console.warn("Unable to open attachment:", e)
        }
    }

    const numericKey = (item: any) => {
        const value =
            item?.intId != null && item.intId !== "" ? item.intId : item?.id
        return value == null || value === "" ? null : `n:${value}`
    }

    const titleKey = (item: any) => {
        const raw = String(item?.titolo ?? "")
        if (!raw.trim()) return null
        const normalized = raw
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, " ")
            .replace(/\b(circ|circolare)\b/g, " ")
            .replace(/\bn\s+(\d)/g, "n$1")
            .replace(/\s+/g, " ")
            .trim()
        return normalized ? `t:${normalized}` : null
    }

    const mergeWithoutDuplicates = (prev: any[], incoming: any[]) => {
        const seenIds = new Set(prev.map(numericKey).filter((k) => !!k))
        const seenTitles = new Set(prev.map(titleKey).filter((k) => !!k))
        const merged = [...prev]
        for (const item of incoming) {
            const id = numericKey(item)
            const title = titleKey(item)
            if ((id && seenIds.has(id)) || (title && seenTitles.has(title)))
                continue
            if (id) seenIds.add(id)
            if (title) seenTitles.add(title)
            merged.push(item)
        }
        return merged
    }

    const readKey = (item: any): string => {
        const value = item?.intId ?? item?.id
        return value == null || value === "" ? "" : String(value)
    }

    const isRead = (item: any): boolean => {
        const key = readKey(item)
        if (key && readKeys.has(key)) return true
        if (key && unreadKeys.has(key)) return false
        return item?.letta === true
    }

    const parseDay = (value: any): number | null => {
        const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(
            String(value ?? "").trim(),
        )
        if (!match) return null
        return Date.UTC(
            Number(match[3]),
            Number(match[2]) - 1,
            Number(match[1]),
        )
    }

    // Non lette: dalla più recente alla più vecchia, poi lette: dalla più recente alla più vecchia
    const sortByReadState = (items: any[]) =>
        [...items].sort((a, b) => {
            const readA = isRead(a)
            const readB = isRead(b)
            if (readA !== readB) return readA ? 1 : -1
            const dayA = parseDay(a?.data)
            const dayB = parseDay(b?.data)
            if (dayA === null && dayB === null) return 0
            if (dayA === null) return 1
            if (dayB === null) return -1
            return dayB - dayA
        })

    const loadInitial = async () => {
        try {
            const mobileData = await ApiService.getComunicazioniMobile()
            setComunicazioni(Array.isArray(mobileData) ? mobileData : [])
            setArchiveLoaded(false)
        } catch (e) {
            console.warn("Error loading comunicazioni:", e)
        }
    }

    useEffect(() => {
        ;(async () => {
            try {
                const [read, unread] = await Promise.all([
                    StorageService.getComunicazioniLette(),
                    StorageService.getComunicazioniNonLette(),
                ])
                setReadKeys(new Set(read))
                setUnreadKeys(new Set(unread))
            } catch (e) {
                console.warn("Error loading read state:", e)
            }
        })()
        loadInitial()
    }, [])

    const markAsRead = async (item: any) => {
        const key = readKey(item)
        setComunicazioni((prev) =>
            prev.map((entry) =>
                readKey(entry) === key ? { ...entry, letta: true } : entry,
            ),
        )
        if (!key) return
        setReadKeys((prev) => new Set(prev).add(key))
        try {
            await StorageService.addComunicazioneLetta(key)
        } catch (e) {
            console.warn("Unable to persist read state:", e)
        }
        try {
            await ApiService.markComunicazioneLetta(item)
        } catch (e) {
            console.warn("Unable to confirm read on server:", e)
        }
    }

    const openItem = (item: any) => {
        setSelectedItem(item)
        if (!isRead(item)) markAsRead(item)
    }

    const unreadCount = comunicazioni.filter((item) => !isRead(item)).length

    const onRefresh = async () => {
        setRefreshing(true)
        await loadInitial()
        setRefreshing(false)
    }

    const loadMoreArchive = async () => {
        if (loadingMore || archiveLoaded) return
        setLoadingMore(true)
        try {
            // L'archivio richiede il dettaglio di ogni circolare e lato server ciò le
            // segna come lette: memorizziamo prima quali sono ancora da leggere
            const snapshot = comunicazioni
                .filter((item) => !isRead(item))
                .map(readKey)
                .filter((key) => !!key)

            const archiveData = await ApiService.getComunicazioniWebArchive()
            if (Array.isArray(archiveData) && archiveData.length > 0) {
                setComunicazioni((prev) =>
                    mergeWithoutDuplicates(prev, archiveData),
                )
                for (const item of archiveData) {
                    if (item?.letta !== true) {
                        const key = readKey(item)
                        if (key) snapshot.push(key)
                    }
                }
            }

            if (snapshot.length > 0) {
                const unique = [...new Set(snapshot)]
                setUnreadKeys((prev) => new Set([...prev, ...unique]))
                await StorageService.addComunicazioniNonLette(unique)
            }
            setArchiveLoaded(true)
        } catch (e) {
            console.warn("Error loading archive:", e)
        } finally {
            setLoadingMore(false)
        }
    }

    return (
        <View
            style={[styles.container, isDark ? styles.darkBg : styles.lightBg]}
        >
            <ScrollView
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={onRefresh}
                        tintColor={isDark ? "#FFF" : "#000"}
                    />
                }
                contentContainerStyle={styles.scrollContent}
            >
                <View style={styles.header}>
                    <Text
                        style={[
                            styles.title,
                            isDark ? styles.textLight : styles.textDark,
                        ]}
                    >
                        Comunicazioni
                    </Text>
                    <Text style={styles.headerSubtitle}>
                        {unreadCount > 0
                            ? `${unreadCount} da leggere`
                            : "Tutte lette"}
                    </Text>
                </View>

                {sortByReadState(comunicazioni).map((item, idx) => (
                    <UniversalCard
                        key={`${item.intId ?? item.id ?? ""}-${idx}`}
                        subject={item.autore || "Circolare"}
                        date={item.data}
                        title={item.titolo}
                        content={
                            previewText(item.testo) ||
                            "Tocca per aprire il dettaglio."
                        }
                        type={item.tipo || "Circolare"}
                        badgeText={item.tipo || "Circolare"}
                        unread={!isRead(item)}
                        theme={theme}
                        onPress={() => openItem(item)}
                    />
                ))}

                {!archiveLoaded && (
                    <TouchableOpacity
                        style={[
                            styles.loadMoreButton,
                            isDark ? styles.darkCard : styles.lightCard,
                        ]}
                        onPress={loadMoreArchive}
                        disabled={loadingMore}
                    >
                        {loadingMore ? (
                            <ActivityIndicator color="#38BDF8" />
                        ) : (
                            <Text style={styles.loadMoreText}>
                                Carica Altre Circolari
                            </Text>
                        )}
                    </TouchableOpacity>
                )}
            </ScrollView>

            {/* Detail Modal */}
            <Modal
                visible={!!selectedItem}
                animationType="slide"
                transparent={true}
                onRequestClose={() => setSelectedItem(null)}
            >
                <View style={styles.modalOverlay}>
                    <View
                        style={[
                            styles.modalContent,
                            isDark ? styles.darkCard : styles.lightCard,
                        ]}
                    >
                        <Text style={styles.modalSubject}>
                            {selectedItem?.autore}
                        </Text>
                        <Text
                            style={[
                                styles.modalTitle,
                                isDark ? styles.textLight : styles.textDark,
                            ]}
                        >
                            {selectedItem?.titolo}
                        </Text>
                        <Text style={styles.modalDate}>
                            {selectedItem?.data}
                        </Text>

                        <ScrollView style={styles.modalBodyScroll}>
                            <LinkifiedText
                                text={selectedItem?.testo}
                                style={[
                                    styles.modalBodyText,
                                    isDark ? styles.textLight : styles.textDark,
                                ]}
                                linkColor={isDark ? "#38BDF8" : "#0284C7"}
                            />
                        </ScrollView>

                        {/* Inline Attachment Viewer Trigger */}
                        {selectedItem?.allegati &&
                            selectedItem.allegati.length > 0 &&
                            selectedItem.allegati.map(
                                (att: any, aIdx: number) => (
                                    <TouchableOpacity
                                        key={aIdx}
                                        style={styles.attachmentButton}
                                        onPress={() => openAttachment(att)}
                                    >
                                        <Text style={styles.attachmentText}>
                                            Visualizza
                                        </Text>
                                    </TouchableOpacity>
                                ),
                            )}

                        <TouchableOpacity
                            style={styles.closeButton}
                            onPress={() => setSelectedItem(null)}
                        >
                            <Text style={styles.closeButtonText}>Chiudi</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
        </View>
    )
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    darkBg: { backgroundColor: "#000000" },
    lightBg: { backgroundColor: "#FFFFFF" },
    scrollContent: { paddingBottom: 40 },
    header: { padding: 20 },
    title: { fontSize: 22, fontWeight: "bold" },
    headerSubtitle: { fontSize: 13, color: "#888888", marginTop: 4 },
    loadMoreButton: {
        margin: 16,
        padding: 14,
        borderRadius: 10,
        alignItems: "center",
        borderWidth: 1,
    },
    darkCard: { backgroundColor: "#121212", borderColor: "#262626" },
    lightCard: { backgroundColor: "#F9FAFB", borderColor: "#E5E7EB" },
    loadMoreText: { color: "#38BDF8", fontWeight: "bold" },
    modalOverlay: {
        flex: 1,
        backgroundColor: "rgba(0,0,0,0.85)",
        justifyContent: "center",
        padding: 20,
    },
    modalContent: {
        borderRadius: 16,
        padding: 20,
        maxHeight: "80%",
        borderWidth: 1,
    },
    modalSubject: {
        fontSize: 11,
        fontWeight: "900",
        color: "#38BDF8",
        marginBottom: 4,
    },
    modalTitle: { fontSize: 18, fontWeight: "bold", marginBottom: 6 },
    modalDate: { fontSize: 11, color: "#888888", marginBottom: 16 },
    modalBodyScroll: { marginBottom: 20, flexGrow: 0, flexShrink: 1 },
    modalBodyText: { fontSize: 14, lineHeight: 22 },
    attachmentButton: {
        backgroundColor: "#0284C7",
        padding: 12,
        borderRadius: 8,
        marginBottom: 12,
        alignItems: "center",
        width: "100%",
    },
    attachmentText: { color: "#FFF", fontWeight: "bold", fontSize: 12 },
    closeButton: {
        backgroundColor: "#333333",
        paddingVertical: 12,
        borderRadius: 8,
        alignItems: "center",
    },
    closeButtonText: { color: "#FFFFFF", fontWeight: "bold" },
    textLight: { color: "#FFFFFF" },
    textDark: { color: "#111827" },
})
