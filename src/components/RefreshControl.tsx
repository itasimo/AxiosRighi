// Drop-in replacement of React Native's RefreshControl: tells the data cache
// that the user explicitly asked for fresh data, so the reload skips the
// "still recent" shortcut used on the web (see DataCache.userRefresh).
// react-native-web's own RefreshControl ignores the gesture, so on the web
// the pull is handled here.
import React, { useRef, useState } from "react"
import {
    ActivityIndicator,
    Platform,
    RefreshControl as RNRefreshControl,
    StyleSheet,
    View,
    type RefreshControlProps,
} from "react-native"
import { DataCache } from "../services/cache"

const PULL_DISTANCE = 80

const WebRefreshControl: React.FC<
    RefreshControlProps & { children?: React.ReactNode }
> = ({ refreshing, onRefresh, tintColor, style, children }) => {
    const box = useRef<View>(null)
    const start = useRef<{ x: number; y: number } | null>(null)
    const [ready, setReady] = useState(false)

    const reset = () => {
        start.current = null
        setReady(false)
    }
    return (
        <View
            ref={box}
            style={style}
            onTouchStart={(e) => {
                // The scroll view is the only child of this wrapper.
                const scroller = (box.current as any)?.firstElementChild
                const { pageX: x, pageY: y } = e.nativeEvent.touches[0]
                start.current =
                    !refreshing && scroller?.scrollTop <= 0 ? { x, y } : null
            }}
            onTouchMove={(e) => {
                if (!start.current) return
                const { pageX, pageY } = e.nativeEvent.touches[0]
                const down = pageY - start.current.y
                const side = Math.abs(pageX - start.current.x)
                setReady(down > PULL_DISTANCE && down > side * 2)
            }}
            onTouchEnd={() => {
                if (start.current && ready) onRefresh?.()
                reset()
            }}
            onTouchCancel={reset}
        >
            {children}
            {(refreshing || ready) && (
                <View style={styles.spinner} pointerEvents="none">
                    <ActivityIndicator color={tintColor ?? "#888888"} />
                </View>
            )}
        </View>
    )
}

const Control: React.ComponentType<any> =
    Platform.OS === "web" ? WebRefreshControl : RNRefreshControl

export const RefreshControl: React.FC<RefreshControlProps> = ({
    onRefresh,
    ...props
}) => (
    <Control
        {...props}
        onRefresh={
            onRefresh
                ? () => {
                      DataCache.userRefresh()
                      onRefresh()
                  }
                : undefined
        }
    />
)

const styles = StyleSheet.create({
    spinner: {
        position: "absolute",
        top: 16,
        left: 0,
        right: 0,
        alignItems: "center",
    },
})
