// Dialog shown when an error report was saved: explains what the log
// contains and lets the user send it, keep it for later, or always send.
import { testi } from "../testi"
import React, { useEffect, useState } from "react"
import { Modal, ScrollView, StyleSheet, Text, View } from "react-native"
import { getColors, type ThemeMode } from "../constants/colors"
import {
    ErrorReporter,
    LOG_CONTENTS,
    LOG_EXCLUDED,
    type ReportMeta,
} from "../services/diagnostics"
import { AppIcon } from "./AppIcon"
import { PressableScale, toast } from "./ui"

/** Bullet list of what a log contains (also used in Settings). */
export const LogContentsNotice: React.FC<{ theme: ThemeMode }> = ({
    theme,
}) => {
    const colors = getColors(theme)
    return (
        <View style={styles.noticeBox}>
            {LOG_CONTENTS.map((line) => (
                <View key={line} style={styles.bulletRow}>
                    <Text style={[styles.bullet, { color: colors.accent }]}>
                        •
                    </Text>
                    <Text
                        style={[
                            styles.noticeText,
                            { color: colors.textSecondary },
                        ]}
                    >
                        {line}
                    </Text>
                </View>
            ))}
            <View style={styles.bulletRow}>
                <AppIcon name="lock" size={12} color={colors.success} />
                <Text style={[styles.noticeText, { color: colors.success }]}>
                    {LOG_EXCLUDED}
                </Text>
            </View>
        </View>
    )
}

export const ErrorReportDialog: React.FC<{ theme: ThemeMode }> = ({
    theme,
}) => {
    const colors = getColors(theme)
    const [report, setReport] = useState<ReportMeta | null>(null)
    const [showContents, setShowContents] = useState(false)
    const [raw, setRaw] = useState<string | null>(null)
    const [always, setAlways] = useState(false)
    const [busy, setBusy] = useState(false)

    useEffect(
        () =>
            ErrorReporter.subscribe((r) => {
                setReport(r)
                setShowContents(false)
                setRaw(null)
                setAlways(false)
            }),
        [],
    )

    if (!report) return null

    const close = () => ErrorReporter.dismissPrompt()

    const sendNow = async () => {
        setBusy(true)
        try {
            if (always) await ErrorReporter.setAutoSend(true)
            await ErrorReporter.queue([report.id])
            const still = (await ErrorReporter.list()).some(
                (m) => m.id === report.id,
            )
            if (still) {
                toast.info(
                    testi.errorReportDialog
                        .laSegnalazionePartiraAppenaPossibile,
                )
            } else {
                toast.success(testi.errorReportDialog.segnalazioneInviataGrazie)
            }
        } finally {
            setBusy(false)
            close()
        }
    }

    const toggleRaw = async () => {
        if (raw !== null) return setRaw(null)
        const text = (await ErrorReporter.read(report.id)) ?? ""
        try {
            setRaw(JSON.stringify(JSON.parse(text), null, 1).slice(0, 30000))
        } catch {
            setRaw(text.slice(0, 30000))
        }
    }

    const crashed = report.title === "crash"

    return (
        <Modal transparent animationType="fade" onRequestClose={close}>
            <View style={styles.backdrop}>
                <View
                    style={[
                        styles.card,
                        {
                            backgroundColor: colors.card,
                            borderColor: colors.border,
                        },
                    ]}
                >
                    <ScrollView
                        style={{ flexGrow: 0 }}
                        contentContainerStyle={{ paddingBottom: 4 }}
                    >
                        <View style={styles.headRow}>
                            <View
                                style={[
                                    styles.iconWrap,
                                    { backgroundColor: colors.danger + "22" },
                                ]}
                            >
                                <AppIcon
                                    name="bug"
                                    size={18}
                                    color={colors.danger}
                                />
                            </View>
                            <Text
                                style={[
                                    styles.title,
                                    { color: colors.textPrimary },
                                ]}
                            >
                                {crashed
                                    ? testi.errorReportDialog.lAppSiEChiusa
                                    : testi.errorReportDialog
                                          .qualcosaEAndatoStorto}
                            </Text>
                        </View>

                        <Text
                            style={[styles.body, { color: colors.textPrimary }]}
                        >
                            {
                                testi.errorReportDialog
                                    .vuoiInviareUnaSegnalazioneAllo
                            }
                        </Text>

                        <PressableScale
                            onPress={() => setShowContents((v) => !v)}
                            style={styles.linkRow}
                            accessibilityRole="button"
                        >
                            <AppIcon
                                name={
                                    showContents ? "caret-down" : "caret-right"
                                }
                                size={12}
                                color={colors.accent}
                            />
                            <Text
                                style={[styles.link, { color: colors.accent }]}
                            >
                                {testi.errorReportDialog.cosaContiene}
                            </Text>
                        </PressableScale>
                        {showContents && (
                            <>
                                <LogContentsNotice theme={theme} />
                                <View
                                    style={[
                                        styles.errorBox,
                                        { backgroundColor: colors.background },
                                    ]}
                                >
                                    <Text
                                        style={[
                                            styles.errorText,
                                            { color: colors.textPrimary },
                                        ]}
                                        selectable
                                    >
                                        {report.message}
                                    </Text>
                                </View>

                                <PressableScale
                                    onPress={toggleRaw}
                                    style={styles.linkRow}
                                    accessibilityRole="button"
                                >
                                    <AppIcon
                                        name="file-text-o"
                                        size={12}
                                        color={colors.accent}
                                    />
                                    <Text
                                        style={[
                                            styles.link,
                                            { color: colors.accent },
                                        ]}
                                    >
                                        {raw === null
                                            ? testi.errorReportDialog
                                                  .mostraTutto
                                            : testi.errorReportDialog.nascondi}
                                    </Text>
                                </PressableScale>
                                {raw !== null && (
                                    <ScrollView
                                        style={[
                                            styles.rawBox,
                                            {
                                                backgroundColor:
                                                    colors.background,
                                            },
                                        ]}
                                        nestedScrollEnabled
                                    >
                                        <Text
                                            style={[
                                                styles.rawText,
                                                {
                                                    color: colors.textSecondary,
                                                },
                                            ]}
                                            selectable
                                        >
                                            {raw}
                                        </Text>
                                    </ScrollView>
                                )}
                            </>
                        )}

                        <PressableScale
                            onPress={() => setAlways((v) => !v)}
                            style={styles.checkRow}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: always }}
                        >
                            <View
                                style={[
                                    styles.checkbox,
                                    {
                                        borderColor: always
                                            ? colors.accent
                                            : colors.textSecondary,
                                        backgroundColor: always
                                            ? colors.accent
                                            : "transparent",
                                    },
                                ]}
                            >
                                {always && (
                                    <AppIcon
                                        name="check"
                                        size={11}
                                        color="#FFFFFF"
                                    />
                                )}
                            </View>
                            <Text
                                style={[
                                    styles.checkText,
                                    { color: colors.textPrimary },
                                ]}
                            >
                                {
                                    testi.errorReportDialog
                                        .inviaSempreInAutomaticoSenza
                                }
                            </Text>
                        </PressableScale>

                        <Text
                            style={[
                                styles.footnote,
                                { color: colors.textSecondary },
                            ]}
                        >
                            {testi.errorReportDialog.seNonLaInviiResta}
                        </Text>
                    </ScrollView>

                    <View style={styles.actions}>
                        <PressableScale
                            onPress={close}
                            disabled={busy}
                            style={[
                                styles.btn,
                                { backgroundColor: colors.background },
                            ]}
                            accessibilityRole="button"
                        >
                            <Text
                                style={[
                                    styles.btnText,
                                    { color: colors.textPrimary },
                                ]}
                            >
                                {testi.comuni.nonOra}
                            </Text>
                        </PressableScale>
                        <PressableScale
                            onPress={sendNow}
                            disabled={busy}
                            style={[
                                styles.btn,
                                { backgroundColor: colors.accent },
                            ]}
                            accessibilityRole="button"
                        >
                            <Text style={[styles.btnText, { color: "#FFF" }]}>
                                {busy
                                    ? testi.comuni.invioInCorso
                                    : testi.comuni.invia}
                            </Text>
                        </PressableScale>
                    </View>
                </View>
            </View>
        </Modal>
    )
}

