// Riquadro "qualcosa non e' andato come doveva" (vedi services/feedback) e
// casella per scrivere allo sviluppatore, usata anche nelle Impostazioni.
import { testi } from "../testi"
import React, { useEffect, useState } from "react"
import {
    Modal,
    Pressable,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native"
import { getColors, type ThemeMode } from "../constants/colors"
import { useHoldApp } from "../services/appBusy"
import { Feedback, type Shown } from "../services/feedback"
import { AppIcon } from "./AppIcon"
import { ModalOverlay } from "./ModalOverlay"
import { ActionButton, toast } from "./ui"

async function send(anomaly: Shown | null, message: string): Promise<boolean> {
    try {
        await Feedback.send(anomaly, message)
        toast.success(testi.feedbackPrompt.grazieLaSegnalazioneArrivaAllo)
        return true
    } catch {
        toast.error(testi.feedbackPrompt.segnalazioneNonInviataRiprova)
        return false
    }
}

/** Casella di testo con il suo pulsante. */
export const FeedbackBox: React.FC<{
    theme: ThemeMode
    anomaly?: Shown | null
    autoFocus?: boolean
    onSent?: () => void
}> = ({ theme, anomaly = null, autoFocus, onSent }) => {
    const colors = getColors(theme)
    const [message, setMessage] = useState("")
    const [sending, setSending] = useState(false)
    useHoldApp(message.length > 0)

    return (
        <>
            <TextInput
                value={message}
                onChangeText={setMessage}
                autoFocus={autoFocus}
                multiline
                maxLength={2000}
                accessibilityLabel={testi.feedbackPrompt.descriviIlProblema}
                placeholder={testi.feedbackPrompt.cosaStaviFacendoECosa}
                placeholderTextColor={colors.textSecondary}
                style={[
                    styles.input,
                    {
                        backgroundColor: colors.cardAlt,
                        borderColor: colors.border,
                        color: colors.textPrimary,
                    },
                ]}
            />
            <Text style={[styles.note, { color: colors.textSecondary }]}>
                {testi.feedbackPrompt.parteAncheIlLogDell}
            </Text>
            <ActionButton
                label={testi.comuni.invia}
                icon="send"
                theme={theme}
                loading={sending}
                disabled={message.trim().length < 3}
                onPress={async () => {
                    setSending(true)
                    const ok = await send(anomaly, message)
                    setSending(false)
                    if (!ok) return
                    setMessage("")
                    onSent?.()
                }}
                style={styles.action}
            />
        </>
    )
}

export const FeedbackPrompt: React.FC<{
    theme: ThemeMode
    bottomOffset: number
}> = ({ theme, bottomOffset }) => {
    const colors = getColors(theme)
    const [anomaly, setAnomaly] = useState<Shown | null>(null)
    const [writing, setWriting] = useState<Shown | null>(null)
    const [sending, setSending] = useState(false)
    useHoldApp(!!writing)

    /** Casella spuntata: conta solo quando il riquadro si chiude. */
    const [never, setNever] = useState(false)

    useEffect(() => Feedback.subscribe(setAnomaly), [])

    const close = () => {
        Feedback.dismiss()
        if (!never) return
        setNever(false)
        Feedback.setEnabled(false)
        toast.info(testi.feedbackPrompt.vaBenePuoiRiattivarliDa)
    }

    const link = (label: string, onPress: () => void) => (
        <Pressable
            onPress={onPress}
            accessibilityRole="button"
            style={({ pressed }) => [
                styles.link,
                {
                    borderColor: colors.textSecondary,
                    opacity: pressed ? 0.6 : 1,
                },
            ]}
        >
            <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[styles.linkText, { color: colors.textPrimary }]}
            >
                {label}
            </Text>
        </Pressable>
    )
    const story = (a: Shown) => (
        <>
            <Text style={[styles.text, { color: colors.textPrimary }]}>
                {a.happened}
            </Text>
            <Text style={[styles.text, { color: colors.warning }]}>
                {a.wrong}
            </Text>
        </>
    )
    const card = {
        backgroundColor: colors.card,
        borderColor: colors.border,
    }

    return (
        <>
            {anomaly && !writing && (
                <View
                    style={[styles.anchor, { bottom: bottomOffset }]}
                    pointerEvents="box-none"
                >
                    <View
                        accessibilityLiveRegion="polite"
                        style={[styles.card, card]}
                    >
                        <Text
                            style={[
                                styles.title,
                                { color: colors.textPrimary },
                            ]}
                        >
                            {testi.feedbackPrompt.qualcosaNonEAndato}
                        </Text>
                        {story(anomaly)}
                        <ActionButton
                            label={testi.feedbackPrompt.segnalaIlProblema}
                            icon="send"
                            theme={theme}
                            loading={sending}
                            onPress={async () => {
                                setSending(true)
                                if (await send(anomaly, "")) close()
                                setSending(false)
                            }}
                            style={styles.action}
                        />
                        <ActionButton
                            label={testi.feedbackPrompt.aggiungiUnMessaggio}
                            variant="secondary"
                            theme={theme}
                            disabled={sending}
                            onPress={() => {
                                setWriting(anomaly)
                                close()
                            }}
                            style={styles.second}
                        />
                        <Pressable
                            onPress={() => setNever((v) => !v)}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: never }}
                            style={styles.never}
                        >
                            <View
                                style={[
                                    styles.box,
                                    {
                                        borderColor: never
                                            ? colors.accent
                                            : colors.textSecondary,
                                        backgroundColor: never
                                            ? colors.accent
                                            : "transparent",
                                    },
                                ]}
                            >
                                {never && (
                                    <AppIcon
                                        name="check"
                                        size={12}
                                        color="#FFFFFF"
                                    />
                                )}
                            </View>
                            <Text
                                style={[
                                    styles.neverText,
                                    { color: colors.textPrimary },
                                ]}
                            >
                                {
                                    testi.feedbackPrompt
                                        .nonMostrarePiuQuestiAvvisi
                                }
                            </Text>
                        </Pressable>
                        <View style={styles.links}>
                            {link(testi.comuni.chiudi, close)}
                        </View>
                    </View>
                </View>
            )}
            {writing && (
                <Modal
                    visible
                    transparent
                    animationType="fade"
                    onRequestClose={() => setWriting(null)}
                >
                    <ModalOverlay>
                        <View style={[styles.card, card]}>
                            {story(writing)}
                            <FeedbackBox
                                theme={theme}
                                anomaly={writing}
                                autoFocus
                                onSent={() => setWriting(null)}
                            />
                            <View style={styles.links}>
                                {link(testi.comuni.annulla, () =>
                                    setWriting(null),
                                )}
                            </View>
                        </View>
                    </ModalOverlay>
                </Modal>
            )}
        </>
    )
}

