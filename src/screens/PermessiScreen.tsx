import { riempi, testi } from "../testi"
import { AppIcon } from "../components/AppIcon"
import { toast } from "../components/ui"
import React, { useCallback, useEffect, useState } from "react"
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    ActivityIndicator,
    Modal,
    TextInput,
    Dimensions,
} from "react-native"
import { RefreshControl } from "../components/RefreshControl"
import { showDialog } from "../components/Dialog"
import { useHoldApp } from "../services/appBusy"
import { DataCache } from "../services/cache"
import { Feedback } from "../services/feedback"
import { friendlyError } from "../utils/errors"
import { ListState, type LoadStatus } from "../components/ListState"
import { ApiService } from "../services/apiService"
import { UniversalCard } from "../components/UniversalCard"
import { ModalOverlay } from "../components/ModalOverlay"
import { getColors, ThemeMode } from "../constants/colors"
import { calcoloIndicator } from "../utils/flags"
import type { SchoolRules } from "../utils/schoolRules"
import { SchoolYear } from "../services/schoolYear"
import { isValidTime, maskTime } from "../utils/time"

interface PermessiData {
    richiesteDaAutorizzare: any[]
    richiesteNonAutorizzate: any[]
    permessiDaAutorizzare: any[]
    permessiAutorizzati: any[]
}

const GROUPS: {
    key: keyof PermessiData
    label: string
    badge: string
    color: string
}[] = [
    {
        key: "richiesteDaAutorizzare",
        label: testi.permessi.richiesteInAttesa,
        badge: testi.permessi.inAttesa,
        color: "#F59E0B",
    },
    {
        key: "permessiDaAutorizzare",
        label: testi.permessi.daAutorizzareDaTe,
        badge: testi.permessi.daAutorizzare,
        color: "#F59E0B",
    },
    {
        key: "permessiAutorizzati",
        label: testi.permessi.autorizzati,
        badge: testi.permessi.autorizzato,
        color: "#10B981",
    },
    {
        key: "richiesteNonAutorizzate",
        label: testi.permessi.nonAutorizzati,
        badge: testi.permessi.nonAutorizzato,
        color: "#EF4444",
    },
]

// I nomi dei tipi li decide la scuola: si riconoscono dalle parole.
const isAssenza = (tipo: string | null) => /assenza/i.test(tipo ?? "")

const pad = (value: number) => String(value).padStart(2, "0")

const todayIT = () => {
    const now = new Date()
    return `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`
}

const EMPTY: PermessiData = {
    richiesteDaAutorizzare: [],
    richiesteNonAutorizzate: [],
    permessiDaAutorizzare: [],
    permessiAutorizzati: [],
}

const MODAL_MAX_HEIGHT = Math.round(Dimensions.get("window").height * 0.85)

