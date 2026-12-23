import React, { useEffect, useRef, useState } from "react"
import { View, Text, StyleSheet, ScrollView } from "react-native"
import { RefreshControl } from "../components/RefreshControl"
import { ApiService } from "../services/apiService"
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
    const [error, setError] = useState<string | null>(null)
    const opening = useRef(false)
    const isDark = theme === "dark"

    const loadData = async () => {
        try {
            const res = await ApiService.getDocumenti()
            setDocuments(Array.isArray(res) ? res : [])
            setError(null)
        } catch (e) {
            console.warn("Error loading Documenti:", e)
            setError("Impossibile caricare i documenti.")
        }
    }

    const open = async (link: string) => {
        if (opening.current) return
        opening.current = true
        toast.info("Apro il documento...")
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
                    Documenti
                </Text>
            </View>

            {error && <Text style={styles.errorText}>{error}</Text>}

            {documents.length > 0
                ? documents.map((item, idx) => (
                      <UniversalCard
                          key={item?.downloadLink || idx}
                          subject="Documento"
                          date={item?.data || "Segreteria"}
                          title={item?.title || item?.titolo}
                          content={
                              item?.description ||
                              "Nessuna descrizione disponibile."
                          }
                          type="Documento"
                          badgeText="DOWNLOAD"
                          badgeColor="#38BDF8"
                          theme={theme}
                          onPress={() =>
                              item?.downloadLink
                                  ? open(item.downloadLink)
                                  : null
                          }
                      />
                  ))
                : !error && (
                      <Text style={styles.emptyText}>
                          Nessun documento disponibile.
                      </Text>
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