const styles = StyleSheet.create({
    anchor: { position: "absolute", left: 0, right: 0, padding: 12 },
    card: {
        width: "100%",
        maxWidth: 480,
        alignSelf: "center",
        borderRadius: 16,
        borderWidth: 1,
        padding: 16,
        elevation: 8,
    },
    title: { fontSize: 16, fontWeight: "bold" },
    text: { fontSize: 13.5, lineHeight: 19, marginTop: 6 },
    note: { fontSize: 12, lineHeight: 17, marginTop: 8 },
    input: {
        borderWidth: 1,
        borderRadius: 12,
        minHeight: 84,
        padding: 12,
        marginTop: 8,
        fontSize: 15,
        textAlignVertical: "top",
    },
    action: { marginTop: 12 },
    second: { marginTop: 8 },
    never: {
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        minHeight: 44,
        marginTop: 16,
    },
    box: {
        width: 22,
        height: 22,
        borderRadius: 6,
        borderWidth: 2,
        alignItems: "center",
        justifyContent: "center",
    },
    neverText: { fontSize: 14, flexShrink: 1 },
    links: { flexDirection: "row", gap: 8, marginTop: 8 },
    link: {
        flex: 1,
        minHeight: 46,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1,
        borderRadius: 12,
        paddingHorizontal: 8,
    },
    linkText: { fontSize: 14, fontWeight: "600" },
})
