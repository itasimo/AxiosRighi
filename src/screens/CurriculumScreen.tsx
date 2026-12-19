import React, { useCallback, useEffect, useState } from "react"
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    ActivityIndicator,
} from "react-native"
import { RefreshControl } from "../components/RefreshControl"
import { SkeletonList } from "../components/ui"

const NL = String.fromCharCode(10)
import { ApiService } from "../services/apiService"
import { UniversalCard } from "../components/UniversalCard"
import { getColors, ThemeMode } from "../constants/colors"

const decode = (s?: string): string => {
    if (!s) return ""
    return String(s)
        .replace(/&agrave;/gi, "à")
        .replace(/&egrave;/gi, "è")
        .replace(/&eacute;/gi, "é")
        .replace(/&igrave;/gi, "ì")
        .replace(/&ograve;/gi, "ò")
        .replace(/&ugrave;/gi, "ù")
        .replace(/&nbsp;/gi, " ")
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&amp;/gi, "&")
}

const yearLabel = (item: any): string => {
    const a = Array.isArray(item?.annoScolastico) ? item.annoScolastico : null
    if (a && a.length >= 2) return a[0] + "/" + a[1]
    if (item?.annoScolastico) return String(item.annoScolastico)
    return "Anno scolastico"
}

const startYear = (item: any): number => {
    const a = Array.isArray(item?.annoScolastico) ? item.annoScolastico : null
    const raw = a && a.length ? a[0] : item?.annoScolastico
    const n = parseInt(String(raw || "").slice(0, 4), 10)
    return isNaN(n) ? 0 : n
}

export const CurriculumScreen: React.FC<{ theme?: ThemeMode }> = ({
    theme = "dark",
}) => {
    const [data, setData] = useState<any[]>(
        () => ApiService.peek("curriculum") ?? [],
    )
    const [loading, setLoading] = useState(() => !ApiService.peek("curriculum"))
    const [refreshing, setRefreshing] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const colors = getColors(theme)

    const loadData = useCallback(async () => {
        try {
            setError(null)
            setData(await ApiService.getCurriculum())
        } catch (e: any) {
            console.warn(e)
            setError("Impossibile caricare il curriculum.")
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

    const sorted = [...data].sort((a, b) => startYear(b) - startYear(a))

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
                    Curriculum
                </Text>
                <Text
                    style={[styles.subtitle, { color: colors.textSecondary }]}
                >
                    Percorso scolastico, esiti e crediti formativi
                </Text>
            </View>

            {loading ? (
                <SkeletonList
                    theme={theme}
                    count={4}
                    style={{ paddingHorizontal: 0 }}
                />
            ) : error ? (
                <Text
                    style={[styles.emptyText, { color: colors.textSecondary }]}
                >
                    {error}
                </Text>
            ) : sorted.length === 0 ? (
                <Text
                    style={[styles.emptyText, { color: colors.textSecondary }]}
                >
                    Nessuna informazione sul curriculum disponibile.
                </Text>
            ) : (
                sorted.map((item, idx) => {
                    const esito = decode(item?.esito)
                    const creditiForm = decode(
                        item?.creditiFormativi || item?.crediti || "",
                    )
                    const creditoScol =
                        item?.creditoScolastico ?? item?.creditiScolastici
                    const lines: string[] = []
                    if (item?.indirizzo) lines.push(decode(item.indirizzo))
                    if (item?.scuola)
                        lines.push("Scuola: " + decode(item.scuola))
                    if (creditiForm)
                        lines.push("Crediti formativi: " + creditiForm)
                    const ammesso =
                        /AMMESS/i.test(esito) &&
                        !/NON AMMESS|RESPINTO|BOCCIAT/i.test(esito)
                    const nonAmmesso = /NON AMMESS|RESPINTO|BOCCIAT/i.test(
                        esito,
                    )
                    let badgeText: string | undefined = undefined
                    let badgeColor = "#38BDF8"
                    if (esito) {
                        badgeText = ammesso
                            ? "AMMESSO"
                            : nonAmmesso
                              ? "NON AMMESSO"
                              : esito.toUpperCase().slice(0, 24)
                        badgeColor = ammesso
                            ? "#10B981"
                            : nonAmmesso
                              ? "#EF4444"
                              : "#38BDF8"
                    }
                    const credits =
                        creditoScol != null && creditoScol !== ""
                            ? String(creditoScol)
                            : null
                    return (
                        <UniversalCard
                            key={
                                (item?.codiceMeccanografico || "curr") +
                                "-" +
                                idx
                            }
                            subject={
                                "Classe " +
                                (item?.classe || "?") +
                                (item?.sezione ? " " + item.sezione : "")
                            }
                            date={yearLabel(item)}
                            content={lines.join(NL)}
                            badgeText={badgeText}
                            badgeColor={badgeColor}
                            badgeRightText={
                                credits ? "Crediti: " + credits : undefined
                            }
                            badgeRightColor="#38BDF8"
                            theme={theme}
                        />
                    )
                })
            )}
        </ScrollView>
    )
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    header: { padding: 20, paddingBottom: 8 },
    title: { fontSize: 22, fontWeight: "bold" },
    subtitle: { fontSize: 13, marginTop: 4 },
    loader: { marginTop: 40 },
    emptyText: { padding: 20, fontStyle: "italic", textAlign: "center" },
})
