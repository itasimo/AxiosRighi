import { AppIcon } from "../components/AppIcon"
import React, { useEffect, useState } from "react"
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    RefreshControl,
    TouchableOpacity,
    ActivityIndicator,
} from "react-native"
import { SkeletonList } from "../components/ui"
import { ApiService } from "../services/apiService"
import { StorageService, UserSettings } from "../services/storage"
import { UniversalCard } from "../components/UniversalCard"
import { WidgetSyncService } from "../services/widgetSync"
import { getColors } from "../constants/colors"
import { getSchoolYearRange, clampToSchoolYear } from "../utils/schoolYear"
import { calcoloIndicator } from "../utils/flags"
import { getSubjectColor } from "../utils/colorHasher"
import {
    HOME_WIDGET_META,
    WIDGET_LINKED_SECTION,
    HOME_WIDGET_COUNTS,
} from "../constants/sections"

const TIMELINE_TAB: { [key: string]: string } = {
    Verifica: "Compiti",
    Compito: "Compiti",
    Voto: "Voti",
    Annotazione: "Annotazioni",
    Nota: "Note",
    Assenza: "Assenze",
    Ritardo: "Assenze",
    "Uscita anticipata": "Assenze",
    Argomento: "Argomenti",
}

const startOfDay = (value: Date): Date => {
    const date = new Date(value)
    date.setHours(12, 0, 0, 0)
    return date
}

const shiftDay = (value: Date, delta: number): Date => {
    const date = startOfDay(value)
    date.setDate(date.getDate() + delta)
    return date
}

const isSameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()

const capitalize = (value: string) =>
    value ? value.charAt(0).toUpperCase() + value.slice(1) : ""

const timelineContent = (event: any): string => {
    if (event?.descrizione) return event.descrizione
    const ora = Array.isArray(event?.ora) ? event.ora : []
    if (ora[1]) return `${ora[1]}${ora[0] ? ` (ora ${ora[0]})` : ""}`
    return "Nessun dettaglio disponibile."
}

const parseDateMs = (value?: string): number => {
    if (!value) return 0
    const parts = value.split("/")
    if (parts.length === 3) {
        return new Date(
            parseInt(parts[2]),
            parseInt(parts[1]) - 1,
            parseInt(parts[0]),
        ).getTime()
    }
    const parsed = new Date(value).getTime()
    return isNaN(parsed) ? 0 : parsed
}

const parseScore = (value: string): { score: number; valid: boolean } => {
    if (!value) return { score: 0, valid: false }
    const clean = value.trim().replace(",", ".")
    const num = parseFloat(clean)
    if (!isNaN(num) && /^[0-9]+(\.[0-9]+)?$/.test(clean)) {
        return { score: num, valid: true }
    }
    if (clean.endsWith("+")) {
        const base = parseFloat(clean.substring(0, clean.length - 1))
        if (!isNaN(base)) return { score: base + 0.25, valid: true }
    }
    if (clean.endsWith("-")) {
        const base = parseFloat(clean.substring(0, clean.length - 1))
        if (!isNaN(base)) return { score: base - 0.75, valid: true }
    }
    return { score: 0, valid: false }
}

const isMediaEligible = (v: any): boolean => {
    // peso può arrivare come stringa ("0") o come numero (0).
    const rawPeso = v?.peso
    const pesoIsZero =
        rawPeso !== null &&
        rawPeso !== undefined &&
        String(rawPeso).trim() !== "" &&
        Number(rawPeso) === 0
    if (
        v?.incide === "N" ||
        v?.incide === false ||
        v?.valido === "N" ||
        v?.valido === false ||
        v?.nonContribuisce === true ||
        pesoIsZero
    ) {
        return false
    }
    return parseScore(v?.voto || "").valid
}

