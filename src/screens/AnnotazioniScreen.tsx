import React, { useEffect, useState } from "react"
import { View, Text, StyleSheet, ScrollView } from "react-native"
import { RefreshControl } from "../components/RefreshControl"
import { ApiService } from "../services/apiService"
import { SchoolYear } from "../services/schoolYear"
import { UniversalCard } from "../components/UniversalCard"

const parseDate = (value: any): number | null => {
    const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(
        String(value ?? "").trim(),
    )
    if (!match) return null
    return Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1]))
}

const sortByNewestFirst = (items: any[]) =>
    [...items].sort((a, b) => {
        const left = parseDate(a?.data ?? a?.date)
        const right = parseDate(b?.data ?? b?.date)
        if (left === null && right === null) return 0
        if (left === null) return 1
        if (right === null) return -1
        return right - left
    })

export const AnnotazioniScreen: React.FC<{ theme?: "dark" | "light" }> = ({
    theme = "dark",
}) => {
    const [annotations, setAnnotations] = useState<any[]>([])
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
            const data = await ApiService.getAnnotazioni()
            setAnnotations(sortByNewestFirst(Array.isArray(data) ? data : []))
            setStatus("ok")
        } catch (e) {
            setStatus("error")
            console.warn("Error loading annotations:", e)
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
                    Annotazioni
                </Text>
            </View>

            {annotations.length > 0 ? (
                annotations.map((item, idx) => {
                    const desc =
                        item.annotazione ||
                        item.descrizione ||
                        item.testo ||
                        item.commento ||
                        item.nota ||
                        (typeof item === "string" ? item : JSON.stringify(item))
                    return (
                        <UniversalCard
                            theme={theme}
                            key={idx}
                            subject={
                                item.materia || item.subject || "Annotazione"
                            }
                            date={item.data || item.date}
                            title={item.autore || item.docente || "Docente"}
                            content={desc}
                        />
                    )
                })
            ) : (
                <Text style={styles.emptyText}>
                    {SchoolYear.isPast()
                        ? "Le annotazioni degli anni passati non sono disponibili."
                        : status === "loading"
                          ? "Caricamento..."
                          : status === "error"
                            ? "Impossibile caricare i dati. Trascina in basso per riprovare."
                            : "Nessuna annotazione presente."}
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