const styles = StyleSheet.create({
    backdrop: {
        flex: 1,
        backgroundColor: "rgba(0,0,0,0.6)",
        justifyContent: "center",
        padding: 20,
    },
    card: {
        borderRadius: 18,
        borderWidth: 1,
        padding: 18,
        maxHeight: "88%",
    },
    headRow: { flexDirection: "row", alignItems: "center", gap: 12 },
    iconWrap: {
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: "center",
        justifyContent: "center",
    },
    title: { flex: 1, fontSize: 18, fontWeight: "800" },
    errorBox: { borderRadius: 10, padding: 10, marginTop: 14 },
    errorText: { fontSize: 13, fontFamily: "monospace" },
    body: { fontSize: 14, lineHeight: 20, marginTop: 12 },
    linkRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        marginTop: 12,
        alignSelf: "flex-start",
    },
    link: { fontSize: 13, fontWeight: "700" },
    noticeBox: { marginTop: 8, gap: 6 },
    bulletRow: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
    bullet: { fontSize: 13, lineHeight: 18 },
    noticeText: { flex: 1, fontSize: 12, lineHeight: 17 },
    rawBox: { maxHeight: 220, borderRadius: 8, padding: 8, marginTop: 8 },
    rawText: { fontSize: 10, fontFamily: "monospace" },
    checkRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        marginTop: 16,
    },
    checkbox: {
        width: 20,
        height: 20,
        borderRadius: 5,
        borderWidth: 2,
        alignItems: "center",
        justifyContent: "center",
    },
    checkText: { flex: 1, fontSize: 13 },
    footnote: { fontSize: 11, lineHeight: 16, marginTop: 12 },
    actions: { flexDirection: "row", gap: 10, marginTop: 16 },
    btn: {
        flex: 1,
        paddingVertical: 13,
        borderRadius: 12,
        alignItems: "center",
    },
    btnText: { fontSize: 15, fontWeight: "800" },
})
