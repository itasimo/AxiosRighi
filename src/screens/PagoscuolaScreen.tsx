import { AppIcon } from "../components/AppIcon"
import React, { useEffect, useState } from "react"
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    Linking,
    TouchableOpacity,
    Modal,
    TextInput,
    KeyboardAvoidingView,
    ActivityIndicator,
} from "react-native"
import { RefreshControl } from "../components/RefreshControl"
import { ApiService } from "../services/apiService"
import { UniversalCard } from "../components/UniversalCard"

export const PagoscuolaScreen: React.FC<{ theme?: "dark" | "light" }> = ({
    theme = "dark",
}) => {
    const [data, setData] = useState<any | null>(null)
    const [refreshing, setRefreshing] = useState(false)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [selectedPayment, setSelectedPayment] = useState<any | null>(null)
    const [email, setEmail] = useState(
        () => ApiService.peek("studente")?.emailScolastica ?? "",
    )
    const [paying, setPaying] = useState(false)
    const [payError, setPayError] = useState<string | null>(null)
    const isDark = theme === "dark"

    const openPayment = (selection: any) => {
        setPayError(null)
        setSelectedPayment(selection)
    }

    // Il link si chiede a ScuolaPay solo ora, con l'email di chi paga.
    const pay = async () => {
        const item = selectedPayment?.item
        if (selectedPayment?.kind !== "pagamento") {
            Linking.openURL(item.pagaUrl)
            return
        }
        if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
            setPayError(
                "Inserisci un'email valida: ScuolaPay la usa per la ricevuta.",
            )
            return
        }
        setPayError(null)
        setPaying(true)
        try {
            await Linking.openURL(
                await ApiService.getLinkPagamento(item.pagamento, email.trim()),
            )
        } catch (e) {
            console.warn("pagamento:", e)
            setPayError("Link di pagamento non disponibile, riprova più tardi.")
        } finally {
            setPaying(false)
        }
    }

    const pagamenti: any[] = Array.isArray(data?.pagoscuola)
        ? data.pagoscuola
        : []
    const eventiLiberali: any[] = Array.isArray(data?.eventiLiberali)
        ? data.eventiLiberali
        : []

    const isPaid = (item: any) =>
        item?.pagato === true ||
        (/^pagato/i.test(String(item?.stato || "")) &&
            !/non pagato/i.test(String(item?.stato || "")))

    const detailRows = (selection: any) => {
        const item = selection.item
        const rows: { label: string; value: string }[] = []
        const push = (label: string, value: any) => {
            if (value === null || value === undefined) return
            if (String(value).trim() === "") return
            rows.push({ label, value: String(value) })
        }
        push("Importo", item.importo)
        push("Scadenza", item.scadenza)
        if (selection.kind === "pagamento") {
            push("Stato", item.stato)
            push("Pagato", item.pagato ? "Sì" : "No")
            push("Pagatore / Versante", item.pagatoreVersante)
            push("Riferimento", item.id)
            push("Sincronizzazione SIDI", item.dataSincronizzazioneSidi)
            push("Codice SIDI", item.codiceSidi)
            push("Ricevuta", item.downloadLink ? "Disponibile" : null)
        } else {
            push("Nota", item.nota)
            push("Importo flessibile", item.importoFlessibile ? "Sì" : "No")
            push("Codice evento", item.eventoSidi)
        }
        return rows
    }

    const canPay = !!(selectedPayment?.kind === "pagamento"
        ? selectedPayment.item.pagamento && !isPaid(selectedPayment.item)
        : selectedPayment?.item.pagaUrl)

    // Converte "DD/MM/YYYY" (o "YYYY-MM-DD") in timestamp; 0 se non valida.
    const parseScadenza = (value: any): number => {
        const str = String(value ?? "")
            .trim()
            .split(" ")[0]
        if (!str) return 0
        const sep = str.indexOf("/") >= 0 ? "/" : "-"
        const parts = str.split(sep)
        if (parts.length === 3) {
            let d: number, m: number, y: number
            if (parts[0].length === 4) {
                y = parseInt(parts[0], 10)
                m = parseInt(parts[1], 10)
                d = parseInt(parts[2], 10)
            } else {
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

    // Un pagamento e scaduto se non e pagato e la scadenza e gia passata.
    const isExpired = (item: any): boolean => {
        if (isPaid(item)) return false
        const ms = parseScadenza(item?.scadenza)
        if (!ms) return false
        const today = new Date()
        today.setHours(0, 0, 0, 0)
        return ms < today.getTime()
    }

    const loadData = async (retryIfEmpty = false) => {
        setLoading(true)
        try {
            let res = await ApiService.getPagoscuola()
            const countOf = (r: any) =>
                (Array.isArray(r?.pagoscuola) ? r.pagoscuola.length : 0) +
                (Array.isArray(r?.eventiLiberali) ? r.eventiLiberali.length : 0)

            // Alla prima apertura la web session puo non essere ancora pronta
            // e l API risponde vuota: in quel caso riproviamo una volta sola.
            if (retryIfEmpty && countOf(res) === 0) {
                await new Promise((r) => setTimeout(r, 700))
                res = await ApiService.getPagoscuola()
            }

            setData(res || null)
            setError(null)
        } catch (e) {
            console.warn("Error loading Pagoscuola:", e)
            setError("Impossibile caricare i pagamenti.")
        } finally {
            setLoading(false)
        }
    }

    const onRefresh = async () => {
        setRefreshing(true)
        await loadData()
        setRefreshing(false)
    }

    useEffect(() => {
        loadData(true)
    }, [])

    const isEmpty = pagamenti.length === 0 && eventiLiberali.length === 0

    return (
        <>
            <ScrollView
                style={[
                    styles.container,
                    isDark ? styles.darkBg : styles.lightBg,
                ]}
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
                        PagoScuola
                    </Text>
                </View>

                {error && <Text style={styles.errorText}>{error}</Text>}

                {pagamenti.map((item, idx) => (
                    <UniversalCard
                        key={`pag-${item?.id ?? idx}`}
                        subject={item?.pagatoreVersante || "Pagamento"}
                        date={
                            item?.scadenza
                                ? `Scadenza ${item.scadenza}`
                                : "Scadenza N/D"
                        }
                        title={item?.descrizione || "Pagamento PagoScuola"}
                        content={`Importo: ${item?.importo || "N/D"} · ${
                            item?.stato ||
                            (item?.pagato ? "Pagato" : "Da pagare")
                        }`}
                        type="PagoScuola"
                        badgeText={
                            isExpired(item)
                                ? "SCADUTO"
                                : item?.stato ||
                                  (item?.pagato ? "PAGATO" : "DA PAGARE")
                        }
                        badgeColor={
                            isExpired(item)
                                ? "#6B7280"
                                : isPaid(item)
                                  ? "#10B981"
                                  : "#D97706"
                        }
                        badgeTextColor="#FFFFFF"
                        muted={isExpired(item)}
                        theme={theme}
                        onPress={() => openPayment({ kind: "pagamento", item })}
                    />
                ))}

                {eventiLiberali.map((item, idx) => (
                    <UniversalCard
                        key={`evt-${idx}`}
                        subject="Pagamento volontario"
                        date={
                            item?.scadenza
                                ? `Scadenza ${item.scadenza}`
                                : "Scadenza N/D"
                        }
                        title={item?.descrizione || "Evento liberale"}
                        content={`Importo: ${item?.importo || "N/D"}${
                            item?.importoFlessibile
                                ? " (importo flessibile)"
                                : ""
                        }${item?.nota ? `\n${item.nota}` : ""}`}
                        type="PagoScuola"
                        badgeText={isExpired(item) ? "SCADUTO" : "DA PAGARE"}
                        badgeColor={isExpired(item) ? "#6B7280" : "#D97706"}
                        badgeTextColor="#FFFFFF"
                        muted={isExpired(item)}
                        theme={theme}
                        onPress={() => openPayment({ kind: "evento", item })}
                    />
                ))}

                {loading && isEmpty && (
                    <Text style={styles.loadingText}>
                        Caricamento pagamenti...
                    </Text>
                )}

                {!error && !loading && isEmpty && (
                    <Text style={styles.emptyText}>
                        Nessun pagamento disponibile.
                    </Text>
                )}
            </ScrollView>

            {selectedPayment && (
                <Modal
                    visible={!!selectedPayment}
                    animationType="slide"
                    transparent={true}
                    onRequestClose={() => setSelectedPayment(null)}
                >
                    <KeyboardAvoidingView
                        style={styles.modalKeyboard}
                        behavior="padding"
                    >
                        <View style={styles.modalOverlay}>
                            <View
                                style={[
                                    styles.modalContent,
                                    isDark ? styles.darkCard : styles.lightCard,
                                ]}
                            >
                                <Text
                                    style={[
                                        styles.modalTitle,
                                        isDark
                                            ? styles.textLight
                                            : styles.textDark,
                                    ]}
                                >
                                    {selectedPayment.item.descrizione ||
                                        "Pagamento"}
                                </Text>
                                <Text style={styles.modalKind}>
                                    {selectedPayment.kind === "pagamento"
                                        ? "Pagamento PagoScuola"
                                        : "Evento liberale"}
                                </Text>
                                <ScrollView style={styles.modalBody}>
                                    {detailRows(selectedPayment).map((row) => (
                                        <View
                                            key={row.label}
                                            style={styles.detailRow}
                                        >
                                            <Text style={styles.detailLabel}>
                                                {row.label}
                                            </Text>
                                            <Text
                                                style={[
                                                    styles.detailValue,
                                                    isDark
                                                        ? styles.textLight
                                                        : styles.textDark,
                                                ]}
                                            >
                                                {row.value}
                                            </Text>
                                        </View>
                                    ))}
                                </ScrollView>
                                {canPay &&
                                    selectedPayment.kind === "pagamento" && (
                                        <TextInput
                                            style={[
                                                styles.emailInput,
                                                isDark
                                                    ? styles.textLight
                                                    : styles.textDark,
                                            ]}
                                            value={email}
                                            onChangeText={setEmail}
                                            placeholder="Email per la ricevuta"
                                            placeholderTextColor="#888"
                                            keyboardType="email-address"
                                            autoCapitalize="none"
                                            autoCorrect={false}
                                        />
                                    )}
                                {payError && (
                                    <Text style={styles.payError}>
                                        {payError}
                                    </Text>
                                )}
                                {canPay ? (
                                    <TouchableOpacity
                                        style={styles.payButton}
                                        onPress={pay}
                                        disabled={paying}
                                    >
                                        {paying && (
                                            <ActivityIndicator
                                                color="#FFFFFF"
                                                size="small"
                                            />
                                        )}
                                        <Text style={styles.payButtonText}>
                                            <AppIcon
                                                name="credit-card"
                                                size={14}
                                                color="#FFFFFF"
                                            />{" "}
                                            Paga ora
                                        </Text>
                                    </TouchableOpacity>
                                ) : (
                                    <Text style={styles.noPayText}>
                                        Nessun collegamento di pagamento
                                        disponibile.
                                    </Text>
                                )}
                                <TouchableOpacity
                                    style={styles.closeButton}
                                    onPress={() => setSelectedPayment(null)}
                                >
                                    <Text style={styles.closeButtonText}>
                                        Chiudi
                                    </Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    </KeyboardAvoidingView>
                </Modal>
            )}
        </>
    )
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    darkBg: { backgroundColor: "#000000" },
    lightBg: { backgroundColor: "#FFFFFF" },
    header: { padding: 20 },
    emailInput: {
        borderWidth: 1,
        borderColor: "#888",
        borderRadius: 8,
        paddingHorizontal: 12,
        paddingVertical: 10,
        marginBottom: 10,
        fontSize: 14,
    },
    payError: { color: "#EF4444", fontSize: 13, marginBottom: 10 },
    title: { fontSize: 22, fontWeight: "bold" },
    loadingText: {
        textAlign: "center",
        color: "#888",
        marginTop: 40,
        fontStyle: "italic",
    },
    emptyText: {
        textAlign: "center",
        color: "#888",
        marginTop: 40,
        fontStyle: "italic",
    },
    errorText: {
        textAlign: "center",
        color: "#EF4444",
        marginTop: 24,
        marginHorizontal: 20,
        fontStyle: "italic",
    },
    // Fuori dall'overlay: il padding della tastiera sostituirebbe il suo.
    modalKeyboard: { flex: 1, backgroundColor: "rgba(0,0,0,0.85)" },
    modalOverlay: {
        flex: 1,
        justifyContent: "center",
        padding: 20,
    },
    modalContent: {
        borderRadius: 16,
        padding: 20,
        maxHeight: "85%",
        borderWidth: 1,
    },
    modalTitle: { fontSize: 18, fontWeight: "bold", marginBottom: 4 },
    modalKind: {
        fontSize: 11,
        color: "#38BDF8",
        fontWeight: "700",
        marginBottom: 14,
    },
    modalBody: { flexGrow: 0, flexShrink: 1, marginBottom: 16 },
    detailRow: {
        flexDirection: "row",
        justifyContent: "space-between",
        gap: 12,
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderBottomColor: "#262626",
    },
    detailLabel: { fontSize: 12, color: "#888888", flexShrink: 0 },
    detailValue: {
        fontSize: 13,
        fontWeight: "600",
        textAlign: "right",
        flexShrink: 1,
    },
    payButton: {
        backgroundColor: "#10B981",
        borderRadius: 10,
        paddingVertical: 14,
        alignItems: "center",
        marginBottom: 10,
    },
    payButtonText: { color: "#FFFFFF", fontWeight: "bold", fontSize: 15 },
    noPayText: {
        fontSize: 12,
        color: "#888888",
        marginBottom: 10,
        fontStyle: "italic",
    },
    closeButton: {
        backgroundColor: "#333333",
        borderRadius: 10,
        paddingVertical: 12,
        alignItems: "center",
    },
    closeButtonText: { color: "#FFFFFF", fontWeight: "bold" },
    darkCard: { backgroundColor: "#121212", borderColor: "#262626" },
    lightCard: { backgroundColor: "#F9FAFB", borderColor: "#E5E7EB" },
    textLight: { color: "#FFFFFF" },
    textDark: { color: "#111827" },
})
