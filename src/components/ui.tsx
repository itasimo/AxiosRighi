// Small shared UI kit: press feedback, entrance animations, skeleton
// loaders and confirmation toasts. Uses only the built-in Animated API
// (native driver), so it works on Android and web with no extra deps.
import { testi } from "../testi"
import React, { useEffect, useRef, useState } from "react"
import {
    ActivityIndicator,
    Animated,
    Easing,
    Platform,
    Pressable,
    StyleSheet,
    Text,
    View,
    type PressableProps,
    type StyleProp,
    type ViewStyle,
} from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { getColors, type ThemeMode } from "../constants/colors"
import { AppIcon } from "./AppIcon"
import { Logger } from "../services/diagnostics"

// The native driver does not exist on web (it would warn on every animation).
const NATIVE = Platform.OS !== "web"
const AnimatedPressable = Animated.createAnimatedComponent(Pressable)

// ---------------------------------------------------------------------------
// PressableScale: shrinks slightly while pressed.
// ---------------------------------------------------------------------------
export interface PressableScaleProps extends Omit<PressableProps, "style"> {
    style?: StyleProp<ViewStyle>
    /** Scale while pressed (default 0.96). */
    pressedScale?: number
    /** Fade out when disabled (default true). */
    dimWhenDisabled?: boolean
    children?: React.ReactNode
}

export const PressableScale: React.FC<PressableScaleProps> = ({
    style,
    pressedScale = 0.96,
    dimWhenDisabled = true,
    disabled,
    children,
    onPressIn,
    onPressOut,
    onPress,
    ...rest
}) => {
    const scale = useRef(new Animated.Value(1)).current
    const animate = (to: number) =>
        Animated.spring(scale, {
            toValue: to,
            useNativeDriver: NATIVE,
            speed: 40,
            bounciness: to === 1 ? 6 : 0,
        }).start()
    return (
        <AnimatedPressable
            {...rest}
            disabled={disabled}
            onPress={
                onPress
                    ? (e: any) => {
                          // Taps on labelled buttons go into the error log.
                          if (rest.accessibilityLabel) {
                              Logger.log(
                                  "action",
                                  "tocco: " + rest.accessibilityLabel,
                              )
                          }
                          onPress(e)
                      }
                    : undefined
            }
            onPressIn={(e: any) => {
                animate(pressedScale)
                onPressIn?.(e)
            }}
            onPressOut={(e: any) => {
                animate(1)
                onPressOut?.(e)
            }}
            // The style goes on the Pressable itself so layout props
            // (flex, margins) behave exactly like on a TouchableOpacity.
            style={[
                style,
                { transform: [{ scale }] },
                disabled && dimWhenDisabled ? { opacity: 0.55 } : null,
            ]}
        >
            {children}
        </AnimatedPressable>
    )
}

// ---------------------------------------------------------------------------
// FadeInView: fades and slides content in when it mounts.
// ---------------------------------------------------------------------------
export const FadeInView: React.FC<{
    delay?: number
    distance?: number
    duration?: number
    style?: StyleProp<ViewStyle>
    children?: React.ReactNode
}> = ({ delay = 0, distance = 8, duration = 220, style, children }) => {
    const progress = useRef(new Animated.Value(0)).current
    useEffect(() => {
        Animated.timing(progress, {
            toValue: 1,
            duration,
            delay,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: NATIVE,
        }).start()
    }, [progress, delay, duration])
    return (
        <Animated.View
            style={[
                style,
                {
                    opacity: progress,
                    transform: [
                        {
                            translateY: progress.interpolate({
                                inputRange: [0, 1],
                                outputRange: [distance, 0],
                            }),
                        },
                    ],
                },
            ]}
        >
            {children}
        </Animated.View>
    )
}

