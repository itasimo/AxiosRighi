import React, { useCallback, useEffect, useState } from "react"
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    ActivityIndicator,
    TouchableOpacity,
    Linking,
} from "react-native"
import { RefreshControl } from "../components/RefreshControl"
import { SkeletonList } from "../components/ui"
import { ApiService } from "../services/apiService"
import { getColors, ThemeMode } from "../constants/colors"

interface Row {
    label: string
    value?: string | null
    link?: string | null
}

export const StudenteScreen: React.FC<{ theme?: ThemeMode }> = ({
    theme = "dark",
}) => {
    const [profile, setProfile] = useState<any>(null)
    const [loading, setLoading] = useState(true)
    const [refreshing, setRefreshing] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const colors = getColors(theme)

    const loadData = useCallback(async () => {
        try {
            setError(null)
            setProfile(await ApiService.getStudenteProfile())
        } catch (e: any) {
            console.warn(e)
            setError("Impossibile caricare il profilo studente.")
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

    const openLink = (url?: string | null) => {
        if (!url) return
        Linking.openURL(url).catch((e) => console.warn("link:", e))
    }

    const card = (title: string, rows: Row[]) => {
        const visible = rows.filter((r) => r.value)
        if (visible.length === 0) return null
        return (
            <View
                style={[
                    styles.card,
                    {
                        backgroundColor: colors.card,
                        borderColor: colors.border,
                    },
                ]}
            >
                <Text
                    style={[styles.cardTitle, { color: colors.textSecondary }]}
                >
                    {title}
                </Text>
                {visible.map((r, i) => (
                    <View key={i} style={styles.row}>
                        <Text
                            style={[
                                styles.rowLabel,
                                { color: colors.textSecondary },
                            ]}
                        >
                            {r.label}
                        </Text>
                        {r.link ? (
                            <TouchableOpacity
                                onPress={() => openLink(r.link)}
                                style={{ flex: 1 }}
                            >
                                <Text
                                    style={[
                                        styles.rowValue,
                                        { color: colors.tint },
                                    ]}
                                    numberOfLines={3}
                                >
                                    {r.value}
                                </Text>
                            </TouchableOpacity>
                        ) : (
                            <Text
                                style={[
                                    styles.rowValue,
                                    { color: colors.textPrimary },
                                ]}
                                numberOfLines={3}
                            >
                                {r.value}
                            </Text>
                        )}
                    </View>
                ))}
            </View>
        )
    }

    const p = profile || {}
    const fullName = [p.nome, p.cognome].filter(Boolean).join(" ")
    const residenza = p.residenza || {}
    const domicilio = p.domicilio || {}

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
                    Profilo Studente
                </Text>
                {fullName ? (
                    <Text
                        style={[
                            styles.subtitle,
                            { color: colors.textSecondary },
                        ]}
                    >
                        {fullName}
                    </Text>
                ) : null}
            </View>

            {loading ? (
                <SkeletonList
                    theme={theme}
                    count={4}
                    style={{ paddingHorizontal: 0 }}
                />
            ) : error && !profile ? (
                <Text style={[styles.empty, { color: colors.textSecondary }]}>
                    {error}
                </Text>
            ) : (
                <>
                    {card("Anagrafica", [
                        { label: "Nome", value: p.nome },
                        { label: "Cognome", value: p.cognome },
                        { label: "Sesso", value: p.sesso },
                        { label: "Data di nascita", value: p.dataNascita },
                        {
                            label: "Luogo di nascita",
                            value: [p.comuneNascita, p.statoNascita]
                                .filter(Boolean)
                                .join(" - "),
                        },
                        { label: "Codice fiscale", value: p.codiceFiscale },
                        { label: "Cittadinanza", value: p.cittadinanza },
                    ])}

                    {card("Scuola", [
                        { label: "Codice alunno", value: p.codiceAlunno },
                        { label: "Codice SIDI", value: p.codiceSIDI },
                        { label: "ID alunno", value: p.idAlunno },
                    ])}

                    {card("Contatti", [
                        { label: "Email scolastica", value: p.emailScolastica },
                        { label: "Email MIM", value: p.emailMIM },
                        { label: "Telefono", value: p.telefono },
                        { label: "Cellulare", value: p.cellulare },
                    ])}

                    {card("Residenza", [
                        {
                            label: "Indirizzo",
                            value: residenza.indirizzo,
                            link: residenza.gMapsLink,
                        },
                    ])}

                    {card("Domicilio", [
                        {
                            label: "Indirizzo",
                            value: domicilio.indirizzo,
                            link: domicilio.gMapsLink,
                        },
                    ])}
                </>
            )}
        </ScrollView>
    )
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    header: { padding: 20, paddingBottom: 6 },
    title: { fontSize: 22, fontWeight: "bold" },
    subtitle: { fontSize: 14, marginTop: 4, fontWeight: "600" },
    loader: { marginTop: 40 },
    empty: { padding: 20, fontStyle: "italic", textAlign: "center" },
    card: {
        borderRadius: 12,
        borderWidth: 1,
        padding: 16,
        marginVertical: 6,
        marginHorizontal: 16,
    },
    cardTitle: {
        fontSize: 12,
        fontWeight: "800",
        letterSpacing: 1,
        textTransform: "uppercase",
        marginBottom: 10,
    },
    row: { flexDirection: "row", alignItems: "flex-start", marginBottom: 8 },
    rowLabel: { fontSize: 13, width: 130 },
    rowValue: { fontSize: 14, flex: 1, fontWeight: "500" },
})
