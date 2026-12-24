import { riempi, testi } from "../testi"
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
    ActivityIndicator,
} from "react-native"
import { RefreshControl } from "../components/RefreshControl"
import { DataCache } from "../services/cache"
import { ApiService } from "../services/apiService"
import { openLinkAfterWait } from "../services/openLink"
import { useHoldApp } from "../services/appBusy"
import { ListState, type LoadStatus } from "../components/ListState"
import { UniversalCard } from "../components/UniversalCard"
import { ModalOverlay } from "../components/ModalOverlay"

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
    useHoldApp(!!selectedPayment)
    const isDark = theme === "dark"

    const openPayment = (selection: any) => {
        setPayError(null)
        setSelectedPayment(selection)
    }

    // Il link si chiede a ScuolaPay solo ora, con l'email di chi paga.
    const pay = async () => {
        const item = selectedPayment?.item
        if (selectedPayment?.kind !== "pagamento") {
            Linking.openURL(item.pagaUrl).catch(() =>
                setPayError(testi.pagoscuola.nonRiescoAdAprireLa),
            )
            return
        }
        if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
            setPayError(testi.pagoscuola.inserisciUnEmailValidaScuolapay)
            return
        }
        setPayError(null)
        setPaying(true)
        try {
            await openLinkAfterWait(
                await ApiService.getLinkPagamento(item.pagamento, email.trim()),
                testi.pagoscuola.pagamentoPronto,
            )
        } catch (e) {
            console.warn("pagamento:", e)
            setPayError(testi.pagoscuola.ilPagamentoNonSiE)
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
        push(testi.pagoscuola.importo, item.importo)
        push(testi.pagoscuola.scadenza, item.scadenza)
        if (selection.kind === "pagamento") {
            push(testi.pagoscuola.stato, item.stato)
            push(
                testi.pagoscuola.pagato,
                item.pagato ? testi.pagoscuola.si : testi.pagoscuola.no,
            )
            push("Pagatore / Versante", item.pagatoreVersante)
            push(testi.pagoscuola.riferimento, item.id)
            push(
                testi.pagoscuola.ricevuta,
                item.downloadLink ? testi.pagoscuola.disponibile : null,
            )
        } else {
            push(testi.comuni.nota, item.nota)
            push(
                testi.pagoscuola.importoFlessibile,
                item.importoFlessibile
                    ? testi.pagoscuola.si
                    : testi.pagoscuola.no,
            )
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
                DataCache.expire(["pagoscuola"])
                res = await ApiService.getPagoscuola()
            }

            setData(res || null)
            setError(null)
        } catch (e) {
            console.warn("Error loading Pagoscuola:", e)
            setError(testi.pagoscuola.nonRiescoACaricareI)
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
                        {testi.comuni.pagoscuola}
                    </Text>
                </View>

                {pagamenti.map((item, idx) => (
                    <UniversalCard
                        key={`pag-${item?.id ?? idx}`}
                        subject={
                            item?.pagatoreVersante || testi.pagoscuola.pagamento
                        }
                        date={
                            item?.scadenza
                                ? riempi(testi.pagoscuola.scadenza2, {
                                      scadenza: item.scadenza,
                                  })
                                : testi.pagoscuola.nessunaScadenza
                        }
                        title={item?.descrizione || testi.pagoscuola.pagamento}
                        content={riempi(testi.pagoscuola.importo2, {
                            importo: item?.importo || "N/D",
                        })}
                        type="PagoScuola"
                        badgeText={
                            isExpired(item)
                                ? testi.pagoscuola.scaduto
                                : item?.stato ||
                                  (item?.pagato
                                      ? testi.pagoscuola.pagato2
                                      : testi.pagoscuola.daPagare2)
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
                        subject={testi.pagoscuola.contributoVolontario}
                        date={
                            item?.scadenza
                                ? riempi(testi.pagoscuola.scadenza2, {
                                      scadenza: item.scadenza,
                                  })
                                : testi.pagoscuola.nessunaScadenza
                        }
                        title={
                            item?.descrizione ||
                            testi.pagoscuola.contributoVolontario
                        }
                        content={riempi(testi.pagoscuola.importo3, {
                            importo: item?.importo || "N/D",
                            valore: item?.importoFlessibile
                                ? testi.pagoscuola.importoFlessibile2
                                : "",
                            valore2: item?.nota ? `\n${item.nota}` : "",
                        })}
                        type="PagoScuola"
                        badgeText={
                            isExpired(item)
                                ? testi.pagoscuola.scaduto
                                : testi.pagoscuola.volontario
                        }
                        badgeColor={isExpired(item) ? "#6B7280" : "#0284C7"}
                        badgeTextColor="#FFFFFF"
                        muted={isExpired(item)}
                        theme={theme}
                        onPress={() => openPayment({ kind: "evento", item })}
                    />
                ))}

                {isEmpty && (
                    <ListState
                        status={loading ? "loading" : error ? "error" : "ok"}
                        empty={testi.pagoscuola.nessunPagamento}
                        onRetry={loadData}
                        theme={theme}
                    />
                )}
            </ScrollView>

            {selectedPayment && (
                <Modal
                    visible={!!selectedPayment}
                    animationType="slide"
                    transparent={true}
                    onRequestClose={() => setSelectedPayment(null)}
                >
                    <ModalOverlay>
                        <View
                            style={[
                                styles.modalContent,
                                isDark ? styles.darkCard : styles.lightCard,
                            ]}
                        >
                            <Text
                                style={[
                                    styles.modalTitle,
                                    isDark ? styles.textLight : styles.textDark,
                                ]}
                            >
                                {selectedPayment.item.descrizione ||
                                    testi.pagoscuola.pagamento}
                            </Text>
                            <Text style={styles.modalKind}>
                                {selectedPayment.kind === "pagamento"
                                    ? testi.pagoscuola.pagamento
                                    : testi.pagoscuola.contributoVolontario}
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
                            {canPay && selectedPayment.kind === "pagamento" && (
                                <TextInput
                                    style={[
                                        styles.emailInput,
                                        isDark
                                            ? styles.textLight
                                            : styles.textDark,
                                    ]}
                                    value={email}
                                    onChangeText={setEmail}
                                    placeholder={
                                        testi.pagoscuola.emailPerLaRicevuta
                                    }
                                    placeholderTextColor="#888"
                                    keyboardType="email-address"
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                />
                            )}
                            {payError && (
                                <Text style={styles.payError}>{payError}</Text>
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
                                        {testi.pagoscuola.pagaOra}
                                    </Text>
                                </TouchableOpacity>
                            ) : (
                                <Text style={styles.noPayText}>
                                    {testi.pagoscuola.nonCENullaDa}
                                </Text>
                            )}
                            <TouchableOpacity
                                style={styles.closeButton}
                                onPress={() => setSelectedPayment(null)}
                            >
                                <Text style={styles.closeButtonText}>
                                    {testi.comuni.chiudi}
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </ModalOverlay>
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
