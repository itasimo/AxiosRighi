import { testi } from "../testi"
import React, { useEffect, useState } from "react"
import { View, Text, StyleSheet, ScrollView } from "react-native"
import { RefreshControl } from "../components/RefreshControl"
import { ApiService } from "../services/apiService"
import { SchoolYear } from "../services/schoolYear"
import { ListState, type LoadStatus } from "../components/ListState"
import { UniversalCard } from "../components/UniversalCard"

export const NoteScreen: React.FC<{ theme?: "dark" | "light" }> = ({
    theme = "dark",
}) => {
    "use memo"
    const [notes, setNotes] = useState<any[]>([])
    const [refreshing, setRefreshing] = useState(false)
    const [status, setStatus] = useState<LoadStatus>("loading")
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
                    {testi.comuni.noteDisciplinari}
                </Text>
            </View>

            {notes.length > 0 ? (
                notes.map((item, idx) => (
                    <UniversalCard
                        theme={theme}
                        key={idx}
                        subject={
                            item.tipoNota ||
                            (item.tipo === "Classe"
                                ? testi.note.notaDiClasse
                                : testi.comuni.nota)
                        }
                        date={item.data}
                        title={item.docente || testi.comuni.docente}
                        content={item.nota || testi.note.nessunDettaglio}
                        // Senza un tipo suo, classe o personale e' gia' nel titolo.
                        badgeText={
                            !item.tipoNota
                                ? undefined
                                : item.tipo === "Classe"
                                  ? testi.note.classe
                                  : testi.note.nota
                        }
                        badgeColor="#DC2626"
                    />
                ))
            ) : (
                <ListState
                    status={status}
                    empty={
                        SchoolYear.isPast()
                            ? testi.note.nessunaNotaDisciplinareInQuesto
                            : testi.note.nessunaNotaDisciplinareOttimoLavoro
                    }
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
    textLight: { color: "#FFFFFF" },
    textDark: { color: "#111827" },
})
