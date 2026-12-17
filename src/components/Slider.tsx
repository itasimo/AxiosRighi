// Pure-JS slider (no native module, so it ships via OTA). A bubble above
// the thumb shows the formatted value while it moves.
import React, { useRef, useState } from "react"
import {
    PanResponder,
    StyleSheet,
    Text,
    View,
    type GestureResponderEvent,
} from "react-native"
import { getColors, type ThemeMode } from "../constants/colors"

const THUMB = 24
const BUBBLE_W = 64

export const Slider: React.FC<{
    value: number
    min: number
    max: number
    step: number
    onChange: (value: number) => void
    format?: (value: number) => string
    /** Colour of the filled part and thumb (default: accent). */
    tint?: string
    /** Small labels under the track ends. */
    minLabel?: string
    maxLabel?: string
    accessibilityLabel?: string
    theme?: ThemeMode
}> = ({
    value,
    min,
    max,
    step,
    onChange,
    format = (v) => String(v),
    tint,
    minLabel,
    maxLabel,
    accessibilityLabel,
    theme = "dark",
}) => {
    const colors = getColors(theme)
    const color = tint ?? colors.accent
    const [width, setWidth] = useState(0)
    const [dragging, setDragging] = useState(false)
    const trackRef = useRef<View>(null)
    const left = useRef(0)
    // Latest props for the responder, which is created once.
    const live = useRef({ min, max, step, width, onChange, value })
    live.current = { min, max, step, width, onChange, value }

    const clampStep = (v: number) => {
        const { min: lo, max: hi, step: st } = live.current
        const snapped = Math.round((v - lo) / st) * st + lo
        return Math.min(hi, Math.max(lo, Number(snapped.toFixed(4))))
    }

    const fromTouch = (e: GestureResponderEvent) => {
        const { min: lo, max: hi, width: w } = live.current
        const usable = Math.max(1, w - THUMB)
        const x = e.nativeEvent.pageX - left.current - THUMB / 2
        const next = clampStep(
            lo + (Math.min(usable, Math.max(0, x)) / usable) * (hi - lo),
        )
        if (next !== live.current.value) live.current.onChange(next)
    }

    const responder = useRef(
        PanResponder.create({
            onStartShouldSetPanResponder: () => true,
            onMoveShouldSetPanResponder: () => true,
            onPanResponderTerminationRequest: () => false,
            onPanResponderGrant: (e) => {
                setDragging(true)
                // Re-measure: the card may have scrolled since layout.
                trackRef.current?.measureInWindow((x) => {
                    left.current = x
                })
                fromTouch(e)
            },
            onPanResponderMove: (e) => fromTouch(e),
            onPanResponderRelease: () => setDragging(false),
            onPanResponderTerminate: () => setDragging(false),
        }),
    ).current

    const ratio = max > min ? (value - min) / (max - min) : 0
    const usable = Math.max(0, width - THUMB)
    const thumbX = ratio * usable
    const bubbleX = Math.min(
        Math.max(thumbX + THUMB / 2 - BUBBLE_W / 2, 0),
        Math.max(0, width - BUBBLE_W),
    )

    return (
        <View
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={accessibilityLabel}
            accessibilityValue={{ text: format(value) }}
            accessibilityActions={[
                { name: "increment" },
                { name: "decrement" },
            ]}
            onAccessibilityAction={(e) =>
                onChange(
                    clampStep(
                        value +
                            (e.nativeEvent.actionName === "increment"
                                ? step
                                : -step),
                    ),
                )
            }
        >
            <View style={styles.bubbleLane}>
                {width > 0 && (
                    <View
                        style={[
                            styles.bubble,
                            {
                                left: bubbleX,
                                backgroundColor: color,
                                transform: [{ scale: dragging ? 1.08 : 1 }],
                            },
                        ]}
                    >
                        <Text style={styles.bubbleText} numberOfLines={1}>
                            {format(value)}
                        </Text>
                    </View>
                )}
            </View>
            <View
                ref={trackRef}
                style={styles.touchArea}
                onLayout={(e) => {
                    setWidth(e.nativeEvent.layout.width)
                    trackRef.current?.measureInWindow((x) => {
                        left.current = x
                    })
                }}
                {...responder.panHandlers}
            >
                <View
                    style={[styles.track, { backgroundColor: colors.border }]}
                />
                <View
                    style={[
                        styles.fill,
                        { width: thumbX, backgroundColor: color },
                    ]}
                />
                <View
                    style={[
                        styles.thumb,
                        {
                            left: thumbX,
                            borderColor: color,
                            backgroundColor: colors.card,
                            transform: [{ scale: dragging ? 1.15 : 1 }],
                        },
                    ]}
                />
            </View>
            {(minLabel || maxLabel) && (
                <View style={styles.ends}>
                    <Text
                        style={[
                            styles.endText,
                            { color: colors.textSecondary },
                        ]}
                    >
                        {minLabel}
                    </Text>
                    <Text
                        style={[
                            styles.endText,
                            { color: colors.textSecondary },
                        ]}
                    >
                        {maxLabel}
                    </Text>
                </View>
            )}
        </View>
    )
}

const styles = StyleSheet.create({
    bubbleLane: { height: 30, marginBottom: 2 },
    bubble: {
        position: "absolute",
        width: BUBBLE_W,
        height: 26,
        borderRadius: 13,
        alignItems: "center",
        justifyContent: "center",
    },
    bubbleText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
    touchArea: { height: 36, justifyContent: "center" },
    track: { height: 6, borderRadius: 3, marginHorizontal: THUMB / 2 },
    fill: {
        position: "absolute",
        left: THUMB / 2,
        height: 6,
        borderRadius: 3,
    },
    thumb: {
        position: "absolute",
        width: THUMB,
        height: THUMB,
        borderRadius: THUMB / 2,
        borderWidth: 4,
        elevation: 3,
        shadowColor: "#000",
        shadowOpacity: 0.25,
        shadowRadius: 3,
        shadowOffset: { width: 0, height: 1 },
    },
    ends: { flexDirection: "row", justifyContent: "space-between" },
    endText: { fontSize: 10, fontWeight: "600" },
})
