import {
    AgendaEdits,
    agendaDoneItem,
    agendaLabel,
    effectiveAgenda,
    type AgendaEdit,
} from "../services/agendaEdits"
import { AppIcon } from "../components/AppIcon"
import React, { useEffect, useState } from "react"
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    ActivityIndicator,
} from "react-native"
import { RefreshControl } from "../components/RefreshControl"
import { PressableScale, SkeletonList } from "../components/ui"
import { ApiService } from "../services/apiService"
import {
    StorageService,
    UserSettings,
    compitoKey,
    isCompitoDoneIn,
} from "../services/storage"
import { UniversalCard } from "../components/UniversalCard"
import { WidgetSyncService } from "../services/widgetSync"
import { getColors } from "../constants/colors"
import { getSchoolYearRange, clampToSchoolYear } from "../utils/schoolYear"
import { calcoloIndicator } from "../utils/flags"
import { getSubjectColor } from "../utils/colorHasher"
import {
    currentPeriodGrades,
    formatAverage,
    generalAverage,
} from "../utils/grades"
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

export const HomeScreen: React.FC<{
    theme?: "dark" | "light"
    onNavigate?: (tab: string) => void
}> = ({ theme = "dark", onNavigate }) => {
    // Un elenco vuoto e' davvero vuoto solo se e' arrivato dal registro.
    const [states, setStates] = useState<Record<string, "ok" | "error">>({})
    const [settings, setSettings] = useState<UserSettings | null>(null)
    const seed = (key: string): any[] => ApiService.peek(key) ?? []
    const [verificheRaw, setVerifiche] = useState<any[]>(() =>
        seed("verifiche"),
    )
    const [compitiRaw, setCompiti] = useState<any[]>(() => seed("compiti"))
    const [agendaEdits, setAgendaEdits] = useState<AgendaEdit[]>([])
    // Personal edits from Compiti (moved, cancelled, added) apply here too.
    const verifiche = effectiveAgenda("verifica", verificheRaw, agendaEdits)
    const compiti = effectiveAgenda("compito", compitiRaw, agendaEdits)
    useEffect(() => {
        AgendaEdits.load().then(setAgendaEdits)
        return AgendaEdits.subscribe(setAgendaEdits)
    }, [])
    const [doneIds, setDoneIds] = useState<string[]>([])
    const [voti, setVoti] = useState<any[]>(() => seed("voti"))
    const [comunicazioni, setComunicazioni] = useState<any[]>(() =>
        seed("comunicazioni"),
    )
    const [assenze, setAssenze] = useState<any[]>(() => seed("assenze"))
    const [orario, setOrario] = useState<any[]>(() => {
        const school = seed("orarioScuola")
        return school.length > 0 ? school : seed("orario")
    })
    const [selectedDay, setSelectedDay] = useState<Date>(() =>
        clampToSchoolYear(new Date()),
    )
    const [timeline, setTimeline] = useState<any[]>([])
    const [timelineFailed, setTimelineFailed] = useState(false)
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

            // Ognuno per conto suo: se uno non arriva gli altri si vedono.
            const load = async (
                key: string,
                fetcher: () => Promise<any[]>,
                apply: (data: any[]) => void,
            ) => {
                try {
                    apply(await fetcher())
                    setStates((s) => ({ ...s, [key]: "ok" }))
                } catch (e) {
                    console.warn(key + ":", e)
                    setStates((s) => ({ ...s, [key]: s[key] ?? "error" }))
                }
            }
            const tasks = [
                StorageService.getCompitiDone().then(setDoneIds),
                load("compiti", () => ApiService.getCompiti(), setCompiti),
                load(
                    "verifiche",
                    () => ApiService.getVerifiche(),
                    setVerifiche,
                ),
                load("voti", () => ApiService.getVoti(), setVoti),
            ]
            if (active.has("comunicazioni"))
                tasks.push(
                    load(
                        "comunicazioni",
                        () => ApiService.getComunicazioniMobile(),
                        setComunicazioni,
                    ),
                )
            if (active.has("assenze") || active.has("oggi"))
                tasks.push(
                    load("assenze", () => ApiService.getAssenze(), setAssenze),
                )
            if (active.has("orario") || active.has("oggi"))
                tasks.push(
                    load(
                        "orario",
                        async () => {
                            const rows =
                                await ApiService.getOrarioFromSchool().catch(
                                    () => [],
                                )
                            return Array.isArray(rows) && rows.length > 0
                                ? rows
                                : ApiService.getOrario()
                        },
                        setOrario,
                    ),
                )
            await Promise.all(tasks)

            await WidgetSyncService.syncWidgetData(
                ApiService.getQRCode(),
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
            let events: any[] = []
            let failed = false
            try {
                events = await ApiService.getTimelineForDates([selectedDay])
            } catch (e) {
                console.warn("timeline:", e)
                failed = true
            }
            if (cancelled) return
            setTimeline(events)
            setTimelineFailed(failed)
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

    /** `key`: dato da cui dipende la frase; finche' non arriva non e' vera. */
    const notReady = (key: string): string | null =>
        states[key] === "ok" || ApiService.peek(key)
            ? null
            : states[key] === "error"
              ? "Non riesco a caricare. Scorri verso il basso per riprovare."
              : "Carico…"
    const emptyText = (message: string, key?: string) => (
        <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
            {(key && notReady(key)) || message}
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
                            <AppIcon
                                name="map-marker"
                                size={14}
                                color="#FFFFFF"
                            />{" "}
                            Vai a oggi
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
                    emptyText(
                        timelineFailed
                            ? "Non riesco a caricare questa giornata. Scorri verso il basso per riprovare."
                            : "Nessun evento in questo giorno.",
                    )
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
                        indicator={
                            agendaLabel(v)
                                ? { text: agendaLabel(v)!, color: "#7C3AED" }
                                : undefined
                        }
                        theme={theme}
                    />
                ))}
                {prossime.length === 0 &&
                    emptyText("Nessuna verifica in programma.", "verifiche")}
            </React.Fragment>
        )
    }

    const renderCompiti = () => {
        const todo = compiti
            .filter((c: any) => !isCompitoDoneIn(doneIds, agendaDoneItem(c)))
            .sort(
                (a: any, b: any) =>
                    parseDateMs(a.perGiorno) - parseDateMs(b.perGiorno),
            )
        return (
            <React.Fragment key="compiti">
                {header("compiti")}
                {todo.slice(0, widgetCount).map((c: any, idx: number) => (
                    <UniversalCard
                        key={compitoKey(c) + idx}
                        subject={c.materia}
                        date={c.perGiorno}
                        title={c.compito}
                        content={c.materia ? `Materia: ${c.materia}` : ""}
                        badgeText="COMPITO"
                        theme={theme}
                    />
                ))}
                {todo.length === 0 &&
                    emptyText("Nessun compito da fare.", "compiti")}
            </React.Fragment>
        )
    }

    const renderVoti = () => {
        // Stessa media generale della pagina Voti (periodo in corso).
        const media = generalAverage(currentPeriodGrades(voti))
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
                            {"Media " + formatAverage(media)}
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
                            content={
                                v.commento || v.argomento || v.descrizione || ""
                            }
                            theme={theme}
                        />
                    ))}
                {voti.length === 0 &&
                    emptyText("Nessun voto registrato.", "voti")}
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
                    emptyText("Nessuna circolare da leggere.", "comunicazioni")}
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
                        "assenze",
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

    const lessonsFor = (date: Date): any[] => {
        const dayName = normDay(
            date.toLocaleDateString("it-IT", { weekday: "long" }),
        )
        const dayEntry = orario.find((o: any) => normDay(o?.giorno) === dayName)
        if (dayEntry && Array.isArray(dayEntry.orario)) return dayEntry.orario
        return orario.filter((o: any) => normDay(o?.giorno) === dayName)
    }

    const lessonEnd = (ora: any, nextOra: any): number => {
        const start = toMin(ora)
        return nextOra ? Math.min(toMin(nextOra), start + 60) : start + 55
    }

    const fmtMin = (mins: number) =>
        String(Math.floor(mins / 60)).padStart(2, "0") +
        ":" +
        String(mins % 60).padStart(2, "0")

    const renderOggi = () => {
        const now = new Date()
        const nowMin = now.getHours() * 60 + now.getMinutes()

        // Lezione in corso o prossima.
        const lessons = lessonsFor(now)
        let lesson = { value: "Nessuna lezione", sub: "oggi" }
        if (lessons.length > 0) {
            lesson = { value: "Lezioni finite", sub: "per oggi" }
            for (let i = 0; i < lessons.length; i++) {
                const start = toMin(lessons[i]?.ora)
                const end = lessonEnd(lessons[i]?.ora, lessons[i + 1]?.ora)
                if (end <= nowMin) continue
                const materia = String(lessons[i]?.materia || "Lezione")
                lesson =
                    start <= nowMin
                        ? {
                              value: materia,
                              sub: "adesso, fino alle " + fmtMin(end),
                          }
                        : {
                              value: materia,
                              sub: "prossima, alle " + fmtMin(start),
                          }
                break
            }
        }

        // Scadenze di domani.
        const tomorrow = new Date(
            now.getFullYear(),
            now.getMonth(),
            now.getDate() + 1,
        ).getTime()
        const dueTomorrow = (value: any) => parseDateMs(value) === tomorrow
        const compitiDomani = compiti.filter(
            (c: any) =>
                !isCompitoDoneIn(doneIds, agendaDoneItem(c)) &&
                dueTomorrow(c?.perGiorno),
        ).length
        const verificheDomani = verifiche.filter((v: any) =>
            dueTomorrow(v?.perGiorno),
        ).length
        const parts: string[] = []
        if (verificheDomani > 0) {
            parts.push(
                verificheDomani +
                    (verificheDomani === 1 ? " verifica" : " verifiche"),
            )
        }
        if (compitiDomani > 0) {
            parts.push(
                compitiDomani + (compitiDomani === 1 ? " compito" : " compiti"),
            )
        }

        // Ultimo voto.
        const latest = [...voti].sort(
            (a: any, b: any) => parseDateMs(b?.data) - parseDateMs(a?.data),
        )[0]

        // Assenze.
        const daGiustificare = assenze.filter(
            (a: any) => a?.giustificata !== true,
        ).length
        const totaleAssenze = assenze.filter(
            (a: any) => (a?.tipo || "Assenza") === "Assenza",
        ).length

        const tileNote = (key: string) =>
            states[key] === "error" ? "non caricato" : "carico…"
        const agendaWait = ["verifiche", "compiti"].find((k) => notReady(k))
        const tiles = [
            {
                key: "lezione",
                icon: "clock-o",
                label: "Lezione",
                value:
                    lessons.length === 0 && notReady("orario")
                        ? "—"
                        : lesson.value,
                sub:
                    lessons.length === 0 && notReady("orario")
                        ? tileNote("orario")
                        : lesson.sub,
                tab: "Orario",
                tint: colors.tint,
            },
            {
                key: "domani",
                icon: "calendar-check-o",
                label: "Domani",
                value:
                    parts.length > 0
                        ? parts.join(", ")
                        : agendaWait
                          ? "—"
                          : "Niente in scadenza",
                sub:
                    parts.length > 0
                        ? "da preparare"
                        : agendaWait
                          ? tileNote(agendaWait)
                          : "goditi la serata",
                tab: "Compiti",
                tint: verificheDomani > 0 ? colors.danger : colors.success,
            },
            {
                key: "voto",
                icon: "star",
                label: "Ultimo voto",
                value: latest
                    ? String(latest.voto)
                    : notReady("voti")
                      ? "—"
                      : "Nessun voto",
                sub: latest
                    ? String(latest.materia || "")
                    : notReady("voti")
                      ? tileNote("voti")
                      : "ancora",
                tab: "Voti",
                tint: colors.warning,
            },
            {
                key: "assenze",
                icon: "user-times",
                label: "Assenze",
                value: notReady("assenze")
                    ? "—"
                    : totaleAssenze === 1
                      ? "1 assenza"
                      : totaleAssenze + " assenze",
                sub: notReady("assenze")
                    ? tileNote("assenze")
                    : daGiustificare > 0
                      ? daGiustificare + " da giustificare"
                      : "tutto giustificato",
                tab: "Assenze",
                tint: daGiustificare > 0 ? colors.danger : colors.success,
            },
        ]

        return (
            <React.Fragment key="oggi">
                {header("oggi")}
                <View style={styles.oggiGrid}>
                    {tiles.map((tile) => (
                        <PressableScale
                            key={tile.key}
                            onPress={() => onNavigate?.(tile.tab)}
                            accessibilityRole="button"
                            accessibilityLabel={
                                tile.label + ": " + tile.value + ", " + tile.sub
                            }
                            style={[
                                styles.oggiTile,
                                {
                                    backgroundColor: colors.card,
                                    borderColor: colors.border,
                                },
                            ]}
                        >
                            <View style={styles.oggiLabelRow}>
                                <AppIcon
                                    name={tile.icon}
                                    size={13}
                                    color={tile.tint}
                                />
                                <Text
                                    style={[
                                        styles.oggiLabel,
                                        { color: colors.textSecondary },
                                    ]}
                                >
                                    {tile.label}
                                </Text>
                            </View>
                            <Text
                                style={[
                                    styles.oggiValue,
                                    { color: colors.textPrimary },
                                ]}
                                numberOfLines={1}
                            >
                                {tile.value}
                            </Text>
                            <Text
                                style={[
                                    styles.oggiSub,
                                    { color: colors.textSecondary },
                                ]}
                                numberOfLines={1}
                            >
                                {tile.sub}
                            </Text>
                        </PressableScale>
                    ))}
                </View>
            </React.Fragment>
        )
    }

    const renderOrario = () => {
        const nextDay = settings?.homeOrarioNextDay === true
        const target = new Date()
        if (nextDay) target.setDate(target.getDate() + 1)
        const label = nextDay ? "domani" : "oggi"
        const lessons = lessonsFor(target)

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
                    emptyText("Nessuna lezione " + label + ".", "orario")}
            </React.Fragment>
        )
    }

    const renderers: { [key: string]: () => React.ReactNode } = {
        oggi: renderOggi,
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
                            Ciao,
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
                      "Hai nascosto tutti i blocchi della Home. Puoi rimetterli da Impostazioni.",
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
    oggiGrid: {
        flexDirection: "row",
        flexWrap: "wrap",
        justifyContent: "space-between",
        paddingHorizontal: 16,
        marginBottom: 8,
    },
    oggiTile: {
        width: "48.5%",
        borderRadius: 14,
        borderWidth: 1,
        padding: 12,
        marginBottom: 10,
    },
    oggiLabelRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        marginBottom: 6,
    },
    oggiLabel: {
        fontSize: 11,
        fontWeight: "700",
        textTransform: "uppercase",
        letterSpacing: 0.5,
    },
    oggiValue: { fontSize: 16, fontWeight: "800" },
    oggiSub: { fontSize: 12, marginTop: 2 },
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
