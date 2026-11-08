import React, { useCallback, useEffect, useState } from "react"
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    RefreshControl,
    ActivityIndicator,
} from "react-native"
import { SkeletonList } from "../components/ui"
import { ApiService } from "../services/apiService"
import { UniversalCard } from "../components/UniversalCard"
import { getColors, ThemeMode } from "../constants/colors"

const parseDay = (value?: string): number => {
    if (!value) return 0
    const parts = value.split("/")
    if (parts.length === 3) {
        return new Date(
            parseInt(parts[2]),
            parseInt(parts[1]) - 1,
            parseInt(parts[0]),
        ).getTime()
    }
    const parsed = new Date(value).getTime()
    return isNaN(parsed) ? 0 : parsed
}

export const ArgomentiScreen: React.FC<{ theme?: ThemeMode }> = ({
    theme = "dark",
}) => {
    const [data, setData] = useState<any[]>([])
    const [loading, setLoading] = useState(true)
    const [refreshing, setRefreshing] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const colors = getColors(theme)

    const loadData = useCallback(async () => {
        try {
            setError(null)
            setData(await ApiService.getArgomenti())
        } catch (e: any) {
            console.warn(e)
            setError("Impossibile caricare gli argomenti.")
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        loadData()
    }, [loadData])

    const onRefresh = async () => {
        setRefreshing(true)
        await loadData()
        setRefreshing(false)
    }

    const groups: { giorno: string; items: any[] }[] = []
    for (const item of data) {
        const g = item?.giorno || ""
        const existing = groups.find((x) => x.giorno === g)
        if (existing) existing.items.push(item)
        else groups.push({ giorno: g, items: [item] })
    }
    groups.sort((a, b) => parseDay(b.giorno) - parseDay(a.giorno))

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
                    Argomenti
                </Text>
            </View>

            {loading ? (
                <SkeletonList
                    theme={theme}
                    count={4}
                    style={{ paddingHorizontal: 0 }}
                />
            ) : error ? (
                <Text style={[styles.empty, { color: colors.danger }]}>
                    {error}
                </Text>
            ) : groups.length === 0 ? (
                <Text style={[styles.empty, { color: colors.textSecondary }]}>
                    Nessun argomento registrato.
                </Text>
            ) : (
                groups.map((group) => (
                    <View key={group.giorno}>
                        <Text
                            style={[
                                styles.dayLabel,
                                { color: colors.textPrimary },
                            ]}
                        >
                            {group.giorno}
                        </Text>
                        {group.items.map((item: any, idx: number) => {
                            const ore = Array.isArray(item?.ore)
                                ? item.ore.filter((o: any) =>
                                      String(o || "").trim(),
                                  )
                                : []
                            return (
                                <UniversalCard
                                    key={(item?.id || "arg") + "-" + idx}
                                    subject={item?.materia || "Materia"}
                                    date={
                                        ore.length
                                            ? "Ora " + ore.join(", ")
                                            : ""
                                    }
                                    content={
                                        item?.argomento ||
                                        "Nessun argomento indicato."
                                    }
                                    type={item?.materia}
                                    theme={theme}
                                />
                            )
                        })}
                    </View>
                ))
            )}
        </ScrollView>
    )
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    header: { padding: 20, paddingBottom: 6 },
    title: { fontSize: 22, fontWeight: "bold" },
    loader: { marginTop: 40 },
    empty: { padding: 20, fontStyle: "italic", textAlign: "center" },
    dayLabel: {
        fontSize: 18,
        fontWeight: "800",
        paddingHorizontal: 20,
        marginTop: 18,
        marginBottom: 4,
    },
})
