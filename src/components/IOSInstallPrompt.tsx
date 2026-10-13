// IOSInstallPrompt.tsx
// Discreet bottom-sheet banner for iOS Safari users viewing the PWA in a
// browser tab (i.e. NOT yet installed to the Home Screen).
import React, { useEffect, useState } from "react"
import {
    Platform,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from "react-native"
import { isIOSWeb } from "../utils/platformEnv"

const DISMISS_KEY = "axios-ios-pwa-prompt-dismissed"

function detectIOSBrowserMode(): boolean {
    if (!isIOSWeb || typeof window === "undefined") return false
    try {
        const nav: any = window.navigator
        const ua = String(nav?.userAgent ?? "")
        const isIOSDevice =
            /iPhone|iPad|iPod/i.test(ua) ||
            (/Macintosh/i.test(ua) &&
                typeof document !== "undefined" &&
                "ontouchend" in document)
        const isSafari =
            /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|Chrome|Android/i.test(ua)
        const standalone = nav?.standalone === true
        return isIOSDevice && isSafari && !standalone
    } catch {
        return false
    }
}

export const IOSInstallPrompt: React.FC = () => {
    const [visible, setVisible] = useState(false)

    useEffect(() => {
        if (!detectIOSBrowserMode()) return
        try {
            if (
                typeof window !== "undefined" &&
                window.localStorage?.getItem(DISMISS_KEY) === "1"
            ) {
                return
            }
        } catch {
            // ignore
        }
        const t = setTimeout(() => setVisible(true), 2500)
        return () => clearTimeout(t)
    }, [])

    const dismiss = () => {
        setVisible(false)
        try {
            if (typeof window !== "undefined") {
                window.localStorage?.setItem(DISMISS_KEY, "1")
            }
        } catch {
            // ignore
        }
    }

    if (!visible) return null

    return (
        <View style={styles.wrapper} pointerEvents="box-none">
            <View style={styles.banner}>
                <View style={styles.iconWrap}>
                    <Text style={styles.icon}>iPhone</Text>
                </View>
                <View style={styles.textWrap}>
                    <Text style={styles.title}>Installa su iPhone</Text>
                    <Text style={styles.body}>
                        Per un'esperienza ottimale su iPhone: Tocca Condividi e
                        poi "Aggiungi alla schermata Home".
                    </Text>
                </View>
                <TouchableOpacity
                    style={styles.close}
                    onPress={dismiss}
                    accessibilityLabel="Chiudi"
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                    <Text style={styles.closeText}>X</Text>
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
        bottom: 0,
        padding: 12,
        zIndex: 9999,
    },
    banner: {
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: "#0F172A",
        borderWidth: 1,
        borderColor: "#1E293B",
        borderRadius: 18,
        paddingVertical: 14,
        paddingHorizontal: 16,
        ...Platform.select({
            web: { boxShadow: "0 8px 28px rgba(0,0,0,0.35)" } as any,
            default: {
                shadowColor: "#000",
                shadowOffset: { width: 0, height: 6 },
                shadowOpacity: 0.35,
                shadowRadius: 10,
                elevation: 8,
            },
        }),
    },
    iconWrap: {
        width: 40,
        height: 40,
        borderRadius: 12,
        backgroundColor: "#1E293B",
        alignItems: "center",
        justifyContent: "center",
        marginRight: 12,
    },
    icon: { fontSize: 16, color: "#FFFFFF", fontWeight: "700" },
    textWrap: { flex: 1 },
    title: {
        color: "#FFFFFF",
        fontSize: 14,
        fontWeight: "700",
        marginBottom: 3,
    },
    body: { color: "#CBD5E1", fontSize: 12.5, lineHeight: 17 },
    close: {
        marginLeft: 10,
        width: 26,
        height: 26,
        alignItems: "center",
        justifyContent: "center",
    },
    closeText: { color: "#94A3B8", fontSize: 16, fontWeight: "700" },
})

export default IOSInstallPrompt
