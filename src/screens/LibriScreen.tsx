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
} from "react-native"
import { RefreshControl } from "../components/RefreshControl"
import { setStringAsync } from "expo-clipboard"
import { toast } from "../components/ui"
import { ApiService } from "../services/apiService"
import { ListState, type LoadStatus } from "../components/ListState"
import { UniversalCard } from "../components/UniversalCard"
import { getColors } from "../constants/colors"

export const LibriScreen: React.FC<{ theme?: "dark" | "light" }> = ({
    theme = "dark",
}) => {
    const [books, setBooks] = useState<any[]>(
        () => ApiService.peek("libri") ?? [],
    )
    const [refreshing, setRefreshing] = useState(false)
    const [status, setStatus] = useState<LoadStatus>(() =>
        ApiService.peek("libri") ? "ok" : "loading",
    )
    const isDark = theme === "dark"
    const colors = getColors(theme)

    const loadData = async () => {
        try {
            const res = await ApiService.getLibri()
            setBooks(Array.isArray(res) ? res : [])
            setStatus("ok")
        } catch (e) {
            console.warn("Error loading Libri:", e)
            setStatus((now) => (now === "ok" ? now : "error"))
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

    const handleCopy = async (label: string, text: any) => {
        const value = String(text ?? "").trim()
        if (!value) {
            toast.error(riempi(testi.libri.nessunValoreDaCopiarePer, { label }))
            return
        }
        try {
            await setStringAsync(value)
            toast.success(riempi(testi.libri.copiatoNegliAppunti, { label }))
        } catch (e) {
            console.warn("Copy failed:", e)
            toast.error(riempi(testi.libri.impossibileCopiare, { label }))
        }
    }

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
                    {testi.comuni.libriDiTesto}
                </Text>
            </View>

            {books.length > 0 ? (
                books.map((item, idx) => {
                    const daAcquistare = item?.daAcquistare === "SI"
                    return (
                        <View key={item?.isbn || idx}>
                            <UniversalCard
                                subject={item?.materia || testi.libri.libro}
                                date={
                                    item?.isbn
                                        ? riempi(testi.libri.isbn, {
                                              isbn: item.isbn,
                                          })
                                        : ""
                                }
                                title={item?.titolo}
                                content={[
                                    item?.autore &&
                                        riempi(testi.libri.autore, {
                                            autore: item.autore,
                                        }),
                                    item?.editore &&
                                        riempi(testi.libri.editore, {
                                            editore: item.editore,
                                        }),
                                    item?.prezzo &&
                                        riempi(testi.libri.prezzo, {
                                            prezzo: item.prezzo,
                                        }),
                                ]
                                    .filter(Boolean)
                                    .join(" | ")}
                                type="Libro"
                                badgeText={
                                    daAcquistare
                                        ? testi.libri.daAcquistare
                                        : testi.libri.nonDaAcquistare
                                }
                                badgeColor={
                                    daAcquistare ? "#D97706" : "#10B981"
                                }
                                theme={theme}
                            />
                            <View style={styles.actionRow}>
                                <TouchableOpacity
                                    style={[
                                        styles.smallBtn,
                                        isDark
                                            ? styles.darkCard
                                            : styles.lightCard,
                                    ]}
                                    onPress={() =>
                                        handleCopy(
                                            testi.libri.isbn2,
                                            item?.isbn,
                                        )
                                    }
                                >
                                    <Text
                                        style={[
                                            styles.smallBtnText,
                                            isDark
                                                ? styles.textLight
                                                : styles.textDark,
                                        ]}
                                    >
                                        <AppIcon
                                            name="clipboard"
                                            size={14}
                                            color={
                                                isDark ? "#FFFFFF" : "#111827"
                                            }
                                        />{" "}
                                        {testi.libri.copiaIsbn}
                                    </Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[
                                        styles.smallBtn,
                                        isDark
                                            ? styles.darkCard
                                            : styles.lightCard,
                                    ]}
                                    onPress={() =>
                                        handleCopy(
                                            testi.libri.titolo,
                                            item?.titolo,
                                        )
                                    }
                                >
                                    <Text
                                        style={[
                                            styles.smallBtnText,
                                            isDark
                                                ? styles.textLight
                                                : styles.textDark,
                                        ]}
                                    >
                                        <AppIcon
                                            name="clipboard"
                                            size={14}
                                            color={
                                                isDark ? "#FFFFFF" : "#111827"
                                            }
                                        />{" "}
                                        {testi.libri.copiaTitolo}
                                    </Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[
                                        styles.smallBtn,
                                        {
                                            backgroundColor: colors.accent,
                                            borderColor: colors.accent,
                                        },
                                    ]}
                                    onPress={() =>
                                        Linking.openURL(
                                            "https://www.google.com/search?q=" +
                                                encodeURIComponent(
                                                    `${item?.titolo || ""} libro isbn ${item?.isbn || ""}`,
                                                ),
                                        )
                                    }
                                >
                                    <Text style={styles.primaryBtnText}>
                                        <AppIcon
                                            name="globe"
                                            size={14}
                                            color="#FFFFFF"
                                        />{" "}
                                        {testi.libri.cerca}
                                    </Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    )
                })
            ) : (
                <ListState
                    status={status}
                    empty={testi.libri.nessunLibroDiTestoTrovato}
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
    actionRow: {
        flexDirection: "row",
        justifyContent: "space-between",
        paddingHorizontal: 16,
        marginBottom: 16,
        gap: 8,
    },
    smallBtn: {
        flex: 1,
        paddingVertical: 8,
        borderRadius: 8,
        borderWidth: 1,
        alignItems: "center",
    },
    primaryBtn: { backgroundColor: "#0284C7", borderColor: "#0284C7" },
    smallBtnText: { fontSize: 11, fontWeight: "bold" },
    primaryBtnText: { fontSize: 11, fontWeight: "bold", color: "#FFF" },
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
    darkCard: { backgroundColor: "#121212", borderColor: "#262626" },
    lightCard: { backgroundColor: "#F9FAFB", borderColor: "#E5E7EB" },
})
