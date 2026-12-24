import { riempi, testi } from "../testi"
import { AppIcon } from "../components/AppIcon"
import React, { useEffect, useRef, useState } from "react"
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    Dimensions,
    ActivityIndicator,
} from "react-native"
import { RefreshControl } from "../components/RefreshControl"
import { SkeletonList } from "../components/ui"
import { ApiService } from "../services/apiService"
import {
    StorageService,
    compitoKey,
    isCompitoDoneIn,
} from "../services/storage"
import { useHoldApp } from "../services/appBusy"
import { ListState, type LoadStatus } from "../components/ListState"
import { UniversalCard } from "../components/UniversalCard"
import { getColors } from "../constants/colors"
import {
    SchoolYear,
    viewedSchoolYearRange,
    viewedToday,
} from "../services/schoolYear"
import {
    AgendaEditSheet,
    toDdMmYyyy,
    type AgendaSheetTarget,
} from "../components/AgendaEditSheet"
import {
    AgendaEdits,
    agendaDoneItem,
    agendaKey,
    agendaLabel,
    applyAgendaEdits,
    isAgendaActive,
    type AgendaEdit,
    type AgendaKind,
} from "../services/agendaEdits"

const { width } = Dimensions.get("window")

export const CompitiScreen: React.FC<{ theme?: "dark" | "light" }> = ({
    theme = "dark",
}) => {
    "use memo"
    // Anno passato: solo consultazione (niente modifiche personali, che
    // riguardano l'anno corrente) e calendario su quell'anno.
    const pastYear = SchoolYear.isPast()
    const { start: MIN_DATE, end: MAX_DATE } = viewedSchoolYearRange()
    const [viewMode, setViewMode] = useState<"calendario" | "lista">(
        "calendario",
    )
    const [initialLoading, setInitialLoading] = useState(
        () => !ApiService.peek("compiti"),
    )
    const [compiti, setCompiti] = useState<any[]>(
        () => ApiService.peek("compiti") ?? [],
    )
    const [verifiche, setVerifiche] = useState<any[]>(
        () => ApiService.peek("verifiche") ?? [],
    )
    const [doneIds, setDoneIds] = useState<string[]>([])
    const [edits, setEdits] = useState<AgendaEdit[]>([])
    const [sheet, setSheet] = useState<AgendaSheetTarget | null>(null)
    const [refreshing, setRefreshing] = useState(false)
    const [chosenSubject, setChosenSubject] = useState<string | null>(null)
    const [failed, setFailed] = useState(false)
    useHoldApp(!!sheet)
    const [currentDate, setCurrentDate] = useState(() => viewedToday())
    const [selectedDay, setSelectedDay] = useState<number | null>(() =>
        viewedToday().getDate(),
    )
    const [expandedTiers, setExpandedTiers] = useState<{
        [key: string]: boolean
    }>({
        verifiche: true,
        mancati: false,
        domani: true,
        futuri: true,
        completati: false,
    })

    const colors = getColors(theme)

    const loadData = async () => {
        try {
            const [cData, vData, dIds, settings] = await Promise.all([
                ApiService.getCompiti(),
                ApiService.getVerifiche(),
                StorageService.getCompitiDone(),
                StorageService.getUserSettings(),
            ])
            setCompiti(cData)
            setVerifiche(vData)
            setDoneIds(dIds)
            setFailed(false)
            setViewMode(settings.defaultCompitiView)
        } catch (e) {
            console.warn("Error:", e)
            setFailed(true)
        }
        setInitialLoading(false)
    }

    useEffect(() => {
        loadData()
        AgendaEdits.load().then(setEdits)
        return AgendaEdits.subscribe(setEdits)
    }, [])

    const onRefresh = async () => {
        setRefreshing(true)
        await loadData()
        setRefreshing(false)
    }

    // One source of truth for every list: a compito checked in any tier
    // (mancati, urgenti, futuri) moves straight to "Completati".
    const isDone = (c: any) => isCompitoDoneIn(doneIds, agendaDoneItem(c))

    const toggleDone = async (item: any) => {
        const c = agendaDoneItem(item)
        const key = compitoKey(c)
        const legacy = c?.id != null ? String(c.id) : null
        setDoneIds((prev) =>
            isCompitoDoneIn(prev, c)
                ? prev.filter(
                      (item) => String(item) !== key && String(item) !== legacy,
                  )
                : [...prev, key],
        )
        try {
            setDoneIds(await StorageService.toggleCompitoDone(c))
        } catch (e) {
            console.warn("toggle compito:", e)
        }
    }

    const parseDate = (dStr?: string) => {
        if (!dStr) return 0
        if (dStr.includes("/")) {
            const p = dStr.split("/")
            if (p.length === 3) {
                return new Date(
                    parseInt(p[2]),
                    parseInt(p[1]) - 1,
                    parseInt(p[0]),
                ).getTime()
            }
        }
        const t = new Date(dStr).getTime()
        return isNaN(t) ? 0 : t
    }

    // Anno passato: tutto e' gia' passato.
    const todayMs = pastYear
        ? MAX_DATE.getTime() + 86400000
        : new Date().setHours(0, 0, 0, 0)
    const activeEdits = pastYear ? [] : edits

    // Registro data with the personal edits applied. Moved items appear
    // twice (faded on the old date), cancelled ones stay faded: both are
    // left out of counts and difficulty via isAgendaActive.
    const everyVerifica = applyAgendaEdits("verifica", verifiche, activeEdits)
    const everyCompito = applyAgendaEdits("compito", compiti, activeEdits)

    const materiaOf = (x: any) => String(x?.materia ?? "").trim()
    const subjects = Array.from(
        new Set([...everyCompito, ...everyVerifica].map(materiaOf)),
    )
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, "it"))
    // Una materia per volta, nel calendario e nell'elenco (null = tutte).
    const subject =
        chosenSubject && subjects.includes(chosenSubject) ? chosenSubject : null
    const ofSubject = (x: any) => !subject || materiaOf(x) === subject
    const allVerifiche = everyVerifica.filter(ofSubject)
    const allCompiti = everyCompito.filter(ofSubject)

    const byDateThenSubject = (a: any, b: any) => {
        const diff = parseDate(a.perGiorno) - parseDate(b.perGiorno)
        if (diff !== 0) return diff
        return (a.materia || "").localeCompare(b.materia || "")
    }
    const daysFromToday = (c: any) =>
        Math.round((parseDate(c.perGiorno) - todayMs) / 86400000)
    const countActive = (list: any[]) => list.filter(isAgendaActive).length

    const activeVerifiche = allVerifiche
        .filter((v) => parseDate(v.perGiorno) >= todayMs)
        .sort(byDateThenSubject)

    const pastVerifiche = allVerifiche
        .filter((v) => parseDate(v.perGiorno) < todayMs)
        .sort((a, b) => parseDate(b.perGiorno) - parseDate(a.perGiorno))

    // A faded compito (moved away / cancelled) stays in its tier while the
    // date is ahead, then goes to "Completati".
    const pending = (c: any) => (isAgendaActive(c) ? !isDone(c) : true)
    const mancati = allCompiti
        .filter(
            (c) =>
                !pastYear &&
                isAgendaActive(c) &&
                parseDate(c.perGiorno) < todayMs &&
                !isDone(c),
        )
        .sort(byDateThenSubject)

    const domani = allCompiti
        .filter((c) => {
            const diff = daysFromToday(c)
            return diff >= 0 && diff <= 1 && pending(c)
        })
        .sort(byDateThenSubject)
    const futuri = allCompiti
        .filter((c) => pending(c) && daysFromToday(c) > 1)
        .sort(byDateThenSubject)
    const completatiCompiti = allCompiti
        .filter((c) =>
            pastYear
                ? true
                : isAgendaActive(c)
                  ? isDone(c)
                  : parseDate(c.perGiorno) < todayMs,
        )
        .sort((a, b) => parseDate(b.perGiorno) - parseDate(a.perGiorno))

    const openItem = (kind: AgendaKind, item: any) => {
        if (!pastYear) setSheet({ type: "item", kind, item })
    }

    // Indicator for edited cards: purple when it is "yours" (moved here or
    // added), grey for the faded copies.
    const editIndicator = (item: any) => {
        const text = agendaLabel(item)
        if (!text) return undefined
        return {
            text,
            color: isAgendaActive(item) ? "#7C3AED" : "#6B7280",
        }
    }

    const renderVerifica = (v: any, past = false) => (
        <UniversalCard
            key={agendaKey("verifica", v) + "|" + v._agenda?.status}
            subject={v.materia}
            date={v.perGiorno}
            title={
                v.verifica ||
                (past
                    ? testi.comuni.verifica
                    : testi.compiti.verificaInProgramma)
            }
            content={v.descrizione || v.note || ""}
            badgeText={past ? testi.compiti.svolta : testi.comuni.verifica3}
            badgeColor={
                past || !isAgendaActive(v) ? colors.cardAlt : colors.danger
            }
            badgeTextColor={
                past || !isAgendaActive(v) ? colors.textSecondary : "#FFFFFF"
            }
            indicator={editIndicator(v)}
            muted={!isAgendaActive(v)}
            onPress={() => openItem("verifica", v)}
            theme={theme}
        />
    )

    const renderCompito = (item: any) => {
        const active = isAgendaActive(item)
        return (
            <UniversalCard
                key={compitoKey(item) + "|" + item._agenda?.status}
                subject={item.materia}
                date={item.perGiorno}
                content={item.compito}
                isCompleted={active && isDone(item)}
                onToggleComplete={active ? () => toggleDone(item) : undefined}
                indicator={editIndicator(item)}
                muted={!active}
                onPress={() => openItem("compito", item)}
                theme={theme}
            />
        )
    }

    const addButton = (date: string, label: string) =>
        pastYear ? null : (
            <TouchableOpacity
                style={[
                    styles.addBtn,
                    {
                        borderColor: colors.accent,
                        backgroundColor: colors.accent + "14",
                    },
                ]}
                onPress={() => setSheet({ type: "add", date })}
                accessibilityLabel={label}
            >
                <AppIcon name="plus" size={12} color={colors.accent} />
                <Text style={[styles.addBtnText, { color: colors.accent }]}>
                    {label}
                </Text>
            </TouchableOpacity>
        )

    const handleMonthChange = (offset: number) => {
        // Giorno 1 a mezzogiorno: dal 31 non si salta il mese successivo.
        let newDate = new Date(
            currentDate.getFullYear(),
            currentDate.getMonth() + offset,
            1,
            12,
        )

        const month = newDate.getMonth()
        if (month === 6 || month === 7) {
            if (offset > 0) newDate.setMonth(8)
            else newDate.setMonth(5)
        }

        if (newDate < MIN_DATE) newDate = new Date(MIN_DATE)
        if (newDate > MAX_DATE) newDate = new Date(MAX_DATE)

        setCurrentDate(newDate)
        setSelectedDay(1)
    }

    const handleResetToCurrentMonth = () => {
        let now = viewedToday()
        if (now < MIN_DATE) now = new Date(MIN_DATE)
        if (now > MAX_DATE) now = new Date(MAX_DATE)
        setCurrentDate(now)
        setSelectedDay(now.getDate())
    }

    const year = currentDate.getFullYear()
    const month = currentDate.getMonth()

    const touchStart = useRef({ x: 0, at: 0 })

    const handleTouchStart = (e: any) => {
        touchStart.current = { x: e.nativeEvent.pageX, at: Date.now() }
    }

    const handleTouchEnd = (e: any) => {
        const diff = e.nativeEvent.pageX - touchStart.current.x
        const elapsed = Date.now() - touchStart.current.at
        if (Math.abs(diff) > 60 && elapsed < 400) {
            if (diff > 0) handleMonthChange(-1)
            else handleMonthChange(1)
        }
    }

    const getItemsForDay = (dayNum: number) => {
        const dayStr = `${dayNum < 10 ? "0" + dayNum : dayNum}/${month + 1 < 10 ? "0" + (month + 1) : month + 1}/${year}`
        const dayCompiti = allCompiti.filter((c) => c.perGiorno === dayStr)
        const dayVerifiche = allVerifiche.filter((v) => v.perGiorno === dayStr)
        return { dayCompiti, dayVerifiche }
    }

    const getTierColors = (
        type: "verifiche" | "mancati" | "domani" | "futuri" | "completati",
    ) => {
        switch (type) {
            case "verifiche":
                return { bg: "#DC2626", text: "#FFFFFF" }
            case "mancati":
                return { bg: "#991B1B", text: "#FFFFFF" }
            case "domani":
                return { bg: "#D97706", text: "#FFFFFF" }
            case "futuri":
                return { bg: "#0284C7", text: "#FFFFFF" }
            case "completati":
                return { bg: "#059669", text: "#FFFFFF" }
        }
    }

    const renderCalendar = () => {
        const daysInMonth = new Date(year, month + 1, 0).getDate()
        const firstDayOfMonth = new Date(year, month, 1).getDay()
        const adjustedFirstDay = firstDayOfMonth === 0 ? 6 : firstDayOfMonth - 1 // 0 = Mon, 6 = Sun

        const days = []
        for (let i = 0; i < adjustedFirstDay; i++) days.push(null)
        for (let i = 1; i <= daysInMonth; i++) days.push(i)

        while (days.length % 7 !== 0) days.push(null)

        const rows = []
        for (let i = 0; i < days.length; i += 7) rows.push(days.slice(i, i + 7))

        return (
            <View style={styles.calendarGrid}>
                {/* Weekday headers: Lun to Dom */}
                <View style={styles.weekDaysRow}>
                    {[
                        testi.comuni.lun,
                        testi.comuni.mar,
                        testi.comuni.mer,
                        testi.comuni.gio,
                        testi.comuni.ven,
                        testi.comuni.sab,
                        testi.compiti.dom,
                    ].map((d, idx) => (
                        <Text
                            key={idx}
                            style={[
                                styles.weekDayLabel,
                                { color: colors.textSecondary },
                            ]}
                        >
                            {d}
                        </Text>
                    ))}
                </View>

                {rows.map((row, i) => (
                    <View key={i} style={styles.calendarRow}>
                        {row.map((day, j) => {
                            if (!day)
                                return (
                                    <View
                                        key={j}
                                        style={[
                                            styles.dayCell,
                                            styles.emptyDay,
                                        ]}
                                    />
                                )

                            const { dayCompiti, dayVerifiche } =
                                getItemsForDay(day)
                            const hasCompiti = countActive(dayCompiti) > 0
                            const hasVerifiche = countActive(dayVerifiche) > 0
                            const hasFaded =
                                dayCompiti.length + dayVerifiche.length >
                                countActive(dayCompiti) +
                                    countActive(dayVerifiche)
                            const isSelected = selectedDay === day

                            return (
                                <TouchableOpacity
                                    key={j}
                                    style={[
                                        styles.dayCell,
                                        {
                                            backgroundColor: colors.card,
                                            borderColor: colors.border,
                                        },
                                        // Verifica border only when the day is
                                        // NOT selected: selection (tint/purple)
                                        // must always win over content colour.
                                        hasVerifiche &&
                                            !isSelected && {
                                                borderColor: colors.danger,
                                                borderWidth: 1.5,
                                            },
                                        isSelected && {
                                            borderColor: colors.tint,
                                            borderWidth: 2,
                                        },
                                    ]}
                                    onPress={() => setSelectedDay(day)}
                                    activeOpacity={0.7}
                                >
                                    <Text
                                        style={[
                                            styles.dayText,
                                            { color: colors.textPrimary },
                                        ]}
                                    >
                                        {day}
                                    </Text>
                                    <View style={styles.dotsRow}>
                                        {hasVerifiche && (
                                            <View
                                                style={[
                                                    styles.redDot,
                                                    {
                                                        backgroundColor:
                                                            colors.danger,
                                                    },
                                                ]}
                                            />
                                        )}
                                        {hasCompiti && (
                                            <View
                                                style={[
                                                    styles.blueDot,
                                                    {
                                                        backgroundColor:
                                                            colors.tint,
                                                    },
                                                ]}
                                            />
                                        )}
                                        {hasFaded && (
                                            <View
                                                style={[
                                                    styles.blueDot,
                                                    {
                                                        borderWidth: 1,
                                                        borderColor:
                                                            colors.textSecondary,
                                                    },
                                                ]}
                                            />
                                        )}
                                    </View>
                                </TouchableOpacity>
                            )
                        })}
                    </View>
                ))}
            </View>
        )
    }

    const { dayCompiti, dayVerifiche } = selectedDay
        ? getItemsForDay(selectedDay)
        : { dayCompiti: [] as any[], dayVerifiche: [] as any[] }
    const totalDayTasks = dayCompiti.length + dayVerifiche.length

    // Difficulty counts only what is really on that day (no faded cards).
    const activeDayVerifiche = countActive(dayVerifiche)
    const score = activeDayVerifiche * 10 + countActive(dayCompiti) * 2
    const isEasterEgg = activeDayVerifiche >= 3

    let dotsCount = 0
    if (score === 0) dotsCount = 0
    else if (score <= 3) dotsCount = 1
    else if (score <= 7) dotsCount = 2
    else if (score <= 15) dotsCount = 3
    else if (score <= 23) dotsCount = 4
    else dotsCount = 5

    const totalDots = isEasterEgg ? 6 : 5
    const activeDotsCount = isEasterEgg ? 6 : dotsCount
    const dotColor = isEasterEgg ? "#A855F7" : colors.danger

    if (initialLoading) {
        return (
            <View
                style={[
                    styles.container,
                    { backgroundColor: colors.background, paddingTop: 16 },
                ]}
            >
                <SkeletonList theme={theme} count={5} />
            </View>
        )
    }

    if (failed && compiti.length + verifiche.length === 0) {
        return (
            <View
                style={[
                    styles.container,
                    { backgroundColor: colors.background },
                ]}
            >
                <ListState
                    status="error"
                    empty=""
                    onRetry={loadData}
                    theme={theme}
                />
            </View>
        )
    }

    const selectedDateObj = new Date(year, month, selectedDay || 1)
    const formattedDateRaw = selectedDateObj.toLocaleDateString("it-IT", {
        weekday: "long",
        day: "2-digit",
        month: "long",
    })
    const formattedDateStr =
        formattedDateRaw.charAt(0).toUpperCase() + formattedDateRaw.slice(1)

    return (
        <View
            style={[styles.container, { backgroundColor: colors.background }]}
        >
            <View
                style={[
                    styles.switcherContainer,
                    {
                        backgroundColor: colors.card,
                        borderColor: colors.border,
                    },
                ]}
            >
                {["calendario", "lista"].map((mode) => (
                    <TouchableOpacity
                        key={mode}
                        style={[
                            styles.switchButton,
                            viewMode === mode && {
                                backgroundColor: colors.accent,
                            },
                        ]}
                        onPress={() => setViewMode(mode as any)}
                    >
                        <Text
                            style={[
                                styles.switchText,
                                { color: colors.textSecondary },
                                viewMode === mode && styles.switchTextActive,
                            ]}
                        >
                            {mode.toUpperCase()}
                        </Text>
                    </TouchableOpacity>
                ))}
            </View>

            {subjects.length > 1 && (
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.subjectScroll}
                    contentContainerStyle={styles.subjectRow}
                >
                    {[null, ...subjects].map((name) => {
                        const active = name === subject
                        return (
                            <TouchableOpacity
                                key={name ?? "tutte"}
                                onPress={() => setChosenSubject(name)}
                                accessibilityRole="button"
                                accessibilityState={{ selected: active }}
                                style={[
                                    styles.subjectPill,
                                    {
                                        backgroundColor: active
                                            ? colors.accent
                                            : colors.card,
                                        borderColor: active
                                            ? colors.accent
                                            : colors.border,
                                    },
                                ]}
                            >
                                <Text
                                    style={{
                                        fontSize: 13,
                                        fontWeight: "600",
                                        color: active
                                            ? "#FFFFFF"
                                            : colors.textSecondary,
                                    }}
                                >
                                    {name ?? testi.comuni.tutte}
                                </Text>
                            </TouchableOpacity>
                        )
                    })}
                </ScrollView>
            )}

            <ScrollView
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={onRefresh}
                        tintColor={colors.textPrimary}
                    />
                }
            >
                {viewMode === "calendario" ? (
                    <View
                        style={{ flex: 1 }}
                        onTouchStart={handleTouchStart}
                        onTouchEnd={handleTouchEnd}
                    >
                        <View style={styles.monthHeaderRow}>
                            <TouchableOpacity
                                style={styles.navArrow}
                                onPress={() => handleMonthChange(-1)}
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

                            <View style={styles.monthLabels}>
                                <Text
                                    style={[
                                        styles.monthName,
                                        { color: colors.textPrimary },
                                    ]}
                                >
                                    {currentDate
                                        .toLocaleString("it-IT", {
                                            month: "long",
                                        })
                                        .toUpperCase()}
                                </Text>
                                <Text
                                    style={[
                                        styles.yearName,
                                        { color: colors.textSecondary },
                                    ]}
                                >
                                    {currentDate.getFullYear()}
                                </Text>
                            </View>

                            <TouchableOpacity
                                style={styles.navArrow}
                                onPress={() => handleMonthChange(1)}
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
                                    styles.todayBtnBox,
                                    { backgroundColor: colors.accent },
                                ]}
                                onPress={handleResetToCurrentMonth}
                            >
                                <Text style={styles.todayBtnText}>
                                    <AppIcon
                                        name="map-marker"
                                        size={14}
                                        color="#FFFFFF"
                                    />{" "}
                                    {testi.compiti.vaiAOggi}
                                </Text>
                            </TouchableOpacity>
                        </View>

                        {renderCalendar()}

                        <View style={styles.dayCompitiContainer}>
                            <View style={styles.dayHeaderRow}>
                                <Text
                                    style={[
                                        styles.dayCompitiTitle,
                                        { color: colors.textPrimary },
                                    ]}
                                >
                                    {riempi(testi.compiti.attivitaDi, {
                                        formattedDateStr,
                                    })}
                                </Text>
                                {/* Il carico della giornata conta tutte le materie. */}
                                <View style={styles.difficultyRow}>
                                    {!subject &&
                                        Array.from({ length: totalDots }).map(
                                            (_, idx) => {
                                                const d = idx + 1
                                                const isActive =
                                                    d <= activeDotsCount
                                                return (
                                                    <Text
                                                        key={d}
                                                        style={{
                                                            fontSize: 14,
                                                            color: isActive
                                                                ? dotColor
                                                                : colors.border,
                                                            marginHorizontal: 1,
                                                        }}
                                                    >
                                                        <AppIcon
                                                            name={
                                                                isActive
                                                                    ? "circle"
                                                                    : "circle-o"
                                                            }
                                                            size={12}
                                                            color={
                                                                isActive
                                                                    ? dotColor
                                                                    : colors.border
                                                            }
                                                        />
                                                    </Text>
                                                )
                                            },
                                        )}
                                </View>
                            </View>

                            {dayVerifiche.map((v) =>
                                renderVerifica(
                                    v,
                                    parseDate(v.perGiorno) < todayMs,
                                ),
                            )}

                            {dayCompiti.map((item) => renderCompito(item))}

                            {totalDayTasks === 0 && (
                                <Text
                                    style={[
                                        styles.emptyText,
                                        { color: colors.textSecondary },
                                    ]}
                                >
                                    {subject
                                        ? riempi(
                                              testi.compiti
                                                  .nienteDiPerQuestoGiorno,
                                              { subject },
                                          )
                                        : testi.compiti
                                              .nessunaAttivitaOVerificaPer}
                                </Text>
                            )}
                            {addButton(
                                toDdMmYyyy(selectedDateObj),
                                testi.compiti.aggiungiVerificaOCompito,
                            )}
                            {!pastYear && (
                                <Text
                                    style={[
                                        styles.editHint,
                                        { color: colors.textSecondary },
                                    ]}
                                >
                                    {testi.compiti.toccaUnaVerificaOUn}
                                </Text>
                            )}
                        </View>
                    </View>
                ) : (
                    <View style={styles.accordionContainer}>
                        <View style={{ marginBottom: 10 }}>
                            {addButton(
                                toDdMmYyyy(new Date()),
                                testi.compiti.aggiungiVerificaOCompito,
                            )}
                        </View>
                        {/* 1. Verifiche */}
                        {activeVerifiche.length > 0 &&
                            (() => {
                                const tc = getTierColors("verifiche")
                                return (
                                    <View style={{ marginBottom: 10 }}>
                                        <TouchableOpacity
                                            style={[
                                                styles.tierHeader,
                                                { backgroundColor: tc.bg },
                                            ]}
                                            onPress={() =>
                                                setExpandedTiers((p) => ({
                                                    ...p,
                                                    verifiche: !p.verifiche,
                                                }))
                                            }
                                        >
                                            <Text
                                                style={[
                                                    styles.tierTitle,
                                                    { color: tc.text },
                                                ]}
                                            >
                                                {
                                                    testi.compiti
                                                        .verificheInProgramma
                                                }
                                                {countActive(activeVerifiche)}){" "}
                                                {expandedTiers.verifiche ? (
                                                    <AppIcon
                                                        name="caret-down"
                                                        size={12}
                                                        color={tc.text}
                                                    />
                                                ) : (
                                                    <AppIcon
                                                        name="caret-right"
                                                        size={12}
                                                        color={tc.text}
                                                    />
                                                )}
                                            </Text>
                                        </TouchableOpacity>
                                        {expandedTiers.verifiche &&
                                            activeVerifiche.map((v) =>
                                                renderVerifica(v),
                                            )}
                                    </View>
                                )
                            })()}

                        {/* 2. Mancati */}
                        {mancati.length > 0 &&
                            (() => {
                                const tc = getTierColors("mancati")
                                return (
                                    <View style={{ marginBottom: 10 }}>
                                        <TouchableOpacity
                                            style={[
                                                styles.tierHeader,
                                                { backgroundColor: tc.bg },
                                            ]}
                                            onPress={() =>
                                                setExpandedTiers((p) => ({
                                                    ...p,
                                                    mancati: !p.mancati,
                                                }))
                                            }
                                        >
                                            <Text
                                                style={[
                                                    styles.tierTitle,
                                                    { color: tc.text },
                                                ]}
                                            >
                                                {
                                                    testi.compiti
                                                        .passatiNonSpuntati
                                                }
                                                {countActive(mancati)}){" "}
                                                {expandedTiers.mancati ? (
                                                    <AppIcon
                                                        name="caret-down"
                                                        size={12}
                                                        color={tc.text}
                                                    />
                                                ) : (
                                                    <AppIcon
                                                        name="caret-right"
                                                        size={12}
                                                        color={tc.text}
                                                    />
                                                )}
                                            </Text>
                                        </TouchableOpacity>
                                        {expandedTiers.mancati &&
                                            mancati.map((item) =>
                                                renderCompito(item),
                                            )}
                                    </View>
                                )
                            })()}

                        {/* 3. Urgenti / Domani */}
                        {domani.length > 0 &&
                            (() => {
                                const tc = getTierColors("domani")
                                return (
                                    <View style={{ marginBottom: 10 }}>
                                        <TouchableOpacity
                                            style={[
                                                styles.tierHeader,
                                                { backgroundColor: tc.bg },
                                            ]}
                                            onPress={() =>
                                                setExpandedTiers((p) => ({
                                                    ...p,
                                                    domani: !p.domani,
                                                }))
                                            }
                                        >
                                            <Text
                                                style={[
                                                    styles.tierTitle,
                                                    { color: tc.text },
                                                ]}
                                            >
                                                {testi.compiti.perOggiEDomani}
                                                {countActive(domani)}){" "}
                                                {expandedTiers.domani ? (
                                                    <AppIcon
                                                        name="caret-down"
                                                        size={12}
                                                        color={tc.text}
                                                    />
                                                ) : (
                                                    <AppIcon
                                                        name="caret-right"
                                                        size={12}
                                                        color={tc.text}
                                                    />
                                                )}
                                            </Text>
                                        </TouchableOpacity>
                                        {expandedTiers.domani &&
                                            domani.map((item) =>
                                                renderCompito(item),
                                            )}
                                    </View>
                                )
                            })()}

                        {/* 4. Futuri */}
                        {futuri.length > 0 &&
                            (() => {
                                const tc = getTierColors("futuri")
                                return (
                                    <View style={{ marginBottom: 10 }}>
                                        <TouchableOpacity
                                            style={[
                                                styles.tierHeader,
                                                { backgroundColor: tc.bg },
                                            ]}
                                            onPress={() =>
                                                setExpandedTiers((p) => ({
                                                    ...p,
                                                    futuri: !p.futuri,
                                                }))
                                            }
                                        >
                                            <Text
                                                style={[
                                                    styles.tierTitle,
                                                    { color: tc.text },
                                                ]}
                                            >
                                                {testi.compiti.piuAvanti}
                                                {countActive(futuri)}){" "}
                                                {expandedTiers.futuri ? (
                                                    <AppIcon
                                                        name="caret-down"
                                                        size={12}
                                                        color={tc.text}
                                                    />
                                                ) : (
                                                    <AppIcon
                                                        name="caret-right"
                                                        size={12}
                                                        color={tc.text}
                                                    />
                                                )}
                                            </Text>
                                        </TouchableOpacity>
                                        {expandedTiers.futuri &&
                                            futuri.map((item) =>
                                                renderCompito(item),
                                            )}
                                    </View>
                                )
                            })()}

                        {/* 5. Completati */}
                        {(completatiCompiti.length > 0 ||
                            pastVerifiche.length > 0) &&
                            (() => {
                                const tc = getTierColors("completati")
                                return (
                                    <View style={{ marginBottom: 10 }}>
                                        <TouchableOpacity
                                            style={[
                                                styles.tierHeader,
                                                { backgroundColor: tc.bg },
                                            ]}
                                            onPress={() =>
                                                setExpandedTiers((p) => ({
                                                    ...p,
                                                    completati: !p.completati,
                                                }))
                                            }
                                        >
                                            <Text
                                                style={[
                                                    styles.tierTitle,
                                                    { color: tc.text },
                                                ]}
                                            >
                                                {testi.compiti.completati}
                                                {completatiCompiti.length +
                                                    pastVerifiche.length}
                                                ){" "}
                                                {expandedTiers.completati ? (
                                                    <AppIcon
                                                        name="caret-down"
                                                        size={12}
                                                        color={tc.text}
                                                    />
                                                ) : (
                                                    <AppIcon
                                                        name="caret-right"
                                                        size={12}
                                                        color={tc.text}
                                                    />
                                                )}
                                            </Text>
                                        </TouchableOpacity>
                                        {expandedTiers.completati && (
                                            <>
                                                {pastVerifiche.map((v) =>
                                                    renderVerifica(v, true),
                                                )}
                                                {completatiCompiti.map((item) =>
                                                    renderCompito(item),
                                                )}
                                            </>
                                        )}
                                    </View>
                                )
                            })()}
                    </View>
                )}
            </ScrollView>
            <AgendaEditSheet
                target={sheet}
                onClose={() => setSheet(null)}
                subjects={subjects}
                theme={theme}
            />
        </View>
    )
}

