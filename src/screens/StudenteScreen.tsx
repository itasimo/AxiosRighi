import { testi } from "../testi"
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
import { ListState, type LoadStatus } from "../components/ListState"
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
    const [status, setStatus] = useState<LoadStatus>("loading")
    const [refreshing, setRefreshing] = useState(false)
    const colors = getColors(theme)

    const loadData = useCallback(async () => {
        try {
            const next = await ApiService.getStudenteProfile()
            if (!next) throw new Error("profilo non disponibile")
            setProfile(next)
            setStatus("ok")
        } catch (e: any) {
            console.warn(e)
            setStatus((now) => (now === "ok" ? now : "error"))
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
                    {testi.studente.profilo}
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

            {!profile ? (
                <ListState
                    status={status}
                    empty=""
                    onRetry={loadData}
                    theme={theme}
                />
            ) : (
                <>
                    {card(testi.studente.anagrafica, [
                        { label: testi.comuni.nome, value: p.nome },
                        { label: testi.studente.cognome, value: p.cognome },
                        { label: testi.studente.sesso, value: p.sesso },
                        {
                            label: testi.studente.dataDiNascita,
                            value: p.dataNascita,
                        },
                        {
                            label: testi.studente.luogoDiNascita,
                            value: [p.comuneNascita, p.statoNascita]
                                .filter(Boolean)
                                .join(" - "),
                        },
                        {
                            label: testi.studente.codiceFiscale,
                            value: p.codiceFiscale,
                        },
                        {
                            label: testi.studente.cittadinanza,
                            value: p.cittadinanza,
                        },
                    ])}

                    {card(testi.studente.contatti, [
                        {
                            label: testi.studente.emailScolastica,
                            value: p.emailScolastica,
                        },
                        { label: testi.studente.emailMim, value: p.emailMIM },
                        { label: testi.studente.telefono, value: p.telefono },
                        { label: testi.studente.cellulare, value: p.cellulare },
                    ])}

                    {card(testi.studente.residenza, [
                        {
                            label: testi.studente.indirizzo,
                            value: residenza.indirizzo,
                            link: residenza.gMapsLink,
                        },
                    ])}

                    {card(testi.studente.domicilio, [
                        {
                            label: testi.studente.indirizzo,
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
