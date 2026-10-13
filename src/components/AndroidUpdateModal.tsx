// AndroidUpdateModal.tsx
// Standalone-Android update UI. Rendered ONLY when isAndroidNative and a
// newer APK is available. All native work is delegated to updateChecker.ts
// (dynamic imports), so importing this component is safe on every platform.
import React, { useState } from "react"
import {
    ActivityIndicator,
    Modal,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from "react-native"
import { isAndroidNative } from "../utils/platformEnv"
import {
    downloadAndInstallApk,
    requestInstallPermission,
    type UpdateInfo,
} from "../services/updateChecker"

interface AndroidUpdateModalProps {
    visible: boolean
    update: UpdateInfo | null
    theme?: "dark" | "light"
    onDismiss?: () => void
}

export const AndroidUpdateModal: React.FC<AndroidUpdateModalProps> = ({
    visible,
    update,
    theme = "dark",
    onDismiss,
}) => {
    const [phase, setPhase] = useState<
        "idle" | "downloading" | "installing" | "error"
    >("idle")
    const [ratio, setRatio] = useState(0)
    const [error, setError] = useState<string | null>(null)

    if (!isAndroidNative) return null
    if (!update) return null

    const isDark = theme === "dark"
    const palette = isDark
        ? {
              card: "#121212",
              border: "#262626",
              text: "#FFFFFF",
              sub: "#9CA3AF",
          }
        : {
              card: "#FFFFFF",
              border: "#E5E7EB",
              text: "#111827",
              sub: "#6B7280",
          }

    const handleUpdate = async () => {
        try {
            setError(null)
            setPhase("downloading")
            setRatio(0)
            await requestInstallPermission()
            await downloadAndInstallApk(update.apkUrl, (p) => setRatio(p.ratio))
            setPhase("installing")
        } catch (e: any) {
            setPhase("error")
            setError(e?.message ?? "Download non riuscito.")
        }
    }

    const busy = phase === "downloading" || phase === "installing"
    const percent = Math.round(ratio * 100)

    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            onRequestClose={busy ? undefined : onDismiss}
        >
            <View style={styles.overlay}>
                <View
                    style={[
                        styles.card,
                        {
                            backgroundColor: palette.card,
                            borderColor: palette.border,
                        },
                    ]}
                >
                    <Text style={[styles.title, { color: palette.text }]}>
                        Aggiornamento disponibile
                    </Text>
                    <Text style={[styles.version, { color: palette.sub }]}>
                        Nuova versione: {update.latestVersion}
                    </Text>

                    {!!update.releaseNotes && (
                        <View
                            style={[
                                styles.notesBox,
                                {
                                    borderColor: palette.border,
                                    backgroundColor: isDark
                                        ? "#0F172A"
                                        : "#F9FAFB",
                                },
                            ]}
                        >
                            <Text
                                style={[
                                    styles.notesTitle,
                                    { color: palette.text },
                                ]}
                            >
                                Novita
                            </Text>
                            <Text
                                style={[
                                    styles.notesText,
                                    { color: palette.sub },
                                ]}
                            >
                                {update.releaseNotes}
                            </Text>
                        </View>
                    )}

                    {phase === "downloading" && (
                        <View style={styles.progressWrap}>
                            <View
                                style={[
                                    styles.progressTrack,
                                    { backgroundColor: palette.border },
                                ]}
                            >
                                <View
                                    style={[
                                        styles.progressFill,
                                        { width: (percent + "%") as any },
                                    ]}
                                />
                            </View>
                            <Text
                                style={[
                                    styles.progressLabel,
                                    { color: palette.sub },
                                ]}
                            >
                                Download... {percent}%
                            </Text>
                        </View>
                    )}

                    {phase === "installing" && (
                        <View style={styles.centered}>
                            <ActivityIndicator color="#3B82F6" />
                            <Text
                                style={[
                                    styles.progressLabel,
                                    { color: palette.sub },
                                ]}
                            >
                                Avvio del programma di installazione...
                            </Text>
                        </View>
                    )}

                    {phase === "error" && !!error && (
                        <Text style={styles.errorText}>{error}</Text>
                    )}

                    <View style={styles.actions}>
                        {!busy && (
                            <TouchableOpacity
                                style={[
                                    styles.btn,
                                    styles.btnGhost,
                                    { borderColor: palette.border },
                                ]}
                                onPress={onDismiss}
                            >
                                <Text
                                    style={[
                                        styles.btnText,
                                        { color: palette.text },
                                    ]}
                                >
                                    Piu tardi
                                </Text>
                            </TouchableOpacity>
                        )}
                        <TouchableOpacity
                            style={[
                                styles.btn,
                                styles.btnPrimary,
                                busy && styles.btnDisabled,
                            ]}
                            onPress={handleUpdate}
                            disabled={busy}
                        >
                            <Text
                                style={[styles.btnText, { color: "#FFFFFF" }]}
                            >
                                {phase === "error" ? "Riprova" : "Aggiorna ora"}
                            </Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </View>
        </Modal>
    )
}

const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        backgroundColor: "rgba(0,0,0,0.85)",
        justifyContent: "center",
        alignItems: "center",
        padding: 20,
    },
    card: {
        width: "100%",
        maxWidth: 400,
        borderRadius: 20,
        borderWidth: 1,
        padding: 22,
    },
    title: { fontSize: 18, fontWeight: "bold", textAlign: "center" },
    version: { fontSize: 13, textAlign: "center", marginTop: 6 },
    notesBox: { marginTop: 16, borderWidth: 1, borderRadius: 12, padding: 12 },
    notesTitle: { fontSize: 13, fontWeight: "700", marginBottom: 6 },
    notesText: { fontSize: 13, lineHeight: 19 },
    progressWrap: { marginTop: 18 },
    progressTrack: { height: 8, borderRadius: 4, overflow: "hidden" },
    progressFill: { height: 8, backgroundColor: "#3B82F6" },
    progressLabel: { fontSize: 12, marginTop: 8, textAlign: "center" },
    centered: { marginTop: 18, alignItems: "center" },
    errorText: {
        color: "#EF4444",
        fontSize: 13,
        marginTop: 14,
        textAlign: "center",
    },
    actions: {
        flexDirection: "row",
        justifyContent: "space-between",
        marginTop: 22,
        gap: 10,
    },
    btn: {
        flex: 1,
        paddingVertical: 13,
        borderRadius: 12,
        alignItems: "center",
    },
    btnGhost: { borderWidth: 1 },
    btnPrimary: { backgroundColor: "#3B82F6" },
    btnDisabled: { opacity: 0.6 },
    btnText: { fontSize: 15, fontWeight: "700" },
})

export default AndroidUpdateModal
