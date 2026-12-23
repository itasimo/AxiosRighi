// Finestra di messaggio e conferma dell'app, al posto di quella di sistema
// (che su web non esiste). Si usa come Alert.alert:
//   showDialog("Titolo", "Testo", [{ text: "Annulla", style: "cancel" }, ...])
import React, { useEffect, useState } from "react"
import {
    Keyboard,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from "react-native"
import { getColors, type ThemeMode } from "../constants/colors"
import { ModalOverlay } from "./ModalOverlay"
import { PressableScale } from "./ui"

export interface DialogButton {
    text: string
    style?: "default" | "cancel" | "destructive"
    onPress?: () => void
}
interface DialogMessage {
    id: number
    title: string
    message?: string
    buttons: DialogButton[]
}

// Fuori dal componente: il messaggio resta anche passando dall'app al login.
let queue: DialogMessage[] = []
let nextId = 1
const listeners = new Set<(message: DialogMessage | null) => void>()

const notify = () => listeners.forEach((l) => l(queue[0] ?? null))

export function showDialog(
    title: string,
    message?: string,
    buttons: DialogButton[] = [{ text: "OK" }],
) {
    Keyboard.dismiss()
    queue = [...queue, { id: nextId++, title, message, buttons }]
    notify()
}

function close(id: number, button?: DialogButton) {
    // Un secondo tocco sullo stesso pulsante non deve inviare due volte.
    if (queue[0]?.id !== id) return
    queue = queue.slice(1)
    notify()
    button?.onPress?.()
}

export const DialogHost: React.FC<{ theme?: ThemeMode }> = ({
    theme = "dark",
}) => {
    const [current, setCurrent] = useState<DialogMessage | null>(
        queue[0] ?? null,
    )
    useEffect(() => {
        listeners.add(setCurrent)
        setCurrent(queue[0] ?? null)
        return () => {
            listeners.delete(setCurrent)
        }
    }, [])

    // Montata solo quando serve: cosi' sta sopra le finestre gia' aperte.
    if (!current) return null
    const colors = getColors(theme)
    const { id, title, message, buttons } = current
    const dismiss = () =>
        close(
            id,
            buttons.find((b) => b.style === "cancel"),
        )
    return (
        <Modal
            key={id}
            visible
            transparent
            animationType="fade"
            onRequestClose={dismiss}
        >
            <ModalOverlay>
                <Pressable
                    style={StyleSheet.absoluteFill}
                    onPress={dismiss}
                    accessible={false}
                />
                <View
                    accessibilityViewIsModal
                    accessibilityRole="alert"
                    style={[
                        styles.card,
                        {
                            backgroundColor: colors.card,
                            borderColor: colors.border,
                        },
                    ]}
                >
                    <Text style={[styles.title, { color: colors.textPrimary }]}>
                        {title}
                    </Text>
                    {!!message && (
                        <ScrollView style={styles.body}>
                            <Text
                                style={[
                                    styles.message,
                                    { color: colors.textSecondary },
                                ]}
                            >
                                {message}
                            </Text>
                        </ScrollView>
                    )}
                    <View style={styles.buttons}>
                        {buttons.map((button) => {
                            const cancel = button.style === "cancel"
                            return (
                                <PressableScale
                                    key={button.text}
                                    accessibilityRole="button"
                                    onPress={() => close(id, button)}
                                    style={[
                                        styles.button,
                                        {
                                            backgroundColor: cancel
                                                ? colors.cardAlt
                                                : button.style === "destructive"
                                                  ? colors.danger
                                                  : colors.accent,
                                            borderColor: cancel
                                                ? colors.border
                                                : "transparent",
                                        },
                                    ]}
                                >
                                    <Text
                                        style={[
                                            styles.buttonText,
                                            {
                                                color: cancel
                                                    ? colors.textPrimary
                                                    : "#FFFFFF",
                                            },
                                        ]}
                                    >
                                        {button.text}
                                    </Text>
                                </PressableScale>
                            )
                        })}
                    </View>
                </View>
            </ModalOverlay>
        </Modal>
    )
}

const styles = StyleSheet.create({
    card: {
        alignSelf: "center",
        width: "100%",
        maxWidth: 380,
        flexShrink: 1,
        borderRadius: 18,
        borderWidth: 1,
        padding: 20,
    },
    title: { fontSize: 18, fontWeight: "bold" },
    body: { flexGrow: 0, flexShrink: 1, marginTop: 10 },
    message: { fontSize: 14, lineHeight: 21 },
    buttons: { flexDirection: "row", gap: 10, marginTop: 20 },
    button: {
        flex: 1,
        borderRadius: 12,
        borderWidth: 1,
        paddingVertical: 13,
        paddingHorizontal: 8,
        alignItems: "center",
        justifyContent: "center",
    },
    buttonText: { fontSize: 14, fontWeight: "bold", textAlign: "center" },
})
