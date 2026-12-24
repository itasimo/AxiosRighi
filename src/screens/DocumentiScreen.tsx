import { testi } from "../testi"
import React, { useEffect, useRef, useState } from "react"
import { View, Text, StyleSheet, ScrollView } from "react-native"
import { RefreshControl } from "../components/RefreshControl"
import { ApiService } from "../services/apiService"
import { ListState, type LoadStatus } from "../components/ListState"
import { UniversalCard } from "../components/UniversalCard"
import { toast } from "../components/ui"
import { documentError, openDocument } from "../services/documents"

export const DocumentiScreen: React.FC<{ theme?: "dark" | "light" }> = ({
    theme = "dark",
}) => {
    const [documents, setDocuments] = useState<any[]>(
        () => ApiService.peek("documenti") ?? [],
    )
    const [refreshing, setRefreshing] = useState(false)
    const [status, setStatus] = useState<LoadStatus>(() =>
        ApiService.peek("documenti") ? "ok" : "loading",
    )
    const opening = useRef(false)
    const isDark = theme === "dark"

    const loadData = async () => {
        try {
            const res = await ApiService.getDocumenti()
            setDocuments(Array.isArray(res) ? res : [])
            setStatus("ok")
        } catch (e) {
            console.warn("Error loading Documenti:", e)
            setStatus((now) => (now === "ok" ? now : "error"))
        }
    }

    const open = async (link: string) => {
        if (opening.current) return
        opening.current = true
        toast.info(testi.documenti.aproIlDocumento)
        try {
            await openDocument(link)
        } catch (e) {
            console.warn("documento:", e)
            toast.error(documentError(e))
        } finally {
            opening.current = false
        }
    }

    const onRefresh = async () => {
        setRefreshing(true)
        await loadData()
        setRefreshing(false)
    }

    useEffect(() => {
        loadData()
    }, [])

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
                    {testi.comuni.documenti}
                </Text>
            </View>

            {documents.length > 0 ? (
                documents.map((item, idx) => (
                    <UniversalCard
                        key={item?.downloadLink || idx}
                        subject={testi.documenti.documento}
                        date={item?.data || testi.documenti.segreteria}
                        title={item?.title || item?.titolo}
                        content={item?.description || ""}
                        type="Documento"
                        badgeText={testi.documenti.apri}
                        badgeColor="#38BDF8"
                        theme={theme}
                        onPress={() =>
                            item?.downloadLink ? open(item.downloadLink) : null
                        }
                    />
                ))
            ) : (
                <ListState
                    status={status}
                    empty={testi.documenti.nessunDocumentoDisponibile}
                    onRetry={loadData}
                    theme={theme}
                />
            )}
        </ScrollView>
    )
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    darkBg: { backgroundColor: "#000000" },
    lightBg: { backgroundColor: "#FFFFFF" },
    header: { padding: 20 },
    title: { fontSize: 22, fontWeight: "bold" },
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
    textLight: { color: "#FFFFFF" },
    textDark: { color: "#111827" },
})
