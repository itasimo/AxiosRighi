import { AppIcon } from "../components/AppIcon"
import React, { useEffect, useState } from "react"
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    RefreshControl,
    Dimensions,
    ActivityIndicator,
} from "react-native"
import { ApiService } from "../services/apiService"
import { StorageService } from "../services/storage"
import { UniversalCard } from "../components/UniversalCard"
import { getColors } from "../constants/colors"
import { getSchoolYearRange } from "../utils/schoolYear"

const { width } = Dimensions.get("window")

const { start: MIN_DATE, end: MAX_DATE } = getSchoolYearRange()

export const CompitiScreen: React.FC<{ theme?: "dark" | "light" }> = ({
    theme = "dark",
}) => {
    const [viewMode, setViewMode] = useState<"calendario" | "lista">(
        "calendario",
    )
    const [initialLoading, setInitialLoading] = useState(true)
    const [compiti, setCompiti] = useState<any[]>([])
    const [verifiche, setVerifiche] = useState<any[]>([])
    const [doneIds, setDoneIds] = useState<string[]>([])
    const [localDoneIds, setLocalDoneIds] = useState<string[]>([])
    const [refreshing, setRefreshing] = useState(false)
    const [currentDate, setCurrentDate] = useState(new Date())
    const [selectedDay, setSelectedDay] = useState<number | null>(
        new Date().getDate(),
    )
    const [expandedTiers, setExpandedTiers] = useState<{
        [key: string]: boolean
    }>({
        verifiche: true,
        mancati: true,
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
            setLocalDoneIds(dIds)
            if (settings && settings.defaultCompitiView) {
                setViewMode(settings.defaultCompitiView)
            }
        } catch (e) {
            console.warn("Error:", e)
        } finally {
            setInitialLoading(false)
        }
    }

    useEffect(() => {
        loadData()
    }, [])

    useEffect(() => {
        setLocalDoneIds(doneIds)
    }, [doneIds])

    const onRefresh = async () => {
        setRefreshing(true)
        await loadData()
        setRefreshing(false)
    }

    const toggleDone = async (id: string) => {
        const isCurrentlyDone = localDoneIds.includes(id)
        const updatedLocal = isCurrentlyDone
            ? localDoneIds.filter((item) => item !== id)
            : [...localDoneIds, id]
        setLocalDoneIds(updatedLocal)

        setTimeout(async () => {
            await StorageService.toggleCompitoDone(id)
            setDoneIds(await StorageService.getCompitiDone())
        }, 500)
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

    const todayMs = new Date().setHours(0, 0, 0, 0)

    const activeVerifiche = verifiche
        .filter((v) => parseDate(v.perGiorno) >= todayMs)
        .sort((a, b) => {
            const diff = parseDate(a.perGiorno) - parseDate(b.perGiorno)
            if (diff !== 0) return diff
            return (a.materia || "").localeCompare(b.materia || "")
        })

    const pastVerifiche = verifiche
        .filter((v) => parseDate(v.perGiorno) < todayMs)
        .sort((a, b) => parseDate(b.perGiorno) - parseDate(a.perGiorno))

    const mancati = compiti
        .filter(
            (c) => parseDate(c.perGiorno) < todayMs && !doneIds.includes(c.id),
        )
        .sort((a, b) => {
            const diff = parseDate(a.perGiorno) - parseDate(b.perGiorno)
            if (diff !== 0) return diff
            return (a.materia || "").localeCompare(b.materia || "")
        })

    const domani = compiti
        .filter((c) => {
            const diff = Math.round(
                (parseDate(c.perGiorno) - todayMs) / 86400000,
            )
            return diff >= 0 && diff <= 1 && !localDoneIds.includes(c.id)
        })
        .sort((a, b) => {
            const diff = parseDate(a.perGiorno) - parseDate(b.perGiorno)
            if (diff !== 0) return diff
            return (a.materia || "").localeCompare(b.materia || "")
        })
    const futuri = compiti
        .filter(
            (c) =>
                !localDoneIds.includes(c.id) &&
                Math.round((parseDate(c.perGiorno) - todayMs) / 86400000) > 1,
        )
        .sort((a, b) => {
            const diff = parseDate(a.perGiorno) - parseDate(b.perGiorno)
            if (diff !== 0) return diff
            return (a.materia || "").localeCompare(b.materia || "")
        })
    const completatiCompiti = compiti
        .filter((c) => localDoneIds.includes(c.id))
        .sort((a, b) => parseDate(b.perGiorno) - parseDate(a.perGiorno))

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
        let now = new Date()
        if (now < MIN_DATE) now = new Date(MIN_DATE)
        if (now > MAX_DATE) now = new Date(MAX_DATE)
        setCurrentDate(now)
        setSelectedDay(now.getDate())
    }

    const year = currentDate.getFullYear()
    const month = currentDate.getMonth()

    let touchStartX = 0
    let touchStartTime = 0

    const handleTouchStart = (e: any) => {
        touchStartX = e.nativeEvent.pageX
        touchStartTime = Date.now()
    }

    const handleTouchEnd = (e: any) => {
        const diff = e.nativeEvent.pageX - touchStartX
        const elapsed = Date.now() - touchStartTime
        if (Math.abs(diff) > 60 && elapsed < 400) {
            if (diff > 0) handleMonthChange(-1)
            else handleMonthChange(1)
        }
    }

    const getItemsForDay = (dayNum: number) => {
        const dayStr = `${dayNum < 10 ? "0" + dayNum : dayNum}/${month + 1 < 10 ? "0" + (month + 1) : month + 1}/${year}`
        const dayCompiti = compiti.filter((c) => c.perGiorno === dayStr)
        const dayVerifiche = verifiche.filter((v) => v.perGiorno === dayStr)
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
                    {["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"].map(
                        (d, idx) => (
                            <Text
                                key={idx}
                                style={[
                                    styles.weekDayLabel,
                                    { color: colors.textSecondary },
                                ]}
                            >
                                {d}
                            </Text>
                        ),
                    )}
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
                            const hasCompiti = dayCompiti.length > 0
                            const hasVerifiche = dayVerifiche.length > 0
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
        : { dayCompiti: [], dayVerifiche: [] }
    const totalDayTasks = dayCompiti.length + dayVerifiche.length

    const score = dayVerifiche.length * 10 + dayCompiti.length * 2
    const isEasterEgg = dayVerifiche.length >= 3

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
                    {
                        backgroundColor: colors.background,
                        justifyContent: "center",
                        alignItems: "center",
                    },
                ]}
            >
                <ActivityIndicator color={colors.tint} size="large" />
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
                                    <AppIcon name="map-marker" size={14} /> Vai
                                    a Oggi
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
                                    Attività di {formattedDateStr}
                                </Text>
                                <View style={styles.difficultyRow}>
                                    {Array.from({ length: totalDots }).map(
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

                            {dayVerifiche.map((v, idx) => (
                                <UniversalCard
                                    key={`v-${idx}`}
                                    subject={v.materia}
                                    date={v.perGiorno}
                                    title={`VERIFICA: ${v.verifica || "Verifica in programma"}`}
                                    content={v.descrizione || v.note || ""}
                                    badgeText="VERIFICA"
                                    badgeColor={colors.danger}
                                    badgeTextColor="#FFFFFF"
                                    theme={theme}
                                />
                            ))}

                            {dayCompiti.map((item) => (
                                <UniversalCard
                                    key={item.id}
                                    subject={item.materia}
                                    date={item.perGiorno}
                                    content={item.compito}
                                    isCompleted={localDoneIds.includes(item.id)}
                                    onToggleComplete={() => toggleDone(item.id)}
                                    theme={theme}
                                />
                            ))}

                            {totalDayTasks === 0 && (
                                <Text
                                    style={[
                                        styles.emptyText,
                                        { color: colors.textSecondary },
                                    ]}
                                >
                                    Nessuna attività o verifica per questo
                                    giorno.
                                </Text>
                            )}
                        </View>
                    </View>
                ) : (
                    <View style={styles.accordionContainer}>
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
                                                Verifiche Programmate (
                                                {activeVerifiche.length}){" "}
                                                {expandedTiers.verifiche ? (
                                                    <AppIcon
                                                        name="caret-up"
                                                        size={12}
                                                        color={tc.text}
                                                    />
                                                ) : (
                                                    <AppIcon
                                                        name="caret-down"
                                                        size={12}
                                                        color={tc.text}
                                                    />
                                                )}
                                            </Text>
                                        </TouchableOpacity>
                                        {expandedTiers.verifiche &&
                                            activeVerifiche.map((v, idx) => (
                                                <UniversalCard
                                                    key={`av-${idx}`}
                                                    subject={v.materia}
                                                    date={v.perGiorno}
                                                    title={`VERIFICA: ${v.verifica || "Verifica"}`}
                                                    content={
                                                        v.descrizione ||
                                                        v.note ||
                                                        ""
                                                    }
                                                    badgeText="VERIFICA"
                                                    badgeColor={colors.danger}
                                                    badgeTextColor="#FFFFFF"
                                                    theme={theme}
                                                />
                                            ))}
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
                                                Compiti Mancati (
                                                {mancati.length}){" "}
                                                {expandedTiers.mancati ? (
                                                    <AppIcon
                                                        name="caret-up"
                                                        size={12}
                                                        color={tc.text}
                                                    />
                                                ) : (
                                                    <AppIcon
                                                        name="caret-down"
                                                        size={12}
                                                        color={tc.text}
                                                    />
                                                )}
                                            </Text>
                                        </TouchableOpacity>
                                        {expandedTiers.mancati &&
                                            mancati.map((item) => (
                                                <UniversalCard
                                                    key={item.id}
                                                    subject={item.materia}
                                                    date={item.perGiorno}
                                                    content={item.compito}
                                                    isCompleted={localDoneIds.includes(
                                                        item.id,
                                                    )}
                                                    onToggleComplete={() =>
                                                        toggleDone(item.id)
                                                    }
                                                    theme={theme}
                                                />
                                            ))}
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
                                                Compiti Urgenti ({domani.length}
                                                ){" "}
                                                {expandedTiers.domani ? (
                                                    <AppIcon
                                                        name="caret-up"
                                                        size={12}
                                                        color={tc.text}
                                                    />
                                                ) : (
                                                    <AppIcon
                                                        name="caret-down"
                                                        size={12}
                                                        color={tc.text}
                                                    />
                                                )}
                                            </Text>
                                        </TouchableOpacity>
                                        {expandedTiers.domani &&
                                            domani.map((item) => (
                                                <UniversalCard
                                                    key={item.id}
                                                    subject={item.materia}
                                                    date={item.perGiorno}
                                                    content={item.compito}
                                                    isCompleted={localDoneIds.includes(
                                                        item.id,
                                                    )}
                                                    onToggleComplete={() =>
                                                        toggleDone(item.id)
                                                    }
                                                    theme={theme}
                                                />
                                            ))}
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
                                                Compiti Futuri ({futuri.length}){" "}
                                                {expandedTiers.futuri ? (
                                                    <AppIcon
                                                        name="caret-up"
                                                        size={12}
                                                        color={tc.text}
                                                    />
                                                ) : (
                                                    <AppIcon
                                                        name="caret-down"
                                                        size={12}
                                                        color={tc.text}
                                                    />
                                                )}
                                            </Text>
                                        </TouchableOpacity>
                                        {expandedTiers.futuri &&
                                            futuri.map((item) => (
                                                <UniversalCard
                                                    key={item.id}
                                                    subject={item.materia}
                                                    date={item.perGiorno}
                                                    content={item.compito}
                                                    isCompleted={localDoneIds.includes(
                                                        item.id,
                                                    )}
                                                    onToggleComplete={() =>
                                                        toggleDone(item.id)
                                                    }
                                                    theme={theme}
                                                />
                                            ))}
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
                                                Completati (
                                                {completatiCompiti.length +
                                                    pastVerifiche.length}
                                                ){" "}
                                                {expandedTiers.completati ? (
                                                    <AppIcon
                                                        name="caret-up"
                                                        size={12}
                                                        color={tc.text}
                                                    />
                                                ) : (
                                                    <AppIcon
                                                        name="caret-down"
                                                        size={12}
                                                        color={tc.text}
                                                    />
                                                )}
                                            </Text>
                                        </TouchableOpacity>
                                        {expandedTiers.completati && (
                                            <>
                                                {pastVerifiche.map((v, idx) => (
                                                    <UniversalCard
                                                        key={`pv-${idx}`}
                                                        subject={v.materia}
                                                        date={v.perGiorno}
                                                        title={`Verifica Svolta: ${v.verifica || ""}`}
                                                        content={
                                                            v.descrizione || ""
                                                        }
                                                        badgeText="PASSATA"
                                                        badgeColor={
                                                            colors.cardAlt
                                                        }
                                                        badgeTextColor={
                                                            colors.textSecondary
                                                        }
                                                        theme={theme}
                                                    />
                                                ))}
                                                {completatiCompiti.map(
                                                    (item) => (
                                                        <UniversalCard
                                                            key={item.id}
                                                            subject={
                                                                item.materia
                                                            }
                                                            date={
                                                                item.perGiorno
                                                            }
                                                            content={
                                                                item.compito
                                                            }
                                                            isCompleted={localDoneIds.includes(
                                                                item.id,
                                                            )}
                                                            onToggleComplete={() =>
                                                                toggleDone(
                                                                    item.id,
                                                                )
                                                            }
                                                            theme={theme}
                                                        />
                                                    ),
                                                )}
                                            </>
                                        )}
                                    </View>
                                )
                            })()}
                    </View>
                )}
            </ScrollView>
        </View>
    )
}

const styles = StyleSheet.create({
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