export const HomeScreen: React.FC<{
    theme?: "dark" | "light"
    onNavigate?: (tab: string) => void
}> = ({ theme = "dark", onNavigate }) => {
    const [settings, setSettings] = useState<UserSettings | null>(null)
    const [verifiche, setVerifiche] = useState<any[]>([])
    const [compiti, setCompiti] = useState<any[]>([])
    const [doneIds, setDoneIds] = useState<string[]>([])
    const [voti, setVoti] = useState<any[]>([])
    const [comunicazioni, setComunicazioni] = useState<any[]>([])
    const [assenze, setAssenze] = useState<any[]>([])
    const [orario, setOrario] = useState<any[]>([])
    const [selectedDay, setSelectedDay] = useState<Date>(() =>
        clampToSchoolYear(new Date()),
    )
    const [timeline, setTimeline] = useState<any[]>([])
    const [timelineLoading, setTimelineLoading] = useState(true)
    const [refreshing, setRefreshing] = useState(false)
    const [reloadTick, setReloadTick] = useState(0)
    const colors = getColors(theme)

    const studentInfo = ApiService.getStudentInfo() || {
        nome: "",
        cognome: "",
        classe: "",
    }

    const homeSections = settings?.homeSections ?? ["timeline", "verifiche"]
    const widgetCount = HOME_WIDGET_COUNTS.includes(
        settings?.homeWidgetCount || 0,
    )
        ? (settings?.homeWidgetCount as number)
        : 3
    const enabled = new Set(homeSections)

    const loadData = async () => {
        try {
            const loaded = settings || (await StorageService.getUserSettings())
            if (!settings) setSettings(loaded)
            const active = new Set(loaded?.homeSections || [])

            const [hData, vData, vtData, dIds] = await Promise.all([
                ApiService.getCompiti(),
                ApiService.getVerifiche(),
                ApiService.getVoti(),
                StorageService.getCompitiDone(),
            ])
            setCompiti(hData)
            setVerifiche(vData)
            setVoti(vtData)
            setDoneIds(dIds)

            const extras: Promise<void>[] = []
            if (active.has("comunicazioni")) {
                extras.push(
                    ApiService.getComunicazioniMobile()
                        .then((data: any[]) => setComunicazioni(data))
                        .catch((e: any) => console.warn("comunicazioni:", e)),
                )
            }
            if (active.has("assenze")) {
                extras.push(
                    ApiService.getAssenze()
                        .then((data: any[]) => setAssenze(data))
                        .catch((e: any) => console.warn("assenze:", e)),
                )
            }
            if (active.has("orario")) {
                extras.push(
                    (async () => {
                        try {
                            const rows = await ApiService.getOrarioFromSchool()
                            setOrario(
                                Array.isArray(rows) && rows.length > 0
                                    ? rows
                                    : await ApiService.getOrario(),
                            )
                        } catch (e) {
                            console.warn("orario:", e)
                            try {
                                setOrario(await ApiService.getOrario())
                            } catch (e2) {
                                console.warn("orario:", e2)
                            }
                        }
                    })(),
                )
            }
            await Promise.all(extras)

            await WidgetSyncService.syncWidgetData(
                ApiService.getQRCode() || "AXIOS-SECURE-STUDENT-PASS-2026",
                theme,
            )
        } catch (e) {
            console.warn("Error loading home data:", e)
        }
    }

    useEffect(() => {
        loadData()
    }, [])

    useEffect(() => {
        if (!settings || !enabled.has("timeline")) return
        let cancelled = false
        ;(async () => {
            setTimelineLoading(true)
            const events = await ApiService.getTimelineForDates([selectedDay])
            if (cancelled) return
            setTimeline(events)
            setTimelineLoading(false)
        })()
        return () => {
            cancelled = true
        }
    }, [selectedDay, reloadTick, settings])

    const onRefresh = async () => {
        setRefreshing(true)
        await loadData()
        setReloadTick((tick) => tick + 1)
        setRefreshing(false)
    }

    const header = (widgetKey: string, right?: React.ReactNode) => {
        const meta = HOME_WIDGET_META[widgetKey]
        if (!meta) return null
        const link = WIDGET_LINKED_SECTION[widgetKey]
        const content = (
            <View style={styles.headerRow}>
                <Text
                    style={[
                        styles.sectionTitle,
                        { color: colors.textSecondary },
                    ]}
                >
                    <AppIcon
                        name={meta.icon}
                        size={14}
                        color={colors.textSecondary}
                    />{" "}
                    {meta.label}
                </Text>
                {right}
            </View>
        )
        if (!link || !onNavigate) return content
        return (
            <TouchableOpacity
                style={styles.sectionHeader}
                activeOpacity={0.7}
                onPress={() => onNavigate(link)}
            >
                {content}
            </TouchableOpacity>
        )
    }

    const emptyText = (message: string) => (
        <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
            {message}
        </Text>
    )

    const renderTimeline = () => {
        const schoolYear = getSchoolYearRange()
        const today = clampToSchoolYear(new Date(), schoolYear)
        const prevDay = clampToSchoolYear(shiftDay(selectedDay, -1), schoolYear)
        const nextDay = clampToSchoolYear(shiftDay(selectedDay, 1), schoolYear)
        const canGoPrev = !isSameDay(prevDay, selectedDay)
        const canGoNext = !isSameDay(nextDay, selectedDay)
        const weekdayLabel = capitalize(
            selectedDay.toLocaleDateString("it-IT", { weekday: "long" }),
        )
        const dateLabel = selectedDay.toLocaleDateString("it-IT", {
            day: "2-digit",
            month: "long",
        })

        return (
            <React.Fragment key="timeline">
                {header("timeline")}
                <View
                    style={[
                        styles.dayNav,
                        {
                            backgroundColor: colors.card,
                            borderColor: colors.border,
                        },
                    ]}
                >
                    <TouchableOpacity
                        style={[
                            styles.navArrow,
                            !canGoPrev && styles.navArrowDisabled,
                        ]}
                        disabled={!canGoPrev}
                        onPress={() => setSelectedDay(prevDay)}
                        activeOpacity={0.6}
                    >
                        <Text
                            style={[
                                styles.arrowText,
                                { color: colors.textPrimary },
                            ]}
                        >
                            <AppIcon
                                name="caret-left"
                                size={16}
                                color={colors.textPrimary}
                            />
                        </Text>
                    </TouchableOpacity>

                    <View style={styles.dayLabelBox}>
                        <Text
                            style={[
                                styles.weekdayText,
                                { color: colors.textSecondary },
                            ]}
                        >
                            {weekdayLabel}
                        </Text>
                        <Text
                            style={[
                                styles.bigDateText,
                                { color: colors.textPrimary },
                            ]}
                        >
                            {dateLabel}
                        </Text>
                    </View>

                    <TouchableOpacity
                        style={[
                            styles.navArrow,
                            !canGoNext && styles.navArrowDisabled,
                        ]}
                        disabled={!canGoNext}
                        onPress={() => setSelectedDay(nextDay)}
                        activeOpacity={0.6}
                    >
                        <Text
                            style={[
                                styles.arrowText,
                                { color: colors.textPrimary },
                            ]}
                        >
                            <AppIcon
                                name="caret-right"
                                size={16}
                                color={colors.textPrimary}
                            />
                        </Text>
                    </TouchableOpacity>
                </View>

                <View style={styles.todayRow}>
                    <TouchableOpacity
                        style={[
                            styles.todayBtn,
                            {
                                backgroundColor: isSameDay(selectedDay, today)
                                    ? colors.accent
                                    : colors.tint,
                            },
                            isSameDay(selectedDay, today) &&
                                styles.todayBtnActive,
                        ]}
                        onPress={() => {
                            if (!isSameDay(selectedDay, today))
                                setSelectedDay(today)
                        }}
                        activeOpacity={0.8}
                    >
                        <Text style={styles.todayBtnText}>
                            <AppIcon name="map-marker" size={14} /> Vai a oggi
                        </Text>
                    </TouchableOpacity>
                </View>

                {timelineLoading ? (
                    <SkeletonList
                        theme={theme}
                        count={2}
                        style={{ paddingHorizontal: 0 }}
                    />
                ) : timeline.length > 0 ? (
                    timeline.map((event: any, idx: number) => {
                        const tab = TIMELINE_TAB[event?.tipo || ""] || null
                        return (
                            <UniversalCard
                                key={`${event?.data || "event"}-${idx}`}
                                subject={event?.tipo || "Evento"}
                                date={event?.data || ""}
                                title={event?.titolo || undefined}
                                content={timelineContent(event)}
                                type={event?.tipo || "Evento"}
                                badgeText={(
                                    event?.tipo || "Evento"
                                ).toUpperCase()}
                                theme={theme}
                                onPress={
                                    tab && onNavigate
                                        ? () => onNavigate(tab)
                                        : undefined
                                }
                            />
                        )
                    })
                ) : (
                    emptyText("Nessun evento in questo giorno.")
                )}
            </React.Fragment>
        )
    }

    const renderVerifiche = () => {
        const today = new Date()
        today.setHours(0, 0, 0, 0)
        const todayMs = today.getTime()
        // Solo le verifiche non ancora passate, dalla piu' vicina alla piu'
        // lontana. Quelle gia' passate non vengono mostrate qui.
        const prossime = verifiche
            .filter((v: any) => parseDateMs(v?.perGiorno) >= todayMs)
            .sort(
                (a: any, b: any) =>
                    parseDateMs(a?.perGiorno) - parseDateMs(b?.perGiorno),
            )
        return (
            <React.Fragment key="verifiche">
                {header("verifiche")}
                {prossime.slice(0, widgetCount).map((v: any, idx: number) => (
                    <UniversalCard
                        key={idx}
                        subject={v.materia}
                        date={v.perGiorno}
                        content={v.verifica || v.descrizione || ""}
                        badgeText="VERIFICA"
                        badgeColor="#EF4444"
                        theme={theme}
                    />
                ))}
                {prossime.length === 0 &&
                    emptyText("Nessuna verifica in programma.")}
            </React.Fragment>
        )
    }

    const renderCompiti = () => {
        const todo = compiti
            .filter((c: any) => !doneIds.includes(c.id))
            .sort(
                (a: any, b: any) =>
                    parseDateMs(a.perGiorno) - parseDateMs(b.perGiorno),
            )
        return (
            <React.Fragment key="compiti">
                {header("compiti")}
                {todo.slice(0, widgetCount).map((c: any, idx: number) => (
                    <UniversalCard
                        key={c.id || idx}
                        subject={c.materia}
                        date={c.perGiorno}
                        title={c.compito}
                        content={c.materia ? `Materia: ${c.materia}` : ""}
                        badgeText="COMPITO"
                        theme={theme}
                    />
                ))}
                {todo.length === 0 && emptyText("Nessun compito da fare.")}
            </React.Fragment>
        )
    }

    const renderVoti = () => {
        const valid = voti.filter(isMediaEligible)
        const media =
            valid.length > 0
                ? valid.reduce(
                      (sum: number, v: any) => sum + parseScore(v.voto).score,
                      0,
                  ) / valid.length
                : null
        // Dal voto piu' recente al piu' vecchio.
        const orderedVoti = [...voti].sort(
            (a: any, b: any) => parseDateMs(b?.data) - parseDateMs(a?.data),
        )
        return (
            <React.Fragment key="voti">
                {header(
                    "voti",
                    media !== null ? (
                        <Text
                            style={[styles.headerAside, { color: colors.tint }]}
                        >
                            {"Media " + media.toFixed(1).replace(".", ",")}
                        </Text>
                    ) : undefined,
                )}
                {orderedVoti
                    .slice(0, widgetCount)
                    .map((v: any, idx: number) => (
                        <UniversalCard
                            key={idx}
                            subject={v.materia}
                            date={v.data}
                            title={(v.tipo || "Voto") + ": " + v.voto}
                            content={v.argomento || v.descrizione || ""}
                            theme={theme}
                        />
                    ))}
                {voti.length === 0 && emptyText("Nessun voto registrato.")}
            </React.Fragment>
        )
    }

    const renderComunicazioni = () => {
        const unread = comunicazioni.filter((c: any) => c?.letta !== true)
        return (
            <React.Fragment key="comunicazioni">
                {header(
                    "comunicazioni",
                    unread.length > 0 ? (
                        <Text
                            style={[
                                styles.headerAside,
                                { color: colors.warning },
                            ]}
                        >
                            {unread.length} da leggere
                        </Text>
                    ) : undefined,
                )}
                {unread.slice(0, widgetCount).map((c: any, idx: number) => (
                    <UniversalCard
                        key={c.intId ?? c.id ?? idx}
                        subject={c.autore || "Circolare"}
                        date={c.data}
                        title={c.titolo}
                        content={c.testo || "Tocca per aprire il dettaglio."}
                        type={c.tipo || "Circolare"}
                        badgeText={c.tipo || "Circolare"}
                        unread
                        theme={theme}
                    />
                ))}
                {unread.length === 0 &&
                    emptyText("Nessuna circolare da leggere.")}
            </React.Fragment>
        )
    }

    const renderAssenze = () => {
        const onlyPending = settings?.homeAssenzeOnlyPending === true
        const now = new Date()
        const todayStart = new Date(
            now.getFullYear(),
            now.getMonth(),
            now.getDate(),
        ).getTime()
        const base = onlyPending
            ? assenze.filter((item: any) => {
                  const tipo = item?.tipo || "Assenza"
                  const isRitardoOUscita =
                      tipo === "Ritardo" || tipo === "Uscita anticipata"
                  // Le assenze (e ritardi/uscite) da giustificare sono sempre visibili
                  if (item?.giustificata !== true) return true
                  // I ritardi e le uscite, anche se giustificati, restano
                  // visibili solo se di oggi o futuri. Il confronto usa il solo
                  // giorno, così l'elemento sparisce a mezzanotte invece che
                  // dopo 24 ore precise dall'orario dell'evento.
                  if (isRitardoOUscita) {
                      return parseDateMs(item?.data) >= todayStart
                  }
                  return false
              })
            : [...assenze]
        const sorted = base.sort(
            (a: any, b: any) => parseDateMs(b?.data) - parseDateMs(a?.data),
        )
        return (
            <React.Fragment key="assenze">
                {header("assenze")}
                {sorted.slice(0, widgetCount).map((item: any, idx: number) => {
                    const justified = item?.giustificata === true
                    const lines: string[] = []
                    if (item?.orario) {
                        lines.push("Ora: " + item.orario)
                    }
                    lines.push(item?.motivo || "Nessun motivo specificato")
                    return (
                        <UniversalCard
                            key={item?.id || idx}
                            subject={item?.tipo || "Assenza"}
                            date={item?.data}
                            content={lines.join("\n")}
                            badgeText={
                                justified ? "GIUSTIFICATA" : "DA GIUSTIFICARE"
                            }
                            badgeColor={justified ? "#10B981" : "#EF4444"}
                            indicator={calcoloIndicator(item?.calcolata, theme)}
                            theme={theme}
                        />
                    )
                })}
                {sorted.length === 0 &&
                    emptyText(
                        onlyPending
                            ? "Nessuna assenza da giustificare o ritardo/uscita di oggi."
                            : "Nessuna assenza registrata.",
                    )}
            </React.Fragment>
        )
    }

    const stripAccents = new RegExp(
        "[" +
            String.fromCharCode(0x0300) +
            "-" +
            String.fromCharCode(0x036f) +
            "]",
        "g",
    )
    const normDay = (value: any): string =>
        String(value || "")
            .toLowerCase()
            .normalize("NFD")
            .replace(stripAccents, "")
            .trim()

    const toMin = (v: any): number => {
        const parts = String(v || "").split(":")
        if (parts.length < 2) return 0
        const h = parseInt(parts[0], 10)
        const m = parseInt(parts[1], 10)
        if (isNaN(h) || isNaN(m)) return 0
        return h * 60 + m
    }
    const timeRange = (ora: any, nextOra: any): string => {
        if (!ora) return ""
        const start = toMin(ora)
        const end = nextOra ? Math.min(toMin(nextOra), start + 60) : start + 55
        const fmt = (mins: number) =>
            String(Math.floor(mins / 60)).padStart(2, "0") +
            ":" +
            String(mins % 60).padStart(2, "0")
        return String(ora) + "-" + fmt(end)
    }

    const renderOrario = () => {
        const nextDay = settings?.homeOrarioNextDay === true
        const target = new Date()
        if (nextDay) target.setDate(target.getDate() + 1)
        const dayName = normDay(
            target.toLocaleDateString("it-IT", { weekday: "long" }),
        )
        const label = nextDay ? "domani" : "oggi"

        let lessons: any[] = []
        const dayEntry = orario.find((o: any) => normDay(o?.giorno) === dayName)
        if (dayEntry && Array.isArray(dayEntry.orario)) {
            lessons = dayEntry.orario
        } else {
            lessons = orario.filter((o: any) => normDay(o?.giorno) === dayName)
        }

        return (
            <React.Fragment key="orario">
                {header("orario")}
                {lessons.map((item: any, idx: number) => {
                    const nextOra =
                        idx + 1 < lessons.length
                            ? lessons[idx + 1]?.ora
                            : undefined
                    const range = timeRange(item.ora, nextOra)
                    return (
                        <View
                            key={idx}
                            style={[
                                styles.orarioCard,
                                {
                                    backgroundColor: colors.card,
                                    borderColor: colors.border,
                                    borderLeftColor: getSubjectColor(
                                        item.materia || "Lezione",
                                    ),
                                },
                            ]}
                        >
                            <View style={{ flex: 1 }}>
                                <Text
                                    style={[
                                        styles.orarioMateria,
                                        { color: colors.textPrimary },
                                    ]}
                                    numberOfLines={2}
                                >
                                    {(item.materia || "Lezione").toUpperCase()}
                                </Text>
                                {item.docente ? (
                                    <Text
                                        style={[
                                            styles.orarioDocente,
                                            { color: colors.textSecondary },
                                        ]}
                                        numberOfLines={1}
                                    >
                                        {String(item.docente)}
                                    </Text>
                                ) : null}
                            </View>
                            {range ? (
                                <Text
                                    style={[
                                        styles.orarioTime,
                                        { color: colors.tint },
                                    ]}
                                >
                                    {range}
                                </Text>
                            ) : null}
                        </View>
                    )
                })}
                {lessons.length === 0 &&
                    emptyText("Nessuna lezione " + label + ".")}
            </React.Fragment>
        )
    }

    const renderers: { [key: string]: () => React.ReactNode } = {
        timeline: renderTimeline,
        verifiche: renderVerifiche,
        compiti: renderCompiti,
        voti: renderVoti,
        comunicazioni: renderComunicazioni,
        assenze: renderAssenze,
        orario: renderOrario,
    }

    return (
        <ScrollView
            style={[styles.container, { backgroundColor: colors.background }]}
            refreshControl={
                <RefreshControl
                    refreshing={refreshing}
                    onRefresh={onRefresh}
                    tintColor={colors.textPrimary}
                />
            }
        >
            {settings?.homeShowHeader !== false && (
                <View style={styles.header}>
                    <View>
                        <Text
                            style={[
                                styles.welcomeText,
                                { color: colors.textSecondary },
                            ]}
                        >
                            Benvenutə,
                        </Text>
                        <Text
                            style={[
                                styles.studentName,
                                { color: colors.textPrimary },
                            ]}
                        >
                            {studentInfo.nome
                                ? `${studentInfo.nome} ${studentInfo.cognome}`
                                : "Studente"}
                        </Text>
                        {studentInfo.classe ? (
                            <Text
                                style={[
                                    styles.studentClass,
                                    { color: colors.tint },
                                ]}
                            >
                                Classe {studentInfo.classe}
                            </Text>
                        ) : null}
                    </View>
                </View>
            )}

            {settings && homeSections.length === 0
                ? emptyText(
                      "Nessuna sezione attiva nella Home. Attivala da Impostazioni -> Home page.",
                  )
                : settings &&
                  homeSections.map((key: string) =>
                      renderers[key] ? renderers[key]() : null,
                  )}

            {!settings && (
                <View style={styles.loadingBox}>
                    <ActivityIndicator color={colors.tint} size="small" />
                </View>
            )}
        </ScrollView>
    )
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    header: {
        flexDirection: "row",
        justifyContent: "space-between",
        padding: 20,
        alignItems: "center",
    },
    welcomeText: { fontSize: 12 },
    studentName: { fontSize: 22, fontWeight: "bold" },
    studentClass: { fontSize: 12, fontWeight: "600", marginTop: 4 },
    sectionHeader: {},
    headerRow: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        paddingHorizontal: 20,
        marginTop: 14,
        marginBottom: 5,
    },
    sectionTitle: { fontSize: 16, fontWeight: "600" },
    headerAside: { fontSize: 12, fontWeight: "700" },
    dayNav: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        marginHorizontal: 16,
        marginTop: 4,
        paddingVertical: 10,
        paddingHorizontal: 8,
        borderRadius: 14,
        borderWidth: 1,
    },
    navArrow: {
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: "center",
        justifyContent: "center",
    },
    navArrowDisabled: { opacity: 0.25 },
    arrowText: { fontSize: 16, fontWeight: "600" },
    dayLabelBox: { flex: 1, alignItems: "center" },
    weekdayText: {
        fontSize: 12,
        fontWeight: "600",
        letterSpacing: 1,
        textTransform: "uppercase",
    },
    bigDateText: { fontSize: 26, fontWeight: "bold", marginTop: 2 },
    todayRow: { alignItems: "center", marginTop: 10, marginBottom: 6 },
    todayBtn: {
        paddingVertical: 9,
        paddingHorizontal: 20,
        borderRadius: 20,
    },
    todayBtnActive: { opacity: 0.55 },
    todayBtnText: { color: "#FFFFFF", fontWeight: "bold", fontSize: 13 },
    loadingBox: { paddingVertical: 26, alignItems: "center" },
    emptyText: {
        textAlign: "center",
        marginTop: 12,
        marginBottom: 16,
        fontStyle: "italic",
        fontSize: 13,
        paddingHorizontal: 20,
    },
    orarioCard: {
        flexDirection: "row",
        alignItems: "center",
        borderRadius: 12,
        borderWidth: 1,
        borderLeftWidth: 6,
        paddingVertical: 14,
        paddingHorizontal: 16,
        marginVertical: 6,
        marginHorizontal: 16,
    },
    orarioMateria: { fontSize: 18, fontWeight: "800" },
    orarioDocente: { fontSize: 12, marginTop: 2 },
    orarioTime: { fontSize: 15, fontWeight: "700", marginLeft: 12 },
})
