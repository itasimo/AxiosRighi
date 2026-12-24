// Finestra di messaggio e conferma dell'app, al posto di quella di sistema
// (che su web non esiste). Si usa come Alert.alert:
//   showDialog("Titolo", "Testo", [{ text: "Annulla", style: "cancel" }, ...])
import { riempi, testi } from "../testi"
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
import { setStringAsync } from "expo-clipboard"
import { getColors, type ThemeMode } from "../constants/colors"
import { useHoldApp } from "../services/appBusy"
import { AppIcon } from "./AppIcon"
import { ModalOverlay } from "./ModalOverlay"
import { PressableScale } from "./ui"

export interface DialogButton {
    text: string
    style?: "default" | "cancel" | "destructive"
    onPress?: () => void
}
/** Valore in sola lettura con il tasto per copiarlo. */
export interface DialogField {
    label: string
    value: string
}
interface DialogMessage {
    id: number
    title: string
    message?: string
    buttons: DialogButton[]
    fields: DialogField[]
}

// Fuori dal componente: il messaggio resta anche passando dall'app al login.
let queue: DialogMessage[] = []
let nextId = 1
const listeners = new Set<(message: DialogMessage | null) => void>()

const notify = () => listeners.forEach((l) => l(queue[0] ?? null))

export function showDialog(
    title: string,
    message?: string,
    buttons: DialogButton[] = [{ text: testi.dialog.ok }],
    fields: DialogField[] = [],
) {
    Keyboard.dismiss()
    queue = [...queue, { id: nextId++, title, message, buttons, fields }]
    notify()
}

function close(id: number, button?: DialogButton) {
    // Un secondo tocco sullo stesso pulsante non deve inviare due volte.
    if (queue[0]?.id !== id) return
    queue = queue.slice(1)
    notify()
    button?.onPress?.()
}

const CopyField: React.FC<DialogField & { theme: ThemeMode }> = ({
    label,
    value,
    theme,
}) => {
    const colors = getColors(theme)
    const [copied, setCopied] = useState(false)
    useEffect(() => {
        if (!copied) return
        const timer = setTimeout(() => setCopied(false), 2000)
        return () => clearTimeout(timer)
    }, [copied])
    return (
        <View style={styles.field}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                {label}
            </Text>
            <View
                style={[
                    styles.fieldBox,
                    {
                        backgroundColor: colors.cardAlt,
                        borderColor: colors.border,
                    },
                ]}
            >
                <Text
                    selectable
                    style={[styles.fieldValue, { color: colors.textPrimary }]}
                >
                    {value}
                </Text>
                <Pressable
                    onPress={() => {
                        setStringAsync(value)
                            .then(() => setCopied(true))
                            .catch(() => {})
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={
                        copied
                            ? `${label}: copiato`
                            : riempi(testi.dialog.copia, { label })
                    }
                    style={styles.fieldCopy}
                >
                    <AppIcon
                        name={copied ? "check" : "copy"}
                        size={18}
                        color={copied ? colors.success : colors.tint}
                    />
                </Pressable>
            </View>
        </View>
    )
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

    useHoldApp(!!current)

    // Montata solo quando serve: cosi' sta sopra le finestre gia' aperte.
    if (!current) return null
    const colors = getColors(theme)
    const { id, title, message, buttons, fields } = current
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
                    {fields.map((field) => (
                        <CopyField key={field.label} theme={theme} {...field} />
                    ))}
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
    field: { marginTop: 14 },
    fieldLabel: { fontSize: 12, fontWeight: "600", marginBottom: 6 },
    fieldBox: {
        flexDirection: "row",
        alignItems: "center",
        borderRadius: 10,
        borderWidth: 1,
    },
    fieldValue: {
        flex: 1,
        fontSize: 16,
        paddingVertical: 12,
        paddingLeft: 14,
    },
    fieldCopy: { paddingVertical: 12, paddingHorizontal: 16 },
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