// ---------------------------------------------------------------------------
// Skeleton loaders: pulsing placeholders shaped like the content.
// ---------------------------------------------------------------------------
function usePulse() {
    const pulse = useRef(new Animated.Value(0.45)).current
    useEffect(() => {
        const loop = Animated.loop(
            Animated.sequence([
                Animated.timing(pulse, {
                    toValue: 1,
                    duration: 700,
                    easing: Easing.inOut(Easing.ease),
                    useNativeDriver: NATIVE,
                }),
                Animated.timing(pulse, {
                    toValue: 0.45,
                    duration: 700,
                    easing: Easing.inOut(Easing.ease),
                    useNativeDriver: NATIVE,
                }),
            ]),
        )
        loop.start()
        return () => loop.stop()
    }, [pulse])
    return pulse
}

export const SkeletonList: React.FC<{
    theme?: ThemeMode
    count?: number
    style?: StyleProp<ViewStyle>
}> = ({ theme = "dark", count = 4, style }) => {
    const colors = getColors(theme)
    const pulse = usePulse()
    const bar = (width: `${number}%`, height = 10) => (
        <View
            style={{
                width,
                height,
                borderRadius: height / 2,
                backgroundColor: colors.border,
                marginBottom: 8,
            }}
        />
    )
    return (
        <Animated.View
            style={[styles.skeletonWrap, { opacity: pulse }, style]}
            accessibilityLabel={testi.ui.caricamento}
            accessibilityRole="progressbar"
        >
            {Array.from({ length: count }).map((_, i) => (
                <View
                    key={i}
                    style={[
                        styles.skeletonCard,
                        {
                            backgroundColor: colors.card,
                            borderColor: colors.border,
                        },
                    ]}
                >
                    {bar("35%", 9)}
                    {bar(i % 2 ? "80%" : "92%", 12)}
                    {bar(i % 2 ? "55%" : "65%", 10)}
                </View>
            ))}
        </Animated.View>
    )
}

// ---------------------------------------------------------------------------
// Toasts: short confirmations that slide up from the bottom.
//   toast.success("Salvato")   toast.error("...")   toast.info("...")
// Render <ToastHost theme={theme} /> once near the root.
// ---------------------------------------------------------------------------
type ToastKind = "success" | "error" | "info"
interface ToastMessage {
    id: number
    kind: ToastKind
    text: string
    onPress?: () => void
}

let listener: ((message: ToastMessage) => void) | null = null
let nextId = 1

function show(kind: ToastKind, text: string, onPress?: () => void) {
    listener?.({ id: nextId++, kind, text, onPress })
}

export const toast = {
    success: (text: string) => show("success", text),
    error: (text: string) => show("error", text),
    /** onPress: toast che si puo' toccare, e resta piu' a lungo. */
    info: (text: string, onPress?: () => void) => show("info", text, onPress),
}

const TOAST_ICON: Record<ToastKind, string> = {
    success: "check-circle",
    error: "exclamation-circle",
    info: "info-circle",
}