export const PermessiScreen: React.FC<{ theme?: ThemeMode }> = ({
    theme = "dark",
}) => {
    const [data, setData] = useState<PermessiData>(EMPTY)
    const [status, setStatus] = useState<LoadStatus>("loading")
    const [refreshing, setRefreshing] = useState(false)
    const [formOpen, setFormOpen] = useState(false)

    const [tipo, setTipo] = useState<string | null>(null)
    // null = non ancora caricati, [] = la scuola non accetta richieste.
    const [tipi, setTipi] = useState<string[] | null>(null)
    const [dataPermesso, setDataPermesso] = useState(todayIT())
    const [orario, setOrario] = useState("")
    const [ore, setOre] = useState("")
    // Richiesta in modifica (null = nuova).
    const [editId, setEditId] = useState<string | null>(null)
    const [busyId, setBusyId] = useState<string | null>(null)
    const [regole, setRegole] = useState<SchoolRules | null>(null)
    const [motivo, setMotivo] = useState("")
    const [sending, setSending] = useState(false)

    const colors = getColors(theme)

    const loadData = useCallback(async () => {
        try {
            const next = await ApiService.getPermessi()
            setData(next)
            setStatus("ok")
            return next
        } catch (e) {
            console.warn(e)
            setStatus((now) => (now === "ok" ? now : "error"))
            return null
        }
    }, [])
    const loadTipi = useCallback(
        () =>
            ApiService.getOpzioni("permessi")
                .then(setTipi)
                .catch(() => {}),
        [],
    )
    useHoldApp(formOpen)

    useEffect(() => {
        loadData()
        ApiService.getRegole()
            .then(setRegole)
            .catch(() => {})
        loadTipi()
    }, [loadData, loadTipi])

    const blocco = SchoolYear.isPast()
        ? testi.permessi.annoPassatoSolaLettura
        : (regole?.permessiBloccati ?? null)
    const nuovaBloccata =
        blocco ??
        (regole?.nuovePermessi === false || tipi?.length === 0
            ? testi.permessi.laScuolaNonAccettaNuove
            : null)

    const onRefresh = async () => {
        setRefreshing(true)
        await loadData()
        setRefreshing(false)
    }

    const openForm = () => {
        if (tipi === null) loadTipi()
        setEditId(null)
        setTipo(tipi?.[0] ?? null)
        setDataPermesso(todayIT())
        setOrario("")
        setOre("")
        setMotivo("")
        setFormOpen(true)
    }

    const openEdit = (item: any) => {
        setEditId(String(item.id))
        setTipo(tipi?.find((t) => t === item?.tipo) ?? null)
        setDataPermesso(item?.data?.[0] ?? todayIT())
        setOrario(item?.orario === "00:00" ? "" : maskTime(item?.orario ?? ""))
        setOre(item?.ora && item.ora !== "0" ? String(item.ora) : "")
        setMotivo(item?.motivo ?? "")
        setFormOpen(true)
    }

    /** Conferma, invia il comando e ricarica l'elenco. */
    const confirmCommand = (
        item: any,
        title: string,
        action: string,
        done: string,
        run: (id: string) => Promise<unknown>,
    ) =>
        showDialog(
            title,
            `${item?.tipo || testi.permessi.permesso} - ${dateLabel(item)}\n${buildDettaglio(item)}`,
            [
                { text: testi.comuni.annulla, style: "cancel" },
                {
                    text: action,
                    style: action === "Elimina" ? "destructive" : "default",
                    onPress: async () => {
                        setBusyId(String(item.id))
                        try {
                            await run(String(item.id))
                            toast.success(done)
                        } catch (e) {
                            showDialog(
                                testi.permessi.nonConfermato,
                                friendlyError(e),
                            )
                        } finally {
                            setBusyId(null)
                            loadData()
                        }
                    },
                },
            ],
        )

    const actionsFor = (
        group: keyof PermessiData,
        item: any,
    ): { label: string; onPress: () => void }[] => {
        if (blocco || !item?.id) return []
        if (group === "permessiDaAutorizzare") {
            return [
                {
                    label: testi.permessi.autorizza,
                    onPress: () =>
                        confirmCommand(
                            item,
                            testi.permessi.autorizzareIlPermesso,
                            testi.permessi.autorizza,
                            testi.permessi.permessoAutorizzato,
                            (id) => ApiService.autorizzaPermesso(id),
                        ),
                },
            ]
        }
        if (group !== "richiesteDaAutorizzare") return []
        return [
            ...(nuovaBloccata
                ? []
                : [
                      {
                          label: testi.permessi.modifica,
                          onPress: () => openEdit(item),
                      },
                  ]),
            {
                label: testi.comuni.elimina,
                onPress: () =>
                    confirmCommand(
                        item,
                        testi.permessi.eliminareLaRichiesta,
                        testi.comuni.elimina,
                        testi.permessi.richiestaEliminata,
                        (id) => ApiService.eliminaPermesso(id),
                    ),
            },
        ]
    }

    const validateForm = (): string | null => {
        if (!tipi) {
            return testi.permessi.nonRiescoACaricareI
        }
        if (!tipo) return testi.permessi.scegliIlTipoDiPermesso
        if (!/^\d{2}\/\d{2}\/\d{4}$/.test(dataPermesso.trim())) {
            return testi.permessi.laDataDeveEssereNel
        }
        const [g, m, a] = dataPermesso.trim().split("/").map(Number)
        const parsed = new Date(a, m - 1, g)
        if (
            parsed.getFullYear() !== a ||
            parsed.getMonth() !== m - 1 ||
            parsed.getDate() !== g
        ) {
            return testi.permessi.laDataInseritaNonE
        }
        if (!isAssenza(tipo)) {
            if (!isValidTime(orario)) {
                return testi.permessi.inserisciUnOrarioValidoDa
            }
            if (ore.trim() && !/^([1-9]|1\d)$/.test(ore.trim())) {
                return testi.permessi.lOraDiLezioneDeve
            }
        }
        if (!motivo.trim()) {
            return testi.permessi.inserisciIlMotivoDellaRichiesta
        }
        return null
    }

    const confirmSend = () => {
        const problem = validateForm()
        if (problem) {
            showDialog(testi.permessi.controllaICampi, problem)
            return
        }
        showDialog(
            editId
                ? testi.permessi.salvareLeModifiche
                : testi.permessi.inviareLaRichiesta,
            testi.permessi.laRichiestaVerraInviataAlla,
            [
                { text: testi.comuni.annulla, style: "cancel" },
                {
                    text: editId ? testi.comuni.salva : testi.comuni.invia,
                    onPress: sendRequest,
                },
            ],
        )
    }

    const ids = (d: PermessiData) =>
        Object.values(d).flatMap((list) =>
            (list as any[]).map((p) => String(p?.id)),
        )
    /** Axios ha detto di si': la richiesta nuova deve comparire nell'elenco. */
    const checkArrived = async (
        sent: { tipo: string; data: string; orario?: string; ora?: string },
        before: string[],
        after: PermessiData,
    ) => {
        const arrived = (d: PermessiData) =>
            ids(d).some((id) => !before.includes(id))
        if (arrived(after)) return
        // Il registro puo' metterci qualche secondo ad aggiornarsi.
        await new Promise((r) => setTimeout(r, 5000))
        DataCache.expire(["permessi"])
        const again = await ApiService.getPermessi().catch(() => null)
        if (!again || DataCache.getStatus().offline) return
        if (arrived(again)) setData(again)
        else
            Feedback.signal({
                reason: "permesso-assente",
                happened: riempi(testi.permessi.haiInviatoUnPermessoPer, {
                    data: sent.data,
                }),
                wrong: testi.permessi.nellElencoPeroNonC,
                facts: {
                    atteso: testi.permessi.unPermessoInPiuNell,
                    ricevuto: testi.permessi.nessunPermessoNuovoDopo5,
                    tipo: sent.tipo,
                    data: sent.data,
                    conOrario: !!sent.orario,
                    conOraDiLezione: !!sent.ora,
                    permessiPrima: before.length,
                    permessiDopo: ids(again).length,
                },
            })
    }

    const sendRequest = async () => {
        if (!tipo) return
        setSending(true)
        try {
            const richiesta = {
                tipo,
                data: dataPermesso.trim(),
                orario: isAssenza(tipo) ? undefined : orario.trim(),
                ora: isAssenza(tipo) ? undefined : ore.trim() || undefined,
                motivo: motivo.trim(),
            }
            const before = ids(data)
            if (editId) await ApiService.modificaPermesso(editId, richiesta)
            else await ApiService.inserisciPermesso(richiesta)
            setFormOpen(false)
            toast.success(
                editId
                    ? testi.permessi.richiestaModificata
                    : testi.permessi.richiestaInviataAllaScuola,
            )
            const after = await loadData()
            if (!editId && status === "ok" && after)
                checkArrived(richiesta, before, after)
        } catch (e) {
            // Inviata forse si', forse no: l'elenco aggiornato lo mostra. Se
            // invece e' stata rifiutata il modulo resta aperto.
            const uncertain = /non ha confermato/.test(
                String((e as any)?.message),
            )
            if (uncertain) {
                setFormOpen(false)
                loadData()
            }
            showDialog(
                uncertain
                    ? testi.permessi.invioNonConfermato
                    : testi.permessi.richiestaNonInviata,
                friendlyError(e),
            )
        } finally {
            setSending(false)
        }
    }

    const dateLabel = (item: any): string => {
        const from = item?.data?.[0] || ""
        const to = item?.data?.[1] || ""
        if (!from) return ""
        if (!to || from === to) return from
        return riempi(testi.permessi.dalAl, { from, to })
    }

    const buildDettaglio = (item: any): string => {
        const tipo = String(item?.tipo || "")
        const orario = String(item?.orario || "").trim()
        const ora = String(item?.ora ?? "").trim()
        const hasTime =
            /^\d{1,2}:\d{2}$/.test(orario) && !/^00:00$/.test(orario)
        const hasOra = ora !== "" && ora !== "0"
        const parts: string[] = []
        if (hasTime) {
            const verb = /uscita/i.test(tipo)
                ? testi.permessi.esceAlle
                : /entrata|ritardo|rientro/i.test(tipo)
                  ? testi.permessi.entraAlle
                  : testi.permessi.alle
            parts.push(`${verb} ${orario}`)
        }
        if (hasOra) parts.push(riempi(testi.permessi.oraDiLezione, { ora }))
        return parts.length > 0
            ? parts.join(" - ")
            : testi.permessi.tuttoIlGiorno
    }

    const contentFor = (item: any): string => {
        const dettagli = buildDettaglio(item)
        const note = item?.note
        return note
            ? `Dettagli: ${dettagli}\nNote: ${note}`
            : riempi(testi.permessi.dettagli, { dettagli })
    }

    // Solo cifre: i separatori "/" e ":" vengono inseriti da soli, cosi
    // basta il tastierino numerico (che non ha "/" e ":").
    const maskDigits = (text: string, groups: number[], sep: string) => {
        const digits = text.replace(/\D/g, "")
        const parts: string[] = []
        let i = 0
        for (const size of groups) {
            if (i >= digits.length) break
            parts.push(digits.slice(i, i + size))
            i += size
        }
        return parts.join(sep)
    }
    const formatDate = (text: string) => maskDigits(text, [2, 2, 4], "/")

    const renderField = (
        label: string,
        value: string,
        onChange: (v: string) => void,
        placeholder: string,
        keyboard: any = "default",
        maxLength?: number,
    ) => (
        <View style={{ marginBottom: 12 }}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                {label}
            </Text>
            <TextInput
                style={[
                    styles.input,
                    {
                        backgroundColor: colors.cardAlt,
                        borderColor: colors.border,
                        color: colors.textPrimary,
                    },
                ]}
                value={value}
                onChangeText={onChange}
                placeholder={placeholder}
                placeholderTextColor={colors.textSecondary}
                keyboardType={keyboard}
                maxLength={maxLength}
                autoCapitalize={keyboard === "default" ? "sentences" : "none"}
            />
        </View>
    )

    const totalItems = GROUPS.reduce(
        (sum, group) => sum + (data[group.key]?.length || 0),
        0,
    )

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
                    {testi.comuni.permessi}
                </Text>
                <Text
                    style={[styles.subtitle, { color: colors.textSecondary }]}
                >
                    {testi.permessi.richiesteDiEntrataPosticipataUscita}
                </Text>
            </View>

            <View style={styles.actionsRow}>
                <TouchableOpacity
                    style={[
                        styles.newBtn,
                        { backgroundColor: colors.accent },
                        !!nuovaBloccata && { opacity: 0.4 },
                    ]}
                    onPress={openForm}
                    disabled={!!nuovaBloccata}
                    activeOpacity={0.85}
                >
                    <Text style={styles.newBtnText}>
                        {testi.permessi.nuovaRichiesta}
                    </Text>
                </TouchableOpacity>
            </View>

            {nuovaBloccata && (
                <Text style={[styles.warning, { color: colors.warning }]}>
                    <AppIcon
                        name="exclamation-triangle"
                        size={13}
                        color={colors.warning}
                    />{" "}
                    {nuovaBloccata}
                </Text>
            )}

            {totalItems === 0 ? (
                <ListState
                    status={status}
                    empty={testi.permessi.nessunPermessoENessunaRichiesta}
                    onRetry={loadData}
                    theme={theme}
                />
            ) : (
                GROUPS.map((group) => {
                    const items = data[group.key] || []
                    if (items.length === 0) return null
                    return (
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
                                        { color: group.color },
                                    ]}
                                >
                                    {items.length}
                                </Text>
                            </View>
                            {items.map((item: any, idx: number) => (
                                <View key={`${group.key}-${item?.id || idx}`}>
                                    <UniversalCard
                                        subject={
                                            item?.tipo ||
                                            testi.permessi.permesso
                                        }
                                        date={dateLabel(item)}
                                        title={
                                            item?.motivo ||
                                            testi.permessi.senzaMotivoIndicato
                                        }
                                        content={contentFor(item)}
                                        type={
                                            item?.tipo ||
                                            testi.permessi.permesso
                                        }
                                        badgeText={group.badge}
                                        badgeColor={group.color}
                                        indicator={calcoloIndicator(
                                            item?.calcolata,
                                            theme,
                                        )}
                                        theme={theme}
                                    />
                                    <View style={styles.cardActions}>
                                        {actionsFor(group.key, item).map(
                                            (a) => (
                                                <TouchableOpacity
                                                    key={a.label}
                                                    onPress={a.onPress}
                                                    disabled={busyId !== null}
                                                    style={[
                                                        styles.cardBtn,
                                                        {
                                                            backgroundColor:
                                                                colors.cardAlt,
                                                            borderColor:
                                                                colors.border,
                                                            opacity:
                                                                busyId === null
                                                                    ? 1
                                                                    : 0.4,
                                                        },
                                                    ]}
                                                >
                                                    <Text
                                                        style={[
                                                            styles.modalBtnText,
                                                            {
                                                                color: colors.textPrimary,
                                                            },
                                                        ]}
                                                    >
                                                        {a.label}
                                                    </Text>
                                                </TouchableOpacity>
                                            ),
                                        )}
                                    </View>
                                </View>
                            ))}
                        </View>
                    )
                })
            )}

            {/* MODAL NUOVA RICHIESTA */}
            <Modal
                visible={formOpen}
                transparent
                animationType="fade"
                onRequestClose={() => !sending && setFormOpen(false)}
            >
                <ModalOverlay>
                    <View
                        style={[
                            styles.modalCard,
                            {
                                backgroundColor: colors.card,
                                borderColor: colors.border,
                                maxHeight: MODAL_MAX_HEIGHT,
                            },
                        ]}
                    >
                        <Text
                            style={[
                                styles.modalTitle,
                                { color: colors.textPrimary },
                            ]}
                        >
                            {editId
                                ? testi.permessi.modificaRichiesta
                                : testi.permessi.nuovaRichiesta2}
                        </Text>

                        <ScrollView
                            style={styles.modalScroll}
                            contentContainerStyle={styles.modalScrollContent}
                            keyboardShouldPersistTaps="handled"
                            showsVerticalScrollIndicator={false}
                        >
                            <Text
                                style={[
                                    styles.fieldLabel,
                                    { color: colors.textSecondary },
                                ]}
                            >
                                {testi.permessi.tipo}
                            </Text>
                            <View style={styles.tipoRow}>
                                {(tipi ?? []).map((t) => {
                                    const active = tipo === t
                                    return (
                                        <TouchableOpacity
                                            key={t}
                                            activeOpacity={0.8}
                                            onPress={() => setTipo(t)}
                                            style={[
                                                styles.tipoBtn,
                                                {
                                                    backgroundColor: active
                                                        ? colors.accent
                                                        : colors.cardAlt,
                                                    borderColor: active
                                                        ? colors.accent
                                                        : colors.border,
                                                },
                                            ]}
                                        >
                                            <Text
                                                style={[
                                                    styles.tipoText,
                                                    {
                                                        color: active
                                                            ? "#FFFFFF"
                                                            : colors.textSecondary,
                                                    },
                                                ]}
                                            >
                                                {t}
                                            </Text>
                                        </TouchableOpacity>
                                    )
                                })}
                            </View>

                            {renderField(
                                "Data (gg/mm/aaaa)",
                                dataPermesso,
                                (v) => setDataPermesso(formatDate(v)),
                                "gg/mm/aaaa",
                                "number-pad",
                                10,
                            )}

                            {!isAssenza(tipo) &&
                                renderField(
                                    "Orario (hh:mm)",
                                    orario,
                                    (v) => setOrario(maskTime(v)),
                                    "08:30",
                                    "number-pad",
                                    5,
                                )}

                            {!isAssenza(tipo) &&
                                renderField(
                                    testi.permessi.oraDiLezioneFacoltativaEs,
                                    ore,
                                    (v) => setOre(v.replace(/\D/g, "")),
                                    "5",
                                    "number-pad",
                                    2,
                                )}

                            {renderField(
                                testi.comuni.motivo,
                                motivo,
                                setMotivo,
                                testi.permessi.esVisitaMedica,
                            )}
                        </ScrollView>

                        <View
                            style={[
                                styles.modalActions,
                                { borderTopColor: colors.border },
                            ]}
                        >
                            <TouchableOpacity
                                style={[
                                    styles.modalBtn,
                                    {
                                        backgroundColor: colors.cardAlt,
                                        borderColor: colors.border,
                                    },
                                ]}
                                disabled={sending}
                                onPress={() => setFormOpen(false)}
                            >
                                <Text
                                    style={[
                                        styles.modalBtnText,
                                        { color: colors.textPrimary },
                                    ]}
                                >
                                    {testi.comuni.annulla}
                                </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[
                                    styles.modalBtn,
                                    {
                                        backgroundColor: colors.accent,
                                        flex: 1.4,
                                    },
                                ]}
                                disabled={sending}
                                onPress={confirmSend}
                            >
                                {sending ? (
                                    <ActivityIndicator
                                        color="#FFFFFF"
                                        size="small"
                                    />
                                ) : (
                                    <Text
                                        style={[
                                            styles.modalBtnText,
                                            { color: "#FFFFFF" },
                                        ]}
                                    >
                                        {editId
                                            ? testi.comuni.salva
                                            : testi.permessi.inviaRichiesta}
                                    </Text>
                                )}
                            </TouchableOpacity>
                        </View>
                    </View>
                </ModalOverlay>
            </Modal>
        </ScrollView>
    )
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    header: { padding: 20, paddingBottom: 8 },
    title: { fontSize: 22, fontWeight: "bold" },
    subtitle: { fontSize: 12, marginTop: 6 },
    actionsRow: { paddingHorizontal: 16, marginTop: 6 },
    newBtn: { borderRadius: 10, paddingVertical: 13, alignItems: "center" },
    newBtnText: { color: "#FFFFFF", fontWeight: "bold", fontSize: 14 },
    warning: {
        fontSize: 11,
        textAlign: "center",
        marginTop: 10,
        marginBottom: 4,
        paddingHorizontal: 24,
    },
    cardActions: { flexDirection: "row", gap: 8, paddingHorizontal: 16 },
    cardBtn: {
        flex: 1,
        borderRadius: 10,
        borderWidth: 1,
        paddingVertical: 10,
        marginBottom: 10,
        alignItems: "center",
    },
    groupHeader: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        paddingHorizontal: 20,
        marginTop: 16,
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
        marginTop: 24,
        marginBottom: 16,
        fontStyle: "italic",
        fontSize: 13,
        paddingHorizontal: 20,
    },
    modalCard: {
        flexShrink: 1,
        alignSelf: "center",
        width: "100%",
        maxWidth: 420,
        borderRadius: 18,
        borderWidth: 1,
        padding: 20,
    },
    modalScroll: { flexGrow: 0, flexShrink: 1 },
    modalScrollContent: { paddingBottom: 4 },
    modalTitle: { fontSize: 18, fontWeight: "bold", marginBottom: 16 },
    fieldLabel: {
        fontSize: 11,
        fontWeight: "700",
        letterSpacing: 0.5,
        marginBottom: 6,
        textTransform: "uppercase",
    },
    input: {
        borderWidth: 1,
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
        fontSize: 14,
    },
    tipoRow: { gap: 8, marginBottom: 14 },
    tipoBtn: {
        paddingVertical: 10,
        borderRadius: 10,
        borderWidth: 1,
        alignItems: "center",
    },
    tipoText: { fontSize: 12, fontWeight: "600" },

    modalActions: {
        flexDirection: "row",
        gap: 10,
        marginTop: 14,
        paddingTop: 14,
        borderTopWidth: 1,
    },
    modalBtn: {
        flex: 1,
        borderRadius: 10,
        paddingVertical: 12,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1,
    },
    modalBtnText: { fontSize: 13, fontWeight: "bold" },
})
