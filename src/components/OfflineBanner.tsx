// Thin bar shown while the app is showing saved data because the registro
// could not be reached. It disappears on the next successful request.
import { riempi, testi } from "../testi"
import React, { useEffect, useRef, useState } from "react"
import { Animated, StyleSheet, Text, View } from "react-native"
import { DataCache, type ConnectionStatus } from "../services/cache"
import { getColors, type ThemeMode } from "../constants/colors"
import { AppIcon } from "./AppIcon"

export function formatSavedAt(savedAt: number | null): string {
    if (!savedAt) return ""
    const d = new Date(savedAt)
    const time = d.toLocaleTimeString("it-IT", {
        hour: "2-digit",
        minute: "2-digit",
    })
    if (d.toDateString() === new Date().toDateString())
        return riempi(testi.offlineBanner.alle, { ora: time })
    const day = d.toLocaleDateString("it-IT", {
        day: "numeric",
        month: "short",
    })
    return riempi(testi.offlineBanner.delAlle, { giorno: day, ora: time })
}

export const OfflineBanner: React.FC<{ theme?: ThemeMode }> = ({
    theme = "dark",
}) => {
    const colors = getColors(theme)
    const [status, setStatus] = useState<ConnectionStatus>(
        DataCache.getStatus(),
    )
    const height = useRef(new Animated.Value(status.offline ? 1 : 0)).current

    useEffect(() => DataCache.subscribe(setStatus), [])
    useEffect(() => {
        Animated.timing(height, {
            toValue: status.offline ? 1 : 0,
            duration: 200,
            useNativeDriver: false,
        }).start()
    }, [status.offline, height])

    return (
        <Animated.View
            pointerEvents="none"
            accessibilityLiveRegion="polite"
            style={[
                styles.clip,
                {
                    maxHeight: height.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0, 40],
                    }),
                    opacity: height,
                },
            ]}
        >
            <View
                style={[
                    styles.bar,
                    {
                        backgroundColor: colors.warning + "26",
                        borderColor: colors.warning,
                    },
                ]}
            >
                <AppIcon name="wifi" size={13} color={colors.warning} />
                <Text style={[styles.text, { color: colors.textPrimary }]}>
                    {riempi(
                        status.maintenance
                            ? testi.offlineBanner.axiosInManutenzioneDatiSalvati
                            : testi.offlineBanner
                                  .registroNonRaggiungibileDatiSalvati,
                        { formatSavedAt: formatSavedAt(status.savedAt) },
                    )}
                </Text>
            </View>
        </Animated.View>
    )
}

const styles = StyleSheet.create({
    // Niente padding o bordi qui: resterebbero anche con altezza massima 0 e
    // spingerebbero la barra delle sezioni sotto i tasti di Android.
    clip: { overflow: "hidden" },
    bar: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        borderBottomWidth: 1,
        paddingVertical: 6,
    },
    text: { fontSize: 12, fontWeight: "600" },
})
