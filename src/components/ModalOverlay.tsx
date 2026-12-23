import React, { useContext } from "react"
import { KeyboardAvoidingView, StyleSheet, View } from "react-native"
import { SafeAreaInsetsContext } from "react-native-safe-area-context"

/** Sfondo di una finestra centrata: resta tra la barra di stato e la tastiera. */
export const ModalOverlay: React.FC<{ children: React.ReactNode }> = ({
    children,
}) => {
    // Senza il modulo nativo (APK vecchi) il contesto manca.
    const top = useContext(SafeAreaInsetsContext)?.top ?? 0
    return (
        // Il padding della tastiera sostituirebbe quello di `content`.
        <KeyboardAvoidingView
            style={[styles.backdrop, { paddingTop: top }]}
            behavior="padding"
        >
            <View style={styles.content}>{children}</View>
        </KeyboardAvoidingView>
    )
}

const styles = StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.85)" },
    content: { flex: 1, justifyContent: "center", padding: 16 },
})