export const ToastHost: React.FC<{
    theme?: ThemeMode
    /** Extra space above the bottom edge (e.g. the tab bar). */
    bottomOffset?: number
}> = ({ theme = "dark", bottomOffset = 72 }) => {
    const colors = getColors(theme)
    const insets = useSafeAreaInsets()
    const [message, setMessage] = useState<ToastMessage | null>(null)
    const progress = useRef(new Animated.Value(0)).current
    const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

    useEffect(() => {
        listener = (next) => {
            if (hideTimer.current) clearTimeout(hideTimer.current)
            setMessage(next)
            progress.setValue(0)
            Animated.spring(progress, {
                toValue: 1,
                useNativeDriver: NATIVE,
                speed: 16,
                bounciness: 8,
            }).start()
            hideTimer.current = setTimeout(
                () =>
                    Animated.timing(progress, {
                        toValue: 0,
                        duration: 180,
                        useNativeDriver: NATIVE,
                    }).start(({ finished }) => finished && setMessage(null)),
                next.onPress ? 7000 : next.kind === "error" ? 4200 : 2600,
            )
        }
        return () => {
            listener = null
            if (hideTimer.current) clearTimeout(hideTimer.current)
        }
    }, [progress])

    if (!message) return null
    const tint =
        message.kind === "success"
            ? colors.success
            : message.kind === "error"
              ? colors.danger
              : colors.accent
    return (
        <Animated.View
            pointerEvents={message.onPress ? "auto" : "none"}
            accessibilityLiveRegion="polite"
            style={[
                styles.toast,
                {
                    bottom: insets.bottom + bottomOffset,
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                    borderLeftColor: tint,
                    opacity: progress,
                    transform: [
                        {
                            translateY: progress.interpolate({
                                inputRange: [0, 1],
                                outputRange: [24, 0],
                            }),
                        },
                        {
                            scale: progress.interpolate({
                                inputRange: [0, 1],
                                outputRange: [0.96, 1],
                            }),
                        },
                    ],
                },
            ]}
        >
            <AppIcon name={TOAST_ICON[message.kind]} size={18} color={tint} />
            <Text
                style={[styles.toastText, { color: colors.textPrimary }]}
                numberOfLines={3}
                onPress={
                    message.onPress
                        ? () => {
                              message.onPress?.()
                              setMessage(null)
                          }
                        : undefined
                }
            >
                {message.text}
            </Text>
        </Animated.View>
    )
}

// ---------------------------------------------------------------------------
// Button with built-in loading state.
// ---------------------------------------------------------------------------
export const ActionButton: React.FC<{
    label: string
    onPress: () => void
    loading?: boolean
    loadingLabel?: string
    disabled?: boolean
    icon?: string
    variant?: "primary" | "secondary" | "outline"
    theme?: ThemeMode
    style?: StyleProp<ViewStyle>
}> = ({
    label,
    onPress,
    loading = false,
    loadingLabel,
    disabled,
    icon,
    variant = "primary",
    theme = "dark",
    style,
}) => {
    const colors = getColors(theme)
    const primary = variant === "primary"
    const outline = variant === "outline"
    const fg = primary ? "#FFFFFF" : outline ? colors.tint : colors.textPrimary
    return (
        <PressableScale
            onPress={onPress}
            disabled={disabled || loading}
            accessibilityRole="button"
            accessibilityState={{
                busy: loading,
                disabled: disabled || loading,
            }}
            style={[
                styles.button,
                primary
                    ? { backgroundColor: colors.accent }
                    : {
                          backgroundColor: colors.cardAlt,
                          borderColor: outline ? colors.tint : colors.border,
                          borderWidth: outline ? 1.5 : 1,
                      },
                style,
            ]}
        >
            {loading ? (
                <ActivityIndicator size="small" color={fg} />
            ) : icon ? (
                <AppIcon name={icon} size={15} color={fg} />
            ) : null}
            <Text style={[styles.buttonText, { color: fg }]}>
                {loading && loadingLabel ? loadingLabel : label}
            </Text>
        </PressableScale>
    )
}

const styles = StyleSheet.create({
    skeletonWrap: { paddingHorizontal: 16, paddingTop: 8 },
    skeletonCard: {
        borderRadius: 14,
        borderWidth: 1,
        padding: 16,
        paddingBottom: 8,
        marginBottom: 12,
    },
    toast: {
        position: "absolute",
        left: 16,
        right: 16,
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        borderRadius: 14,
        borderWidth: 1,
        borderLeftWidth: 4,
        paddingVertical: 12,
        paddingHorizontal: 14,
        elevation: 6,
        shadowColor: "#000",
        shadowOpacity: 0.2,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
        zIndex: 1000,
    },
    toastText: { flex: 1, fontSize: 14, fontWeight: "600" },
    button: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        borderRadius: 12,
        paddingVertical: 13,
        paddingHorizontal: 16,
        marginTop: 10,
    },
    buttonText: { fontSize: 15, fontWeight: "700" },
})
