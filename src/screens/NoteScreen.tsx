import React, { useEffect, useState } from "react"
import { View, Text, StyleSheet, ScrollView } from "react-native"
import { RefreshControl } from "../components/RefreshControl"
import { ApiService } from "../services/apiService"
import { SchoolYear } from "../services/schoolYear"
import { UniversalCard } from "../components/UniversalCard"

export const NoteScreen: React.FC<{ theme?: "dark" | "light" }> = ({
    theme = "dark",
}) => {
    const [notes, setNotes] = useState<any[]>([])
    const [refreshing, setRefreshing] = useState(false)
    const [status, setStatus] = useState<"loading" | "ok" | "error">("loading")
    const isDark = theme === "dark"

    const onRefresh = async () => {
        setRefreshing(true)
        await loadData()
        setRefreshing(false)
    }

    const loadData = async () => {
        try {
            const data = await ApiService.getNote()
            setNotes(data)
            setStatus("ok")
        } catch (e) {
            setStatus("error")
            console.warn("Error loading notes:", e)
        }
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
                    Note Disciplinari
                </Text>
            </View>

            {notes.length > 0 ? (
                notes.map((item, idx) => (
                    <UniversalCard
                        theme={theme}
                        key={idx}
                        subject={
                            item.tipoNota ||
                            (item.tipo === "Classe" ? "Nota di classe" : "Nota")
                        }
                        date={item.data}
                        title={item.docente || "Docente"}
                        content={item.nota || "Nessun dettaglio."}
                        badgeText={item.tipo === "Classe" ? "CLASSE" : "NOTA"}
                        badgeColor="#DC2626"
                    />
                ))
            ) : (
                <Text style={styles.emptyText}>
                    {SchoolYear.isPast()
                        ? "Le note degli anni passati non sono disponibili."
                        : status === "loading"
                          ? "Caricamento..."
                          : status === "error"
                            ? "Impossibile caricare i dati. Trascina in basso per riprovare."
                            : "Nessuna nota disciplinare presente. Ottimo lavoro!"}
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
    textLight: { color: "#FFFFFF" },
    textDark: { color: "#111827" },
})
