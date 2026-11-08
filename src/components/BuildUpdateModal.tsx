import React from "react"
import {
    Modal,
    View,
    Text,
    TouchableOpacity,
    StyleSheet,
    ActivityIndicator,
    ScrollView,
} from "react-native"
import { getColors, ThemeMode } from "../constants/colors"
import type { BuildUpdateInfo } from "../services/buildUpdate"

interface BuildUpdateModalProps {
    visible: boolean
    info: BuildUpdateInfo | null
    installing: boolean
    /** Download progress 0..1 while installing (null = unknown). */
    progress?: number | null
    error: string | null
    theme?: ThemeMode
    onInstall: () => void
    onSkipVersion: () => void
    onLater: () => void
}

export const BuildUpdateModal: React.FC<BuildUpdateModalProps> = ({
    visible,
    info,
    installing,
    progress = null,
    error,
    theme = "dark",
    onInstall,
    onSkipVersion,
    onLater,
}) => {
    const colors = getColors(theme)
    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            onRequestClose={onLater}
        >
            <View style={styles.overlay}>
                <View
                    style={[
                        styles.card,
                        {
                            backgroundColor: colors.card,
                            borderColor: colors.border,
                        },
                    ]}
                >
                    <Text style={[styles.title, { color: colors.textPrimary }]}>
                        Nuova versione disponibile
                    </Text>
                    <Text
                        style={[
                            styles.subtitle,
                            { color: colors.textSecondary },
                        ]}
                    >
                        {info
                            ? "Installata " +
                              info.currentVersion +
                              " → disponibile " +
                              info.latestVersion +
                              (info.channel === "preview" ? " (preview)" : "")
                            : ""}
                    </Text>
                    {info && info.releaseNotes ? (
                        <ScrollView style={styles.notes}>
                            <Text
                                style={[
                                    styles.notesText,
                                    { color: colors.textSecondary },
                                ]}
                            >
                                {info.releaseNotes}
                            </Text>
                        </ScrollView>
                    ) : null}
                    {error ? <Text style={styles.error}>{error}</Text> : null}
                    <TouchableOpacity
                        style={[
                            styles.primary,
                            { backgroundColor: colors.accent },
                            installing && styles.disabled,
                        ]}
                        onPress={onInstall}
                        disabled={installing}
                        accessibilityRole="button"
                    >
                        {installing ? (
                            <View style={styles.progressRow}>
                                <ActivityIndicator color="#FFFFFF" />
                                <Text style={styles.primaryText}>
                                    {progress != null && progress < 1
                                        ? "  Download " +
                                          Math.round(progress * 100) +
                                          "%"
                                        : "  Avvio installazione..."}
                                </Text>
                            </View>
                        ) : (
                            <Text style={styles.primaryText}>
                                Installa aggiornamento
                            </Text>
                        )}
                    </TouchableOpacity>
                    {installing && progress != null && progress < 1 ? (
                        <View
                            style={[
                                styles.progressTrack,
                                { backgroundColor: colors.border },
                            ]}
                        >
                            <View
                                style={[
                                    styles.progressFill,
                                    {
                                        backgroundColor: colors.accent,
                                        width: `${Math.round(progress * 100)}%`,
                                    },
                                ]}
                            />
                        </View>
                    ) : null}
                    {info && !info.mandatory ? (
                        <TouchableOpacity
                            style={[
                                styles.secondary,
                                { borderColor: colors.border },
                            ]}
                            onPress={onSkipVersion}
                            disabled={installing}
                            accessibilityRole="button"
                        >
                            <Text
                                style={[
                                    styles.secondaryText,
                                    { color: colors.textPrimary },
                                ]}
                            >
                                Salta questa versione
                            </Text>
                        </TouchableOpacity>
                    ) : null}
                    <TouchableOpacity
                        onPress={onLater}
                        disabled={installing}
                        accessibilityRole="button"
                    >
                        <Text
                            style={[
                                styles.later,
                                { color: colors.textSecondary },
                            ]}
                        >
                            Piu tardi
                        </Text>
                    </TouchableOpacity>
                </View>
            </View>
        </Modal>
    )
}

const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        backgroundColor: "rgba(0,0,0,0.75)",
        justifyContent: "center",
        padding: 24,
    },
    card: { borderRadius: 16, borderWidth: 1, padding: 20 },
    title: { fontSize: 18, fontWeight: "bold", marginBottom: 4 },
    subtitle: { fontSize: 12, marginBottom: 12 },
    notes: { maxHeight: 160, marginBottom: 12 },
    notesText: { fontSize: 12, lineHeight: 18 },
    error: { color: "#EF4444", fontSize: 12, marginBottom: 10 },
    primary: {
        borderRadius: 10,
        paddingVertical: 14,
        alignItems: "center",
        marginBottom: 8,
    },
    primaryText: { color: "#FFFFFF", fontWeight: "bold", fontSize: 15 },
    disabled: { opacity: 0.6 },
    progressRow: { flexDirection: "row", alignItems: "center" },
    progressTrack: {
        height: 4,
        borderRadius: 2,
        overflow: "hidden",
        marginBottom: 10,
    },
    progressFill: { height: 4, borderRadius: 2 },
    secondary: {
        borderRadius: 10,
        borderWidth: 1,
        paddingVertical: 12,
        alignItems: "center",
        marginBottom: 8,
    },
    secondaryText: { fontSize: 14, fontWeight: "600" },
    later: { textAlign: "center", fontSize: 13, paddingVertical: 8 },
})