const styles = StyleSheet.create({
    // Senza flexShrink 0 un elenco lungo sotto schiaccia la riga.
    subjectScroll: { flexGrow: 0, flexShrink: 0, marginBottom: 12 },
    subjectRow: { paddingHorizontal: 16, gap: 8 },
    subjectPill: {
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: 20,
        borderWidth: 1,
    },
    container: { flex: 1 },
    switcherContainer: {
        flexDirection: "row",
        margin: 16,
        borderRadius: 10,
        padding: 4,
        borderWidth: 1,
    },
    switchButton: {
        flex: 1,
        paddingVertical: 10,
        alignItems: "center",
        borderRadius: 8,
    },
    switchText: { fontWeight: "bold", fontSize: 13 },
    switchTextActive: { color: "#FFFFFF" },
    monthHeaderRow: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        paddingHorizontal: 20,
        marginTop: 10,
    },
    navArrow: { padding: 10 },
    arrowText: { fontSize: 20, fontWeight: "bold" },
    monthLabels: { alignItems: "center" },
    monthName: { fontSize: 22, fontWeight: "bold" },
    yearName: { fontSize: 13 },
    todayRow: { alignItems: "center", marginVertical: 8 },
    todayBtnBox: {
        paddingHorizontal: 14,
        paddingVertical: 6,
        borderRadius: 12,
    },
    todayBtnText: { fontSize: 12, fontWeight: "bold", color: "#FFF" },
    calendarGrid: { paddingHorizontal: 16, marginTop: 10 },
    weekDaysRow: {
        flexDirection: "row",
        justifyContent: "space-around",
        marginBottom: 8,
        paddingHorizontal: 4,
    },
    weekDayLabel: {
        fontSize: 12,
        fontWeight: "bold",
        width: (width - 32) / 7,
        textAlign: "center",
    },
    calendarRow: {
        flexDirection: "row",
        justifyContent: "flex-start",
        gap: 6,
        marginBottom: 8,
    },
    dayCell: {
        width: (width - 32 - 36) / 7,
        height: 46,
        borderRadius: 8,
        borderWidth: 1,
        justifyContent: "center",
        alignItems: "center",
    },
    emptyDay: { borderColor: "transparent", backgroundColor: "transparent" },
    dayText: { fontSize: 13, fontWeight: "bold" },
    dotsRow: { flexDirection: "row", gap: 3, marginTop: 2 },
    redDot: { width: 5, height: 5, borderRadius: 2.5 },
    blueDot: { width: 5, height: 5, borderRadius: 2.5 },
    dayCompitiContainer: { padding: 16 },
    dayCompitiTitle: {
        fontSize: 16,
        fontWeight: "bold",
        flex: 1,
        marginRight: 8,
    },
    dayHeaderRow: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: 10,
    },
    difficultyRow: { flexDirection: "row" },
    emptyText: { fontStyle: "italic", paddingVertical: 10 },
    addBtn: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        borderWidth: 1,
        borderStyle: "dashed",
        borderRadius: 12,
        paddingVertical: 12,
        marginTop: 10,
    },
    addBtnText: { fontWeight: "700", fontSize: 14 },
    editHint: { fontSize: 11, textAlign: "center", marginTop: 8 },
    accordionContainer: { paddingHorizontal: 16 },
    tierHeader: {
        padding: 14,
        borderRadius: 10,
        marginBottom: 10,
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.2,
        shadowRadius: 2,
        elevation: 2,
    },
    tierTitle: { fontWeight: "bold", fontSize: 15, color: "#FFFFFF" },
})
