// Web (PWA) only banner:
//  - in a browser tab: how to install the app (on Android the real app, from
//    /installa; button on desktop, instructions on iPhone Safari);
//  - once installed: a one-time note that widgets are not supported.
import React, { useEffect, useState } from "react"
import {
    Platform,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from "react-native"
import { AppIcon } from "./AppIcon"
import { Feedback } from "../services/feedback"
import { WebInstall } from "../services/webApp"

const INSTALL_DISMISSED = "axios-pwa-install-dismissed"
const WIDGET_NOTICE_SEEN = "axios-pwa-widget-notice-seen"

const read = (key: string) => {
    try {
        return window.localStorage?.getItem(key) === "1"
    } catch {
        return false
    }
}
const remember = (key: string) => {
    try {
        window.localStorage?.setItem(key, "1")
    } catch {}
}

type Mode = "android" | "prompt" | "ios" | "ios-other" | "widgets" | null

function pickMode(): Mode {
    if (WebInstall.isStandalone()) {
        return read(WIDGET_NOTICE_SEEN) ? null : "widgets"
    }
    if (read(INSTALL_DISMISSED)) return null
    if (/Android/.test(navigator.userAgent)) return "android"
    if (WebInstall.canPrompt()) return "prompt"
    if (WebInstall.isIOSSafari()) return "ios"
    if (WebInstall.isIOS()) return "ios-other"
    return null
}

export const WebAppBanner: React.FC = () => {
    const [mode, setMode] = useState<Mode>(null)
    // Stesso posto del riquadro di feedback: uno alla volta.
    const [covered, setCovered] = useState(false)
    useEffect(() => Feedback.subscribe((r) => setCovered(!!r)), [])

    useEffect(() => {
        if (Platform.OS !== "web") return
        const t = setTimeout(() => setMode(pickMode()), 2000)
        const unsub = WebInstall.subscribe(() => setMode(pickMode()))
        return () => {
            clearTimeout(t)
            unsub()
        }
    }, [])

    if (!mode || covered) return null

    const close = () => {
        remember(mode === "widgets" ? WIDGET_NOTICE_SEEN : INSTALL_DISMISSED)
        setMode(null)
    }

    const title =
        mode === "widgets"
            ? "Versione web"
            : mode === "android"
              ? "C'è l'app per Android"
              : "Installa l'app sulla Home"
    const body =
        mode === "android"
            ? "Con le notifiche delle circolari e i widget, che nella versione web non ci sono."
            : mode === "prompt"
              ? "Aggiungila alla schermata Home: si apre a schermo intero e si aggiorna da sola."
              : mode === "ios"
                ? "Tocca Condividi (il quadrato con la freccia) e poi «Aggiungi alla schermata Home»."
                : mode === "ios-other"
                  ? "Apri questa pagina in Safari, poi Condividi → «Aggiungi alla schermata Home»."
                  : "Tutto funziona come nell'app, tranne i widget: sono disponibili solo nell'app Android."
    const note =
        mode === "widgets" || mode === "android"
            ? null
            : "Nella versione web i widget non sono supportati."

    return (
        <View style={styles.wrapper} pointerEvents="box-none">
            <View style={styles.banner}>
                <View style={styles.iconWrap}>
                    <AppIcon
                        name={mode === "widgets" ? "info-circle" : "download"}
                        size={18}
                        color="#FFFFFF"
                    />
                </View>
                <View style={styles.textWrap}>
                    <Text style={styles.title}>{title}</Text>
                    <Text style={styles.body}>{body}</Text>
                    {note && <Text style={styles.note}>{note}</Text>}
                    {mode === "android" && (
                        <TouchableOpacity
                            style={styles.action}
                            onPress={() => {
                                window.location.href = "/installa"
                            }}
                            accessibilityRole="button"
                        >
                            <Text style={styles.actionText}>
                                Installa l'app
                            </Text>
                        </TouchableOpacity>
                    )}
                    {mode === "prompt" && (
                        <TouchableOpacity
                            style={styles.action}
                            onPress={async () => {
                                const ok = await WebInstall.prompt()
                                if (ok) setMode(null)
                            }}
                            accessibilityRole="button"
                        >
                            <Text style={styles.actionText}>Installa</Text>
                        </TouchableOpacity>
                    )}
                </View>
                <TouchableOpacity
                    style={styles.close}
                    onPress={close}
                    accessibilityLabel="Chiudi"
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                    <AppIcon name="times" size={16} color="#94A3B8" />
                </TouchableOpacity>
            </View>
        </View>
    )
}

const styles = StyleSheet.create({
    wrapper: {
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 72,
        padding: 12,
        zIndex: 9999,
    },
    banner: {
        flexDirection: "row",
        alignItems: "flex-start",
        backgroundColor: "#0F172A",
        borderWidth: 1,
        borderColor: "#1E293B",
        borderRadius: 18,
        paddingVertical: 14,
        paddingHorizontal: 16,
        maxWidth: 520,
        width: "100%",
        alignSelf: "center",
        ...({ boxShadow: "0 8px 28px rgba(0,0,0,0.35)" } as any),
    },
    iconWrap: {
        width: 40,
        height: 40,
        borderRadius: 12,
        backgroundColor: "#0284C7",
        alignItems: "center",
        justifyContent: "center",
        marginRight: 12,
    },
    textWrap: { flex: 1 },
    title: {
        color: "#FFFFFF",
        fontSize: 14,
        fontWeight: "700",
        marginBottom: 3,
    },
    body: { color: "#CBD5E1", fontSize: 12.5, lineHeight: 17 },
    note: { color: "#94A3B8", fontSize: 11.5, marginTop: 6 },
    action: {
        alignSelf: "flex-start",
        backgroundColor: "#0284C7",
        borderRadius: 10,
        paddingHorizontal: 16,
        paddingVertical: 8,
        marginTop: 10,
    },
    actionText: { color: "#FFFFFF", fontWeight: "700", fontSize: 13 },
    close: { marginLeft: 10, padding: 4 },
})

export default WebAppBanner
