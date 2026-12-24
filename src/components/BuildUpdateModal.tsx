// Nuovo APK disponibile. Android puo' bloccare o annullare l'installazione
// senza dire nulla all'app: se si torna qui, l'app e' ancora quella vecchia,
// quindi la finestra resta aperta con le istruzioni.
import { riempi, testi } from "../testi"
import React, { useEffect, useState } from "react"
import {
    ActivityIndicator,
    AppState,
    Linking,
    Modal,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from "react-native"
import { getColors, type ThemeMode } from "../constants/colors"
import { useHoldApp } from "../services/appBusy"
import {
    BuildUpdateService,
    type BuildUpdateInfo,
} from "../services/buildUpdate"
import { friendlyError } from "../utils/errors"
import { INSTALL_PAGE_URL } from "../constants/updateConfig"

let show: ((info: BuildUpdateInfo) => void) | null = null

/** Propone l'aggiornamento (controllo chiesto da Impostazioni). */
export const showBuildUpdate = (info: BuildUpdateInfo) => show?.(info)

const HELP = [
    testi.buildUpdateModal.seChiedeDiAutorizzareL,
    testi.buildUpdateModal.seComparePlayProtectTocca,
    testi.buildUpdateModal.toccaAggiornaITuoiDati,
]

export const BuildUpdateHost: React.FC<{ theme: ThemeMode }> = ({ theme }) => {
    const colors = getColors(theme)
    const [info, setInfo] = useState<BuildUpdateInfo | null>(null)
    const [installing, setInstalling] = useState(false)
    const [progress, setProgress] = useState<number | null>(null)
    const [error, setError] = useState<string | null>(null)
    /** Tornati dall'installazione con l'app ancora vecchia. */
    const [returned, setReturned] = useState(false)
    useHoldApp(!!info)

    useEffect(() => {
        show = (next) => {
            setError(null)
            setReturned(false)
            setInfo(next)
        }
        if (!BuildUpdateService.isAvailable()) return
        const check = async () => {
            const found = await BuildUpdateService.checkOnLaunch()
            if (found) setInfo((now) => now ?? found)
        }
        check()
        const sub = AppState.addEventListener("change", (state) => {
            if (state === "active") check()
        })
        return () => {
            show = null
            sub.remove()
        }
    }, [])

    if (!info) return null

    const install = async () => {
        setError(null)
        setInstalling(true)
        setProgress(0)
        try {
            await BuildUpdateService.install(info, setProgress)
            setReturned(true)
        } catch (e) {
            setError(
                friendlyError(
                    e,
                    testi.buildUpdateModal.lInstallazioneNonEPartita,
                ),
            )
        } finally {
            setInstalling(false)
            setProgress(null)
        }
    }
    const later = () => {
        if (installing || info.mandatory) return
        BuildUpdateService.later()
        setInfo(null)
    }
    const skip = async () => {
        await BuildUpdateService.skipVersion(info.latestVersion)
        setInfo(null)
    }
    const downloading = progress !== null && progress < 1
    const secondary = { color: colors.textSecondary }

    return (
        <Modal visible transparent animationType="fade" onRequestClose={later}>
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
                        {returned
                            ? testi.buildUpdateModal.aggiornamentoNonInstallato
                            : testi.buildUpdateModal.aggiornaLApp}
                    </Text>
                    <Text style={[styles.subtitle, secondary]}>
                        {riempi(testi.buildUpdateModal.versioneOraHaiLa, {
                            latestVersion: info.latestVersion,
                            currentVersion: info.currentVersion,
                        })}
                        {info.channel === "production"
                            ? ""
                            : testi.buildUpdateModal.versioneDiProva}
                    </Text>
                    {returned && (
                        <Text style={[styles.lead, secondary]}>
                            {testi.buildUpdateModal.androidNonHaCompletatoL}
                        </Text>
                    )}
                    {(returned || !info.releaseNotes) &&
                        HELP.map((line, i) => (
                            <Text key={line} style={[styles.step, secondary]}>
                                {i + 1}. {line}
                            </Text>
                        ))}
                    {!returned && !!info.releaseNotes && (
                        <ScrollView style={styles.notes}>
                            <Text style={[styles.notesText, secondary]}>
                                {info.releaseNotes}
                            </Text>
                        </ScrollView>
                    )}
                    {error && (
                        <Text style={[styles.error, { color: colors.danger }]}>
                            {error}
                        </Text>
                    )}
                    <TouchableOpacity
                        style={[
                            styles.primary,
                            { backgroundColor: colors.accent },
                            installing && styles.disabled,
                        ]}
                        onPress={install}
                        disabled={installing}
                        accessibilityRole="button"
                    >
                        {installing && <ActivityIndicator color="#FFFFFF" />}
                        <Text style={styles.primaryText}>
                            {!installing
                                ? returned || error
                                    ? testi.comuni.riprova
                                    : testi.comuni.aggiorna
                                : downloading
                                  ? riempi(testi.buildUpdateModal.scarico, {
                                        Math: Math.round(progress * 100),
                                    })
                                  : testi.buildUpdateModal.aproLInstallazione}
                        </Text>
                    </TouchableOpacity>
                    {downloading && (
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
                    )}
                    {(returned || error) && (
                        <TouchableOpacity
                            onPress={() =>
                                Linking.openURL(INSTALL_PAGE_URL).catch(
                                    () => {},
                                )
                            }
                            accessibilityRole="button"
                        >
                            <Text style={[styles.link, { color: colors.tint }]}>
                                {testi.buildUpdateModal.guidaConLeImmagini}
                            </Text>
                        </TouchableOpacity>
                    )}
                    {!info.mandatory && !installing && (
                        <>
                            <TouchableOpacity
                                onPress={later}
                                accessibilityRole="button"
                            >
                                <Text style={[styles.link, secondary]}>
                                    {testi.buildUpdateModal.piuTardi}
                                </Text>
                            </TouchableOpacity>
                            {returned && (
                                <TouchableOpacity
                                    onPress={skip}
                                    accessibilityRole="button"
                                >
                                    <Text style={[styles.link, secondary]}>
                                        {
                                            testi.buildUpdateModal
                                                .saltaQuestaVersione
                                        }
                                    </Text>
                                </TouchableOpacity>
                            )}
                        </>
                    )}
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
    card: {
        width: "100%",
        maxWidth: 420,
        alignSelf: "center",
        borderRadius: 16,
        borderWidth: 1,
        padding: 20,
    },
    title: { fontSize: 18, fontWeight: "bold", marginBottom: 4 },
    subtitle: { fontSize: 13, marginBottom: 12 },
    lead: { fontSize: 14, lineHeight: 20, marginBottom: 8 },
    step: { fontSize: 13.5, lineHeight: 19, marginBottom: 6 },
    notes: { maxHeight: 180 },
    notesText: { fontSize: 13, lineHeight: 19 },
    error: { fontSize: 13, lineHeight: 18, marginTop: 8 },
    primary: {
        flexDirection: "row",
        justifyContent: "center",
        alignItems: "center",
        gap: 10,
        borderRadius: 12,
        paddingVertical: 14,
        marginTop: 14,
        marginBottom: 6,
    },
    primaryText: { color: "#FFFFFF", fontWeight: "bold", fontSize: 15 },
    disabled: { opacity: 0.7 },
    progressTrack: { height: 4, borderRadius: 2, overflow: "hidden" },
    progressFill: { height: 4, borderRadius: 2 },
    link: {
        textAlign: "center",
        fontSize: 14,
        fontWeight: "600",
        paddingVertical: 10,
    },
})
