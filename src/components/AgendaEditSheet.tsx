// Bottom sheet to move, cancel, restore or add compiti and verifiche.
// Edits are personal: they are saved on the phone and never sent to Axios.
import { riempi, testi } from "../testi"
import React, { useContext, useEffect, useMemo, useState } from "react"
import {
    KeyboardAvoidingView,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native"
import { SafeAreaInsetsContext } from "react-native-safe-area-context"
import { getColors, type ThemeMode } from "../constants/colors"
import {
    AgendaEdits,
    agendaLabel,
    type AgendaItem,
    type AgendaKind,
} from "../services/agendaEdits"
import { AppIcon } from "./AppIcon"
import { PressableScale } from "./ui"

export type AgendaSheetTarget =
    | { type: "item"; kind: AgendaKind; item: AgendaItem }
    | { type: "add"; date: string }

const pad = (n: number) => (n < 10 ? "0" + n : String(n))
export const toDdMmYyyy = (d: Date) =>
    pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + "/" + d.getFullYear()
const fromDdMmYyyy = (s?: string): Date | null => {
    const m = String(s ?? "").match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
    if (!m) return null
    return new Date(+m[3], +m[2] - 1, +m[1], 12)
}
const longDate = (s?: string) => {
    const d = fromDdMmYyyy(s)
    if (!d) return s ?? ""
    const t = d.toLocaleDateString("it-IT", {
        weekday: "long",
        day: "numeric",
        month: "long",
    })
    return t.charAt(0).toUpperCase() + t.slice(1)
}

/** Small month calendar to pick a date. */
const DatePicker: React.FC<{
    value: string
    onChange: (v: string) => void
    theme: ThemeMode
    highlight?: string
}> = ({ value, onChange, theme, highlight }) => {
    const colors = getColors(theme)
    const selected = fromDdMmYyyy(value) ?? new Date()
    const [month, setMonth] = useState(
        () => new Date(selected.getFullYear(), selected.getMonth(), 1, 12),
    )
    const y = month.getFullYear()
    const m = month.getMonth()
    const first = new Date(y, m, 1).getDay()
    const offset = first === 0 ? 6 : first - 1
    const days = new Date(y, m + 1, 0).getDate()
    const cells: (number | null)[] = []
    for (let i = 0; i < offset; i++) cells.push(null)
    for (let d = 1; d <= days; d++) cells.push(d)
    while (cells.length % 7) cells.push(null)
    const today = toDdMmYyyy(new Date())
    const label = month.toLocaleDateString("it-IT", {
        month: "long",
        year: "numeric",
    })

    return (
        <View
            style={[
                styles.picker,
                { borderColor: colors.border, backgroundColor: colors.cardAlt },
            ]}
        >
            <View style={styles.pickerHead}>
                <PressableScale
                    onPress={() => setMonth(new Date(y, m - 1, 1, 12))}
                    accessibilityLabel={testi.agendaEditSheet.mesePrecedente}
                    style={styles.pickerNav}
                >
                    <AppIcon
                        name="chevron-left"
                        size={13}
                        color={colors.textPrimary}
                    />
                </PressableScale>
                <Text
                    style={[styles.pickerTitle, { color: colors.textPrimary }]}
                >
                    {label.charAt(0).toUpperCase() + label.slice(1)}
                </Text>
                <PressableScale
                    onPress={() => setMonth(new Date(y, m + 1, 1, 12))}
                    accessibilityLabel={testi.agendaEditSheet.meseSuccessivo}
                    style={styles.pickerNav}
                >
                    <AppIcon
                        name="chevron-right"
                        size={13}
                        color={colors.textPrimary}
                    />
                </PressableScale>
            </View>
            <View style={styles.pickerRow}>
                {["L", "M", "M", "G", "V", "S", "D"].map((d, i) => (
                    <Text
                        key={i}
                        style={[
                            styles.pickerDow,
                            { color: colors.textSecondary },
                        ]}
                    >
                        {d}
                    </Text>
                ))}
            </View>
            {Array.from({ length: cells.length / 7 }).map((_, r) => (
                <View key={r} style={styles.pickerRow}>
                    {cells.slice(r * 7, r * 7 + 7).map((d, i) => {
                        if (!d)
                            return <View key={i} style={styles.pickerCell} />
                        const key = pad(d) + "/" + pad(m + 1) + "/" + y
                        const isSel = key === value
                        const isMark = key === highlight
                        return (
                            <Pressable
                                key={i}
                                onPress={() => onChange(key)}
                                accessibilityLabel={longDate(key)}
                                style={[
                                    styles.pickerCell,
                                    styles.pickerDay,
                                    isMark &&
                                        !isSel && {
                                            borderColor: colors.textSecondary,
                                            borderStyle: "dashed",
                                            borderWidth: 1,
                                        },
                                    key === today &&
                                        !isSel && {
                                            borderColor: colors.tint,
                                            borderWidth: 1,
                                        },
                                    isSel && { backgroundColor: colors.accent },
                                ]}
                            >
                                <Text
                                    style={{
                                        color: isSel
                                            ? "#FFFFFF"
                                            : colors.textPrimary,
                                        fontWeight: isSel ? "800" : "600",
                                        fontSize: 13,
                                    }}
                                >
                                    {d}
                                </Text>
                            </Pressable>
                        )
                    })}
                </View>
            ))}
        </View>
    )
}

export const AgendaEditSheet: React.FC<{
    target: AgendaSheetTarget | null
    onClose: () => void
    subjects: string[]
    theme?: ThemeMode
}> = ({ target, onClose, subjects, theme = "dark" }) => {
    // Il pannello arriva al bordo: sotto ci sono i tasti di Android.
    const bottomInset = useContext(SafeAreaInsetsContext)?.bottom ?? 0
    const colors = getColors(theme)
    const visible = target !== null

    const item = target?.type === "item" ? target.item : null
    const meta = item?._agenda
    const isAdded = meta?.status === "added"
    const original = meta?.original ?? item
    const currentDate =
        meta?.status === "moved-away" ? meta.edit?.date : item?.perGiorno

    // Form state (add / edit an added item / move).
    const [kind, setKind] = useState<AgendaKind>("verifica")
    const [materia, setMateria] = useState("")
    const [text, setText] = useState("")
    const [date, setDate] = useState(toDdMmYyyy(new Date()))
    const [busy, setBusy] = useState(false)

    useEffect(() => {
        if (!target) return
        setBusy(false)
        if (target.type === "add") {
            setKind("verifica")
            setMateria("")
            setText("")
            setDate(target.date)
        } else {
            setKind(target.kind)
            setMateria(target.item.materia ?? "")
            setText(
                (target.kind === "compito"
                    ? target.item.compito
                    : target.item.verifica) ?? "",
            )
            setDate(currentDate ?? toDdMmYyyy(new Date()))
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [target])

    const suggestions = useMemo(() => {
        const q = materia.trim().toLowerCase()
        return subjects
            .filter((s) => s && (!q || s.toLowerCase().includes(q)))
            .filter((s) => s.toLowerCase() !== q)
            .slice(0, 8)
    }, [subjects, materia])

    const run = async (fn: () => Promise<unknown>) => {
        setBusy(true)
        try {
            await fn()
            onClose()
        } catch (e) {
            console.warn("agenda edit:", e)
            setBusy(false)
        }
    }

    const noun =
        kind === "compito"
            ? testi.agendaEditSheet.compitoMinuscolo
            : testi.agendaEditSheet.verificaMinuscolo
    const canSaveForm = materia.trim().length > 0 && !busy

    const button = (
        label: string,
        icon: string,
        onPress: () => void,
        tone: "primary" | "danger" | "neutral" = "neutral",
        disabled = false,
    ) => {
        const bg =
            tone === "primary"
                ? colors.accent
                : tone === "danger"
                  ? colors.danger + "1A"
                  : colors.cardAlt
        const fg =
            tone === "primary"
                ? "#FFFFFF"
                : tone === "danger"
                  ? colors.danger
                  : colors.textPrimary
        return (
            <PressableScale
                onPress={onPress}
                disabled={disabled}
                accessibilityRole="button"
                style={[
                    styles.button,
                    {
                        backgroundColor: bg,
                        borderColor:
                            tone === "danger" ? colors.danger : colors.border,
                        opacity: disabled ? 0.45 : 1,
                    },
                ]}
            >
                <AppIcon name={icon} size={14} color={fg} />
                <Text style={[styles.buttonText, { color: fg }]}>{label}</Text>
            </PressableScale>
        )
    }

    const label = (t: string) => (
        <Text style={[styles.label, { color: colors.textSecondary }]}>{t}</Text>
    )

    const inputStyle = [
        styles.input,
        {
            color: colors.textPrimary,
            borderColor: colors.border,
            backgroundColor: colors.cardAlt,
        },
    ]

    const renderForm = () => (
        <>
            {target?.type === "add" && (
                <View
                    style={[
                        styles.segments,
                        { backgroundColor: colors.cardAlt },
                    ]}
                >
                    {(["verifica", "compito"] as AgendaKind[]).map((k) => (
                        <PressableScale
                            key={k}
                            onPress={() => setKind(k)}
                            accessibilityRole="tab"
                            accessibilityState={{ selected: kind === k }}
                            style={[
                                styles.segment,
                                kind === k && {
                                    backgroundColor: colors.accent,
                                },
                            ]}
                        >
                            <Text
                                style={{
                                    color:
                                        kind === k
                                            ? "#FFFFFF"
                                            : colors.textSecondary,
                                    fontWeight: "700",
                                }}
                            >
                                {k === "verifica"
                                    ? testi.comuni.verifica
                                    : testi.agendaEditSheet.compito}
                            </Text>
                        </PressableScale>
                    ))}
                </View>
            )}
            {label(testi.agendaEditSheet.materia)}
            <TextInput
                value={materia}
                onChangeText={setMateria}
                placeholder="Es. Matematica"
                placeholderTextColor={colors.textSecondary}
                style={inputStyle}
                autoCapitalize="words"
            />
            {suggestions.length > 0 && (
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={styles.chips}
                >
                    {suggestions.map((s) => (
                        <PressableScale
                            key={s}
                            onPress={() => setMateria(s)}
                            style={[
                                styles.chip,
                                { borderColor: colors.border },
                            ]}
                        >
                            <Text
                                style={{
                                    color: colors.textPrimary,
                                    fontSize: 12,
                                }}
                            >
                                {s}
                            </Text>
                        </PressableScale>
                    ))}
                </ScrollView>
            )}
            {label(
                kind === "compito"
                    ? testi.comuni.compito
                    : "ARGOMENTO (FACOLTATIVO)",
            )}
            <TextInput
                value={text}
                onChangeText={setText}
                placeholder={
                    kind === "compito"
                        ? testi.agendaEditSheet.esEserciziPag120
                        : "Es. Derivate"
                }
                placeholderTextColor={colors.textSecondary}
                style={[inputStyle, { minHeight: 44 }]}
                multiline
            />
            {label(testi.agendaEditSheet.data)}
            <DatePicker value={date} onChange={setDate} theme={theme} />
            <Text style={[styles.dateLine, { color: colors.textPrimary }]}>
                {longDate(date)}
            </Text>
        </>
    )

    const renderItem = () => {
        if (!item || target?.type !== "item") return null
        const k = target.kind
        const status = meta?.status ?? "registro"
        const edited = status !== "registro"
        return (
            <>
                <View
                    style={[
                        styles.summary,
                        {
                            backgroundColor: colors.cardAlt,
                            borderColor: colors.border,
                        },
                    ]}
                >
                    <Text
                        style={[
                            styles.summaryText,
                            { color: colors.textPrimary },
                        ]}
                    >
                        {(k === "compito"
                            ? original?.compito
                            : original?.verifica) ||
                            (k === "verifica"
                                ? testi.comuni.verifica
                                : testi.agendaEditSheet.compito)}
                    </Text>
                    <Text
                        style={[
                            styles.summaryNote,
                            { color: colors.textSecondary },
                        ]}
                    >
                        {riempi(testi.agendaEditSheet.sulRegistro, {
                            longDate: longDate(original?.perGiorno),
                        })}
                    </Text>
                    {edited && (
                        <Text
                            style={[
                                styles.summaryNote,
                                { color: colors.warning },
                            ]}
                        >
                            {agendaLabel(item)}
                        </Text>
                    )}
                </View>

                {label(testi.agendaEditSheet.spostaAUnAltraData)}
                <DatePicker
                    value={date}
                    onChange={setDate}
                    theme={theme}
                    highlight={original?.perGiorno}
                />
                <Text style={[styles.dateLine, { color: colors.textPrimary }]}>
                    {longDate(date)}
                </Text>
                {button(
                    date === original?.perGiorno
                        ? testi.agendaEditSheet.riportaAllaDataDelRegistro
                        : riempi(testi.agendaEditSheet.spostaA, {
                              valore: longDate(date).toLowerCase(),
                          }),
                    "calendar",
                    () => run(() => AgendaEdits.move(k, original, date)),
                    "primary",
                    busy || (date === currentDate && status !== "cancelled"),
                )}
                {status !== "cancelled" &&
                    button(
                        k === "compito"
                            ? testi.agendaEditSheet.segnaCompitoAnnullato
                            : testi.agendaEditSheet.segnaVerificaAnnullata,
                        "ban",
                        () => run(() => AgendaEdits.cancel(k, original)),
                        "danger",
                        busy,
                    )}
                {edited &&
                    button(
                        testi.agendaEditSheet.annullaLeModificheComeSul,
                        "undo",
                        () => run(() => AgendaEdits.restore(k, original)),
                        "neutral",
                        busy,
                    )}
            </>
        )
    }

    const title =
        target?.type === "add"
            ? testi.comuni.aggiungi
            : isAdded
              ? kind === "compito"
                  ? testi.agendaEditSheet.modificaCompitoAggiunto
                  : testi.agendaEditSheet.modificaVerificaAggiunta
              : (item?.materia || "").toString()

    return (
        <Modal
            visible={visible}
            transparent
            animationType="slide"
            onRequestClose={onClose}
        >
            <KeyboardAvoidingView style={styles.backdrop} behavior="padding">
                <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
                <View style={[styles.sheet, { backgroundColor: colors.card }]}>
                    <View style={styles.header}>
                        <View style={{ flex: 1 }}>
                            <Text
                                style={[
                                    styles.kicker,
                                    { color: colors.textSecondary },
                                ]}
                            >
                                {target?.type === "add"
                                    ? testi.agendaEditSheet.nuovaAttivita
                                    : noun.toUpperCase()}
                            </Text>
                            <Text
                                numberOfLines={1}
                                style={[
                                    styles.title,
                                    { color: colors.textPrimary },
                                ]}
                            >
                                {title}
                            </Text>
                        </View>
                        <PressableScale
                            onPress={onClose}
                            accessibilityLabel={testi.comuni.chiudi}
                            style={styles.close}
                        >
                            <AppIcon
                                name="times"
                                size={18}
                                color={colors.textSecondary}
                            />
                        </PressableScale>
                    </View>
                    <ScrollView
                        keyboardShouldPersistTaps="handled"
                        contentContainerStyle={{
                            paddingBottom: 24 + bottomInset,
                        }}
                    >
                        {target?.type === "add" || isAdded ? (
                            <>
                                {renderForm()}
                                {button(
                                    target?.type === "add"
                                        ? riempi(
                                              testi.agendaEditSheet.aggiungi,
                                              { noun },
                                          )
                                        : testi.agendaEditSheet.salvaModifiche,
                                    "check",
                                    () =>
                                        run(() =>
                                            AgendaEdits.saveAdded(
                                                { kind, materia, text, date },
                                                isAdded
                                                    ? meta?.edit?.id
                                                    : undefined,
                                            ),
                                        ),
                                    "primary",
                                    !canSaveForm,
                                )}
                                {isAdded &&
                                    meta?.edit &&
                                    button(
                                        testi.comuni.elimina,
                                        "trash",
                                        () =>
                                            run(() =>
                                                AgendaEdits.remove(
                                                    meta.edit!.id,
                                                ),
                                            ),
                                        "danger",
                                        busy,
                                    )}
                            </>
                        ) : (
                            renderItem()
                        )}
                        <Text
                            style={[
                                styles.footnote,
                                { color: colors.textSecondary },
                            ]}
                        >
                            {testi.agendaEditSheet.leModificheRestanoSoloSu}
                        </Text>
                    </ScrollView>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    )
}

const styles = StyleSheet.create({
    backdrop: {
        flex: 1,
        justifyContent: "flex-end",
        backgroundColor: "rgba(0,0,0,0.5)",
    },
    sheet: {
        maxHeight: "92%",
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        paddingHorizontal: 16,
        paddingTop: 14,
    },
    header: { flexDirection: "row", alignItems: "center", marginBottom: 10 },
    kicker: { fontSize: 11, fontWeight: "800", letterSpacing: 0.6 },
    title: { fontSize: 18, fontWeight: "800", marginTop: 2 },
    close: { padding: 8 },
    label: {
        fontSize: 11,
        fontWeight: "700",
        letterSpacing: 0.6,
        marginTop: 14,
        marginBottom: 6,
    },
    input: {
        borderWidth: 1,
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
        fontSize: 15,
    },
    chips: { gap: 8, paddingTop: 8 },
    chip: {
        borderWidth: 1,
        borderRadius: 14,
        paddingHorizontal: 10,
        paddingVertical: 5,
    },
    segments: { flexDirection: "row", borderRadius: 12, padding: 4 },
    segment: {
        flex: 1,
        alignItems: "center",
        paddingVertical: 9,
        borderRadius: 9,
    },
    summary: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 4 },
    summaryText: { fontSize: 15, fontWeight: "700" },
    summaryNote: { fontSize: 12, fontWeight: "600" },
    dateLine: { fontSize: 14, fontWeight: "700", marginTop: 8 },
    button: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        borderRadius: 12,
        borderWidth: 1,
        paddingVertical: 12,
        marginTop: 12,
    },
    buttonText: { fontSize: 14, fontWeight: "700" },
    footnote: { fontSize: 11, textAlign: "center", marginTop: 14 },
    picker: { borderWidth: 1, borderRadius: 12, padding: 8 },
    pickerHead: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        marginBottom: 4,
    },
    pickerNav: { padding: 8 },
    pickerTitle: { fontSize: 14, fontWeight: "800" },
    pickerRow: { flexDirection: "row" },
    pickerDow: {
        flex: 1,
        textAlign: "center",
        fontSize: 11,
        fontWeight: "700",
        paddingVertical: 4,
    },
    pickerCell: { flex: 1, height: 36, margin: 1 },
    pickerDay: {
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 8,
    },
})
