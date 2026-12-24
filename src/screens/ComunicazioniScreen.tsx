import { riempi, testi } from "../testi"
import React, { useEffect, useState, useMemo } from "react"
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    Modal,
    ActivityIndicator,
    TextInput,
} from "react-native"
import { RefreshControl } from "../components/RefreshControl"
import { showDialog } from "../components/Dialog"
import { ApiService } from "../services/apiService"
import { StorageService } from "../services/storage"
import { useHoldApp } from "../services/appBusy"
import { friendlyError } from "../utils/errors"
import { ListState, type LoadStatus } from "../components/ListState"
import { Gradual } from "../components/Gradual"
import { UniversalCard } from "../components/UniversalCard"
import { ModalOverlay } from "../components/ModalOverlay"
import { LinkifiedText } from "../components/LinkifiedText"
import { documentError, openDocument } from "../services/documents"
import { SchoolYear } from "../services/schoolYear"
import { toast } from "../components/ui"

/** La scuola aspetta ancora una risposta (solo dati mobile). */
const daRispondere = (item: any): boolean =>
    !!item?.risposta?.tipoRisposta && !item.risposta.isRisposta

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
    const [status, setStatus] = useState<LoadStatus>("loading")
    const [loadingMore, setLoadingMore] = useState(false)
    const [archiveLoaded, setArchiveLoaded] = useState(false)
    const [refreshing, setRefreshing] = useState(false)
    const [selectedItem, setSelectedItem] = useState<any | null>(null)
    const [openingIdx, setOpeningIdx] = useState<number | null>(null)
    const [attachmentError, setAttachmentError] = useState<string | null>(null)
    const [readKeys, setReadKeys] = useState<Set<string>>(new Set())
    const [unreadKeys, setUnreadKeys] = useState<Set<string>>(new Set())
    const [unreadFirst, setUnreadFirst] = useState(false)

    // Risposta alla circolare aperta.
    // Indice in risposta.opzioniRisposta.
    const [scelta, setScelta] = useState<number | null>(null)
    const [testoRisposta, setTestoRisposta] = useState("")
    const [pin, setPin] = useState("")
    const [sending, setSending] = useState(false)

    useHoldApp(!!selectedItem)
    const isDark = theme === "dark"

    // "Scelta", "Testo" o "Scelta e testo"
    const tipoRisposta: string = selectedItem?.risposta?.tipoRisposta ?? ""
    const conScelta = tipoRisposta.startsWith("Scelta")
    const conTesto = /testo/i.test(tipoRisposta)
    // Senza le voci vuote; l'indice resta quello originale, che serve all'invio.
    const opzioniRisposta = (
        (selectedItem?.risposta?.opzioniRisposta ?? []) as string[]
    )
        .map((testo, indice) => ({ testo, indice }))
        .filter(({ testo }) => !!testo?.trim())
    const puoRispondere =
        !!tipoRisposta &&
        !SchoolYear.isPast() &&
        (daRispondere(selectedItem) || selectedItem?.modificabile === true)
    const rispostaCompleta =
        (!conScelta || scelta !== null) &&
        (!conTesto || !!testoRisposta.trim()) &&
        (selectedItem?.pin != "1" || !!pin.trim())

    const inviaRisposta = async () => {
        const item = selectedItem
        setSending(true)
        try {
            await ApiService.rispondiComunicazione(item, {
                scelta: conScelta ? (scelta ?? undefined) : undefined,
                testo: conTesto ? testoRisposta : undefined,
            })
            toast.success(testi.comunicazioni.rispostaInviataAllaScuola)
        } catch (e) {
            showDialog(
                testi.comunicazioni.rispostaNonConfermata,
                friendlyError(e),
            )
        } finally {
            setSending(false)
            setSelectedItem(null)
            // Subito quello che si sa, poi l'elenco dal registro.
            const known = new Map(
                ApiService.peekComunicazioni().map((c) => [readKey(c), c]),
            )
            setComunicazioni((prev) =>
                prev.map((c) => known.get(readKey(c)) ?? c),
            )
            loadInitial()
        }
    }

    const confermaRisposta = () => {
        if (selectedItem?.pin == "1" && !ApiService.pinCorretto(pin)) {
            showDialog(
                testi.comunicazioni.pinErrato,
                testi.comunicazioni.inserisciIlPinDelRegistro,
            )
            return
        }
        showDialog(
            testi.comunicazioni.inviareLaRisposta,
            [
                [
                    conScelta && scelta !== null
                        ? selectedItem.risposta.opzioniRisposta[scelta]
                        : null,
                    conTesto ? testoRisposta.trim() : null,
                ]
                    .filter(Boolean)
                    .join("\n"),
                selectedItem?.modificabile
                    ? testi.comunicazioni.potraiModificarla
                    : testi.comunicazioni.dopoLInvioNonPotrai,
            ].join("\n\n"),
            [
                { text: testi.comuni.annulla, style: "cancel" },
                { text: testi.comuni.invia, onPress: inviaRisposta },
            ],
        )
    }

    const openAttachment = async (att: any, index: number) => {
        if (openingIdx !== null) return
        const url = att?.downloadLink || att?.link
        if (!url) {
            setAttachmentError(testi.comunicazioni.ilFileNonEPiu)
            return
        }
        setAttachmentError(null)
        setOpeningIdx(index)
        try {
            await openDocument(url, String(att?.nome ?? ""))
        } catch (e) {
            console.warn("allegato:", e)
            setAttachmentError(documentError(e))
        } finally {
            setOpeningIdx(null)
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

    // Dalla piu' recente; con l'impostazione accesa, prima quelle a cui la
    // scuola aspetta una risposta e poi le altre non lette.
    const sorted = (items: any[]) =>
        [...items].sort((a, b) => {
            if (unreadFirst) {
                const replyA = daRispondere(a)
                const replyB = daRispondere(b)
                if (replyA !== replyB) return replyA ? -1 : 1
                const readA = isRead(a)
                const readB = isRead(b)
                if (readA !== readB) return readA ? 1 : -1
            }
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
            setStatus("ok")
        } catch (e) {
            console.warn("Error loading comunicazioni:", e)
            setStatus((now) => (now === "ok" ? now : "error"))
        }
    }

    useEffect(() => {
        ;(async () => {
            try {
                const [read, unread, settings] = await Promise.all([
                    StorageService.getComunicazioniLette(),
                    StorageService.getComunicazioniNonLette(),
                    StorageService.getUserSettings(),
                ])
                setUnreadFirst(settings.unreadFirst)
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
        setAttachmentError(null)
        const opzioni: string[] = item?.risposta?.opzioniRisposta ?? []
        const gia = opzioni.indexOf(item?.risposta?.scelta)
        // Axios puo' segnare la voce vuota: vale come nessuna scelta.
        setScelta(opzioni[gia]?.trim() ? gia : null)
        setTestoRisposta(item?.risposta?.rispostaTesto ?? "")
        setPin("")
        setSelectedItem(item)
        if (!isRead(item)) markAsRead(item)
    }

    const unreadCount = comunicazioni.filter((item) => !isRead(item)).length
    const replyCount = comunicazioni.filter(daRispondere).length

    const onRefresh = async () => {
        setRefreshing(true)
        await loadInitial()
        setRefreshing(false)
    }

    const confirmArchive = () =>
        showDialog(
            testi.comunicazioni.mostrareTutteLeCircolari,
            testi.comunicazioni.ilRegistroSegneraComeLette,
            [
                { text: testi.comuni.annulla, style: "cancel" },
                { text: testi.comunicazioni.mostra, onPress: loadMoreArchive },
            ],
        )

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
            showDialog(
                testi.comunicazioni.circolariNonCaricate,
                friendlyError(e),
            )
        } finally {
            setLoadingMore(false)
        }
    }

    // Aprire una circolare o scrivere la risposta non ridisegna l'elenco.
    const cards = useMemo(
        () =>
            sorted(comunicazioni).map((item, idx) => (
                <UniversalCard
                    key={`${item.intId ?? item.id ?? ""}-${idx}`}
                    subject={item.autore || testi.comuni.circolare}
                    date={item.data}
                    title={item.titolo}
                    content={
                        previewText(item.testo) ||
                        testi.comuni.toccaPerAprireIlDettaglio
                    }
                    type={item.tipo || testi.comuni.circolare}
                    badgeText={item.tipo || testi.comuni.circolare}
                    badgeRightText={
                        daRispondere(item)
                            ? testi.comunicazioni.rispostaRichiesta
                            : item.obbligatoria
                              ? testi.comunicazioni.obbligatoria
                              : undefined
                    }
                    badgeRightColor={daRispondere(item) ? "#EF4444" : "#D97706"}
                    unread={!isRead(item) || daRispondere(item)}
                    theme={theme}
                    onPress={() => openItem(item)}
                />
            )),
        // openItem e isRead dipendono solo da questi.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [comunicazioni, readKeys, unreadKeys, unreadFirst, theme],
    )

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
                        {testi.comuni.comunicazioni}
                    </Text>
                    <Text style={styles.headerSubtitle}>
                        {unreadCount > 0
                            ? riempi(testi.comunicazioni.daLeggere, {
                                  unreadCount,
                              })
                            : status === "ok"
                              ? comunicazioni.length > 0
                                  ? testi.comunicazioni.tutteLette
                                  : testi.comunicazioni.nessunaCircolareRecente
                              : " "}
                        {replyCount > 0 &&
                            riempi(testi.comunicazioni.daRispondere, {
                                replyCount,
                            })}
                    </Text>
                </View>

                {comunicazioni.length === 0 && status !== "ok" && (
                    <ListState
                        status={status}
                        empty=""
                        onRetry={loadInitial}
                        theme={theme}
                    />
                )}
                <Gradual>{cards}</Gradual>

                {!archiveLoaded && status === "ok" && (
                    <TouchableOpacity
                        style={[
                            styles.loadMoreButton,
                            isDark ? styles.darkCard : styles.lightCard,
                        ]}
                        onPress={confirmArchive}
                        disabled={loadingMore}
                    >
                        {loadingMore ? (
                            <ActivityIndicator color="#38BDF8" />
                        ) : (
                            <Text style={styles.loadMoreText}>
                                {
                                    testi.comunicazioni
                                        .mostraLeCircolariPiuVecchie
                                }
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
                <ModalOverlay>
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

                        <ScrollView
                            style={styles.modalBodyScroll}
                            keyboardShouldPersistTaps="handled"
                        >
                            <LinkifiedText
                                text={selectedItem?.testo}
                                style={[
                                    styles.modalBodyText,
                                    isDark ? styles.textLight : styles.textDark,
                                ]}
                                linkColor={isDark ? "#38BDF8" : "#0284C7"}
                            />
                            {(selectedItem?.allegati ?? []).map(
                                (att: any, aIdx: number) => (
                                    <TouchableOpacity
                                        key={aIdx}
                                        style={[
                                            styles.attachmentButton,
                                            { marginTop: 12 },
                                        ]}
                                        accessibilityRole="button"
                                        onPress={() =>
                                            openAttachment(att, aIdx)
                                        }
                                    >
                                        <Text
                                            style={styles.attachmentText}
                                            numberOfLines={2}
                                        >
                                            {openingIdx === aIdx
                                                ? testi.comunicazioni
                                                      .aproLAllegato
                                                : riempi(
                                                      testi.comunicazioni.apri,
                                                      {
                                                          valore:
                                                              String(
                                                                  att?.nome ??
                                                                      "",
                                                              ).trim() ||
                                                              "l'allegato",
                                                      },
                                                  )}
                                        </Text>
                                    </TouchableOpacity>
                                ),
                            )}
                            {attachmentError && (
                                <Text style={styles.attachmentError}>
                                    {attachmentError}
                                </Text>
                            )}
                        </ScrollView>

                        {/* Fuori dal testo: con le circolari lunghe non si vedeva */}
                        {!!tipoRisposta && (
                            <ScrollView
                                style={styles.replyBox}
                                keyboardShouldPersistTaps="handled"
                            >
                                <Text
                                    style={[
                                        styles.replyTitle,
                                        isDark
                                            ? styles.textLight
                                            : styles.textDark,
                                    ]}
                                >
                                    {daRispondere(selectedItem)
                                        ? testi.comunicazioni
                                              .laScuolaChiedeUnaRisposta
                                        : testi.comunicazioni.haiGiaRisposto}
                                </Text>
                                {conScelta && (
                                    <View
                                        style={[
                                            styles.replyList,
                                            isDark
                                                ? styles.replyListDark
                                                : styles.replyListLight,
                                        ]}
                                        accessibilityRole="radiogroup"
                                    >
                                        {opzioniRisposta.map(
                                            ({ testo, indice }, riga) => {
                                                const attiva = scelta === indice
                                                return (
                                                    <TouchableOpacity
                                                        key={indice}
                                                        disabled={
                                                            !puoRispondere
                                                        }
                                                        onPress={() =>
                                                            setScelta(indice)
                                                        }
                                                        activeOpacity={0.7}
                                                        accessibilityRole="radio"
                                                        accessibilityState={{
                                                            checked: attiva,
                                                            disabled:
                                                                !puoRispondere,
                                                        }}
                                                        style={[
                                                            styles.replyRow,
                                                            riga > 0 &&
                                                                styles.replyRowBorder,
                                                            attiva &&
                                                                styles.replyRowOn,
                                                            !puoRispondere &&
                                                                !attiva && {
                                                                    opacity: 0.4,
                                                                },
                                                        ]}
                                                    >
                                                        <View
                                                            style={[
                                                                styles.radio,
                                                                attiva &&
                                                                    styles.radioOn,
                                                            ]}
                                                        >
                                                            {attiva && (
                                                                <View
                                                                    style={
                                                                        styles.radioDot
                                                                    }
                                                                />
                                                            )}
                                                        </View>
                                                        <Text
                                                            style={[
                                                                styles.replyText,
                                                                isDark
                                                                    ? styles.textLight
                                                                    : styles.textDark,
                                                                attiva && {
                                                                    fontWeight:
                                                                        "bold",
                                                                },
                                                            ]}
                                                        >
                                                            {testo}
                                                        </Text>
                                                    </TouchableOpacity>
                                                )
                                            },
                                        )}
                                    </View>
                                )}
                                {conTesto && (
                                    <TextInput
                                        style={[
                                            styles.replyInput,
                                            isDark
                                                ? styles.textLight
                                                : styles.textDark,
                                        ]}
                                        value={testoRisposta}
                                        onChangeText={setTestoRisposta}
                                        editable={puoRispondere}
                                        placeholder={
                                            testi.comunicazioni.scriviLaRisposta
                                        }
                                        placeholderTextColor="#888"
                                        multiline
                                    />
                                )}
                                {puoRispondere && (
                                    <>
                                        {selectedItem.pin == "1" && (
                                            <TextInput
                                                style={[
                                                    styles.replyInput,
                                                    isDark
                                                        ? styles.textLight
                                                        : styles.textDark,
                                                ]}
                                                value={pin}
                                                onChangeText={setPin}
                                                placeholder={
                                                    testi.comunicazioni
                                                        .pinDelRegistro
                                                }
                                                placeholderTextColor="#888"
                                                keyboardType="number-pad"
                                                secureTextEntry
                                            />
                                        )}
                                        <TouchableOpacity
                                            style={[
                                                styles.attachmentButton,
                                                !rispostaCompleta && {
                                                    opacity: 0.4,
                                                },
                                            ]}
                                            disabled={
                                                sending || !rispostaCompleta
                                            }
                                            onPress={confermaRisposta}
                                        >
                                            <Text style={styles.attachmentText}>
                                                {sending
                                                    ? testi.comuni.invioInCorso
                                                    : testi.comunicazioni
                                                          .inviaRisposta}
                                            </Text>
                                        </TouchableOpacity>
                                    </>
                                )}
                            </ScrollView>
                        )}

                        <TouchableOpacity
                            style={styles.closeButton}
                            onPress={() => setSelectedItem(null)}
                        >
                            <Text style={styles.closeButtonText}>
                                {testi.comuni.chiudi}
                            </Text>
                        </TouchableOpacity>
                    </View>
                </ModalOverlay>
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
    // Se manca spazio si accorcia prima il testo, poi la risposta.
    modalBodyScroll: { marginBottom: 20, flexGrow: 0, flexShrink: 1000 },
    modalBodyText: { fontSize: 14, lineHeight: 22 },
    replyBox: { flexGrow: 0, flexShrink: 1 },
    replyTitle: { fontSize: 14, fontWeight: "bold", marginBottom: 8 },
    replyList: {
        borderWidth: 1,
        borderRadius: 12,
        overflow: "hidden",
        marginBottom: 12,
    },
    replyListDark: { backgroundColor: "#1C1C1C", borderColor: "#333333" },
    replyListLight: { backgroundColor: "#FFFFFF", borderColor: "#E5E7EB" },
    replyRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingHorizontal: 14,
        paddingVertical: 14,
    },
    replyRowBorder: {
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: "#888888",
    },
    replyRowOn: { backgroundColor: "rgba(56,189,248,0.12)" },
    replyText: { flex: 1, fontSize: 14, lineHeight: 20 },
    radio: {
        width: 20,
        height: 20,
        borderRadius: 10,
        borderWidth: 2,
        borderColor: "#888888",
        alignItems: "center",
        justifyContent: "center",
    },
    radioOn: { borderColor: "#38BDF8" },
    radioDot: {
        width: 10,
        height: 10,
        borderRadius: 5,
        backgroundColor: "#38BDF8",
    },
    replyInput: {
        borderWidth: 1,
        borderColor: "#888",
        borderRadius: 8,
        padding: 12,
        marginBottom: 8,
        fontSize: 14,
    },
    attachmentButton: {
        backgroundColor: "#0284C7",
        padding: 12,
        borderRadius: 8,
        marginBottom: 12,
        alignItems: "center",
        width: "100%",
    },
    attachmentError: { color: "#EF4444", fontSize: 13, marginTop: 10 },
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
