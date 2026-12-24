import { AppIcon } from "../components/AppIcon"
import { ActionButton, PressableScale, toast } from "../components/ui"
import { WebInstallIconPicker } from "../components/WebInstallIconPicker"
import React, { useEffect, useState } from "react"
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    Switch,
    AppState,
    Linking,
    TextInput,
    Image,
    Platform,
    ActivityIndicator,
    PermissionsAndroid,
} from "react-native"
import * as Calendar from "expo-calendar/legacy"
import {
    StorageService,
    CalendarSyncConfig,
    UserSettings,
    compitoKey,
} from "../services/storage"
import { PushService } from "../push/pushService"
import { Feedback } from "../services/feedback"
import { FeedbackBox } from "../components/FeedbackPrompt"
import { friendlyError } from "../utils/errors"
import { showDialog } from "../components/Dialog"
import { ApiService } from "../services/apiService"
import { SecureAuthService } from "../services/secureAuth"
import {
    canConfirmDeviceOwner,
    confirmDeviceOwner,
} from "../services/deviceAuth"
import { SchoolYear } from "../services/schoolYear"
import { ErrorReporter, type ReportMeta } from "../services/diagnostics"
import { LogContentsNotice } from "../components/ErrorReportDialog"
import { getColors, ThemeMode, ACCENT_PALETTE } from "../constants/colors"
import {
    APP_ICONS,
    DEFAULT_APP_NAME,
    MAX_APP_NAME_LENGTH,
} from "../constants/appIdentity"
import { ICON_DATA_URIS } from "../constants/iconData"
import { AppShortcutService, CUSTOM_ICON_KEY } from "../services/appShortcut"
import {
    CURRENT_BUILD_CODE,
    CURRENT_BUILD_VERSION,
} from "../services/buildUpdate"
import {
    SECTION_META,
    DEFAULT_SECTION_ORDER,
    HOME_WIDGETS,
    HOME_WIDGET_COUNTS,
    ALWAYS_VISIBLE_SECTIONS,
    ALL_SECTIONS,
} from "../constants/sections"
import {
    ANDROID_WIDGET_PRESETS,
    WidgetSyncService,
} from "../services/widgetSync"

/** Compiti gia' copiati nel calendario del telefono. */
const CALENDAR_ADDED = "calendario_aggiunti"

interface SettingsScreenProps {
    theme: ThemeMode
    onToggleTheme: () => void
    onLogout: () => Promise<void>
    /** Controllo manuale aggiornamenti (OTA + APK). Restituisce un messaggio. */
    onCheckForUpdates?: () => Promise<string | null>
    onUpdateSettings: () => void
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
    theme,
    onToggleTheme,
    onLogout,
    onCheckForUpdates,
    onUpdateSettings,
}) => {
    const [, setSyncConfig] = useState<CalendarSyncConfig | null>(null)
    const [userSettings, setUserSettings] = useState<UserSettings | null>(null)
    // Widget being added (shows a spinner on its button).
    const [addingWidget, setAddingWidget] = useState<string | null>(null)
    const colors = getColors(theme)
    const isDark = theme === "dark"

    const [appNameDraft, setAppNameDraft] = useState("")
    const [appIconDraft, setAppIconDraft] = useState<string | null>(null)

    useEffect(() => {
        ;(async () => {
            setSyncConfig(await StorageService.getCalendarSyncConfig())
            setUserSettings(await StorageService.getUserSettings())
        })()
    }, [])

    const syncAndroidWidgetContents = async () => {
        try {
            await WidgetSyncService.syncWidgetData(
                ApiService.getQRCode(),
                theme,
            )
        } catch (error) {
            console.warn(
                "Could not synchronize Android widget contents:",
                error,
            )
        }
    }

    const handleWidgetAppActive = async () => {
        try {
            const pinnedWidget =
                await WidgetSyncService.consumeLastPinnedWidget()
            if (pinnedWidget) {
                await syncAndroidWidgetContents()
                const label =
                    pinnedWidget.kind === "qr"
                        ? "QR"
                        : pinnedWidget.title ||
                          pinnedWidget.sectionKey ||
                          "contenuto"
                toast.success(`Widget ${label} aggiunto alla schermata Home`)
                return
            }
        } catch (error) {
            console.warn(
                "Could not read Android widget placement result:",
                error,
            )
        }
        await syncAndroidWidgetContents()
    }

    useEffect(() => {
        if (!WidgetSyncService.isAvailable()) return
        void syncAndroidWidgetContents()
        const subscription = AppState.addEventListener("change", (state) => {
            if (state === "active") void handleWidgetAppActive()
        })
        return () => subscription.remove()
        // `theme` must be a dependency: otherwise the AppState listener keeps
        // the initial theme closure and pushes stale colours back to the
        // widget after a theme switch.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [theme])

    const addAndroidWidget = async (
        kind: "qr" | "content",
        preset?: (typeof ANDROID_WIDGET_PRESETS)[number],
    ) => {
        if (addingWidget) return
        setAddingWidget(kind === "qr" ? "qr" : (preset?.sectionKey ?? null))
        try {
            const requested = await WidgetSyncService.requestPin(kind, preset)
            if (requested) {
                toast.info("Conferma la posizione del widget sulla Home")
            } else {
                showDialog(
                    "Consenti l'aggiunta alla schermata Home",
                    "Il telefono non ha aggiunto il widget. Nelle impostazioni dell'app cerca il permesso «Scorciatoie schermata Home», attivalo e riprova.\n\nOppure tieni premuto su uno spazio vuoto della Home e scegli Widget.",
                    [
                        { text: "Non ora", style: "cancel" },
                        {
                            text: "Apri impostazioni",
                            onPress: () => {
                                void Linking.openSettings().catch((error) => {
                                    console.warn(
                                        "Could not open app settings:",
                                        error,
                                    )
                                    showDialog(
                                        "Impostazioni non disponibili",
                                        "Apri le impostazioni Android, cerca Axios Righi e abilita l'aggiunta di scorciatoie alla schermata Home.",
                                    )
                                })
                            },
                        },
                    ],
                )
            }
        } catch (error: any) {
            console.warn("widget:", error)
            toast.error("Widget non aggiunto. Riprova.")
        } finally {
            setAddingWidget(null)
        }
    }

    const updateSettings = async (partial: Partial<UserSettings>) => {
        const updated = await StorageService.saveUserSettings(partial)
        setUserSettings(updated)
        onUpdateSettings()
    }

    // Scelte possibili per l icona della scorciatoia: originale, catalogo
    // (aggiornabile via OTA) e immagine caricata dall utente.
    const iconChoices: { key: string | null; label: string; image: any }[] = [
        {
            key: null,
            label: "Originale",
            image: require("../../assets/icon.png"),
        },
        ...APP_ICONS,
    ]
    // In release l'Image non rende source da require()/expo-asset: uso i
    // data URI base64 (ICON_DATA_URIS) che vengono resi sempre.
    const [customIconUri, setCustomIconUri] = useState<string | null>(null)
    const [savingIdentity, setSavingIdentity] = useState(false)
    const [checkingUpdates, setCheckingUpdates] = useState(false)
    // Account con piu' figli: studente da mostrare.
    const [studenti, setStudenti] = useState<any[]>([])
    const [studenteScelto, setStudenteScelto] = useState<string | null>(
        ApiService.getStudenteScelto(),
    )
    useEffect(() => {
        ApiService.getStudenti()
            .then(setStudenti)
            .catch(() => {})
    }, [])
    // Anno scolastico (solo build development)
    const [schoolYears, setSchoolYears] = useState<string[] | null>(null)
    const [selectedYear, setSelectedYear] = useState<string | null>(
        SchoolYear.selected(),
    )
    useEffect(() => {
        if (!SchoolYear.enabled) return
        const unsub = SchoolYear.subscribe(setSelectedYear)
        ApiService.getSchoolYears()
            .then(setSchoolYears)
            .catch(() => setSchoolYears([]))
        return () => {
            unsub()
        }
    }, [])
    const [logAutoSend, setLogAutoSend] = useState(false)
    const [logReports, setLogReports] = useState<ReportMeta[]>([])
    const [sendingLogs, setSendingLogs] = useState(false)
    const [showLogInfo, setShowLogInfo] = useState(false)

    const [leaving, setLeaving] = useState(false)
    // Chi non ricorda la password resterebbe fuori: prima la puo' vedere.
    const confirmLogout = () =>
        showDialog(
            "Uscire dall'account?",
            "Per rientrare servono codice utente e password. Se non li ricordi, guardali prima di uscire.",
            [
                { text: "Annulla", style: "cancel" },
                ...(canConfirmDeviceOwner
                    ? [{ text: "Mostra password", onPress: showPassword }]
                    : []),
                {
                    text: "Esci",
                    style: "destructive" as const,
                    onPress: async () => {
                        setLeaving(true)
                        await onLogout()
                    },
                },
            ],
        )

    const showPassword = async () => {
        try {
            const confirmed = await confirmDeviceOwner(
                "Mostra la password",
                "Conferma che sei tu per vedere la password di Axios.",
            )
            if (!confirmed) return
        } catch {
            showDialog(
                "Conferma non disponibile",
                "Non è stato possibile aprire lo sblocco del telefono. Imposta un PIN o un'impronta e riprova.",
            )
            return
        }
        const { username, password } = await SecureAuthService.getCredentials()
        if (!password) {
            showDialog(
                "Password",
                "Nessuna password salvata su questo telefono.",
            )
            return
        }
        showDialog(
            "Le tue credenziali Axios",
            undefined,
            [{ text: "Chiudi", style: "cancel" }],
            [
                { label: "Codice utente", value: username },
                { label: "Password", value: password },
            ],
        )
    }

    const [askFeedback, setAskFeedback] = useState(true)
    // Notifiche: null = non disponibili qui (web, Android vecchi).
    const [pushAllowed, setPushAllowed] = useState<boolean | null>(null)
    useEffect(() => {
        if (!PushService.isAvailable() || Number(Platform.Version) < 33) return
        const read = () =>
            PermissionsAndroid.check(
                PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
            )
                .then(setPushAllowed)
                .catch(() => {})
        read()
        const sub = AppState.addEventListener("change", (state) => {
            if (state === "active") read()
        })
        return () => sub.remove()
    }, [])

    const refreshLogs = async () => {
        setAskFeedback(await Feedback.isEnabled())
        setLogAutoSend(await ErrorReporter.getAutoSend())
        setLogReports(await ErrorReporter.list())
    }
    useEffect(() => {
        refreshLogs()
    }, [])

    const sendLogsNow = async () => {
        setSendingLogs(true)
        try {
            await ErrorReporter.queueAll()
            const left = await ErrorReporter.list()
            setLogReports(left)
            if (left.length === 0)
                toast.success("Segnalazioni inviate, grazie!")
            else toast.info("Non inviate: riprovo da solo più tardi")
        } finally {
            setSendingLogs(false)
        }
    }
    const [syncingCalendar, setSyncingCalendar] = useState(false)

    const checkForUpdates = async () => {
        if (!onCheckForUpdates || checkingUpdates) return
        setCheckingUpdates(true)
        try {
            const message = await onCheckForUpdates()
            if (message) toast.success(message)
        } catch (error: any) {
            toast.error(
                friendlyError(
                    error,
                    "Non riesco a controllare gli aggiornamenti. Riprova.",
                ),
            )
        } finally {
            setCheckingUpdates(false)
        }
    }

    useEffect(() => {
        if (!userSettings) return
        setAppNameDraft(userSettings.appName || DEFAULT_APP_NAME)
        setAppIconDraft(userSettings.appIconKey ?? null)
        setCustomIconUri(userSettings.appIconCustomUri ?? null)
    }, [userSettings])

    const pickCustomIcon = async () => {
        try {
            const uri = await AppShortcutService.pickCustomImage()
            if (!uri) return
            setCustomIconUri(uri)
            setAppIconDraft(CUSTOM_ICON_KEY)
        } catch (error: any) {
            console.warn("immagine:", error)
            toast.error("Non riesco a usare questa immagine.")
        }
    }

    // Salva le scelte e chiede al launcher di creare la scorciatoia.
    const saveAppIdentity = async () => {
        if (savingIdentity) return
        setSavingIdentity(true)
        try {
            const cleanName = appNameDraft.trim().slice(0, MAX_APP_NAME_LENGTH)
            const isDefaultName = !cleanName || cleanName === DEFAULT_APP_NAME
            await updateSettings({
                appName: isDefaultName ? null : cleanName,
                appIconKey: appIconDraft,
                appIconCustomUri:
                    appIconDraft === CUSTOM_ICON_KEY ? customIconUri : null,
            })
            if (!AppShortcutService.isAvailable()) {
                toast.success("Nome salvato")
                return
            }
            const ok = await AppShortcutService.pin(
                appIconDraft,
                cleanName,
                customIconUri,
            )
            if (!ok)
                throw new Error(
                    "Il telefono non ha aggiunto l'icona alla Home.",
                )
            toast.success("Salvato: conferma la scorciatoia sulla Home")
        } catch (error: any) {
            console.warn("scorciatoia:", error)
            toast.error(
                friendlyError(error, "Icona non aggiunta alla Home. Riprova."),
            )
        } finally {
            setSavingIdentity(false)
        }
    }

    const sectionOrder = userSettings?.sectionOrder || DEFAULT_SECTION_ORDER
    const homeSections = userSettings?.homeSections ?? ["timeline", "verifiche"]
    const visibleModules = userSettings?.visibleModules || {}
    const isVisible = (key: string) => visibleModules[key] !== false
    const barSlots = userSettings?.showQrFab === false ? 4 : 3

    const moveSection = (index: number, direction: -1 | 1) => {
        const newIndex = index + direction
        if (newIndex < 0 || newIndex >= sectionOrder.length) return
        const updated = [...sectionOrder]
        const temp = updated[index]
        updated[index] = updated[newIndex]
        updated[newIndex] = temp
        updateSettings({ sectionOrder: updated })
    }

    const moveWidget = (index: number, direction: -1 | 1) => {
        const newIndex = index + direction
        if (newIndex < 0 || newIndex >= homeSections.length) return
        const updated = [...homeSections]
        const temp = updated[index]
        updated[index] = updated[newIndex]
        updated[newIndex] = temp
        updateSettings({ homeSections: updated })
    }

    const toggleWidget = (key: string) => {
        const enabled = homeSections.includes(key)
        if (enabled) {
            updateSettings({
                homeSections: homeSections.filter((k) => k !== key),
            })
            return
        }
        const canonicalIndex = HOME_WIDGETS.findIndex((w) => w.key === key)
        const updated = [...homeSections]
        let insertAt = updated.length
        for (let i = 0; i < updated.length; i++) {
            const other = HOME_WIDGETS.findIndex((w) => w.key === updated[i])
            if (other > canonicalIndex) {
                insertAt = i
                break
            }
        }
        updated.splice(insertAt, 0, key)
        updateSettings({ homeSections: updated })
    }

    const toggleSectionVisible = (key: string) => {
        if (ALWAYS_VISIBLE_SECTIONS.includes(key)) return
        const updated = { ...visibleModules }
        updated[key] = !isVisible(key)
        updateSettings({ visibleModules: updated })
    }

    const handleReset = () => {
        showDialog(
            "Ripristina impostazioni",
            "Tutte le personalizzazioni (home, sezioni, colori, navigazione) torneranno ai valori predefiniti.",
            [
                { text: "Annulla", style: "cancel" },
                {
                    text: "Ripristina",
                    style: "destructive",
                    onPress: async () => {
                        const clean = await StorageService.resetUserSettings()
                        setUserSettings(clean)
                        onUpdateSettings()
                        toast.success("Impostazioni ripristinate")
                    },
                },
            ],
        )
    }

    const confirmSyncCalendar = () =>
        showDialog(
            "Aggiungere i compiti al calendario?",
            "Aggiungo al calendario del telefono i compiti dei prossimi giorni. Per toglierli dovrai cancellarli dal calendario.",
            [
                { text: "Annulla", style: "cancel" },
                { text: "Aggiungi", onPress: handleSyncCalendar },
            ],
        )

    const handleSyncCalendar = async () => {
        if (syncingCalendar) return
        setSyncingCalendar(true)
        try {
            const { status } = await Calendar.requestCalendarPermissionsAsync()
            if (status !== "granted") {
                toast.error("Serve il permesso per il calendario")
                return
            }

            const calendars = await Calendar.getCalendarsAsync(
                Calendar.EntityTypes.EVENT,
            )
            let targetCalendar =
                calendars.find((c) => c.isPrimary && c.allowsModifications) ||
                calendars.find((c) => c.allowsModifications) ||
                calendars[0]

            if (!targetCalendar) {
                toast.error("Nessun calendario modificabile sul dispositivo")
                return
            }

            // Solo i compiti ancora da fare e non gia' aggiunti: ogni tocco in
            // piu' creerebbe doppioni.
            const added: string[] =
                (await StorageService.getFlag(CALENDAR_ADDED)) || []
            const today = new Date().setHours(0, 0, 0, 0)
            const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
            let count = 0
            for (const c of await ApiService.getCompiti()) {
                const [d, m, y] = String(c?.perGiorno ?? "")
                    .split("/")
                    .map(Number)
                const start = new Date(y, m - 1, d, 8)
                const key = compitoKey(c)
                if (!(start.getTime() >= today) || added.includes(key)) continue
                await Calendar.createEventAsync(targetCalendar.id, {
                    title: `[Compito] ${c.materia}: ${c.compito}`,
                    startDate: start,
                    endDate: new Date(y, m - 1, d, 9),
                    timeZone: tz,
                    allDay: true,
                    notes: c.compito,
                })
                added.push(key)
                count++
                await StorageService.setFlag(CALENDAR_ADDED, added.slice(-500))
            }
            toast.success(
                count === 0
                    ? "Nessun compito nuovo da aggiungere"
                    : count === 1
                      ? "1 compito aggiunto al calendario"
                      : `${count} compiti aggiunti al calendario`,
            )
        } catch (e: any) {
            console.warn("calendario:", e)
            toast.error(
                friendlyError(e, "Non riesco a scrivere nel calendario."),
            )
        } finally {
            setSyncingCalendar(false)
        }
    }

    const renderCard = (title: React.ReactNode, children: React.ReactNode) => (
        <View
            style={[
                styles.card,
                { backgroundColor: colors.card, borderColor: colors.border },
            ]}
        >
            <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                {title}
            </Text>
            {children}
        </View>
    )

    const renderSwitchRow = (
        label: string,
        desc: string,
        value: boolean,
        onChange: (val: boolean) => void,
        disabled?: boolean,
    ) => (
        <View style={[styles.settingRow, disabled && { opacity: 0.45 }]}>
            <View style={{ flex: 1, marginRight: 10 }}>
                <Text
                    style={[styles.settingLabel, { color: colors.textPrimary }]}
                >
                    {label}
                </Text>
                <Text
                    style={[
                        styles.settingDesc,
                        { color: colors.textSecondary },
                    ]}
                >
                    {desc}
                </Text>
            </View>
            <Switch
                value={value}
                disabled={disabled}
                onValueChange={onChange}
                trackColor={{ false: colors.border, true: colors.accent }}
                thumbColor="#FFFFFF"
            />
        </View>
    )

    const renderMoveActions = (
        index: number,
        length: number,
        onMove: (dir: -1 | 1) => void,
        forceDisabled?: boolean,
    ) => (
        <View style={styles.reorderActions}>
            <TouchableOpacity
                disabled={forceDisabled || index === 0}
                onPress={() => onMove(-1)}
                style={[
                    styles.reorderBtn,
                    {
                        backgroundColor: colors.card,
                        borderColor: colors.border,
                    },
                    (forceDisabled || index === 0) && { opacity: 0.3 },
                ]}
            >
                <Text style={{ color: colors.textPrimary, fontWeight: "bold" }}>
                    <AppIcon
                        name="caret-up"
                        size={12}
                        color={colors.textPrimary}
                    />
                </Text>
            </TouchableOpacity>
            <TouchableOpacity
                disabled={forceDisabled || index === length - 1}
                onPress={() => onMove(1)}
                style={[
                    styles.reorderBtn,
                    {
                        backgroundColor: colors.card,
                        borderColor: colors.border,
                    },
                    (forceDisabled || index === length - 1) && { opacity: 0.3 },
                ]}
            >
                <Text style={{ color: colors.textPrimary, fontWeight: "bold" }}>
                    <AppIcon
                        name="caret-down"
                        size={12}
                        color={colors.textPrimary}
                    />
                </Text>
            </TouchableOpacity>
        </View>
    )

    return (
        <>
            <ScrollView
                keyboardShouldPersistTaps="handled"
                style={[
                    styles.container,
                    { backgroundColor: colors.background },
                ]}
            >
                <View style={styles.header}>
                    <Text style={[styles.title, { color: colors.textPrimary }]}>
                        Impostazioni
                    </Text>
                    <Text
                        style={[
                            styles.subtitle,
                            { color: colors.textSecondary },
                        ]}
                    >
                        Aspetto, notifiche, account e aggiornamenti.
                    </Text>
                </View>

                {/* In cima: chi ha un problema deve poterlo scrivere subito. */}
                {renderCard(
                    <>
                        <AppIcon
                            name="comment"
                            size={16}
                            color={colors.textPrimary}
                        />{" "}
                        Qualcosa non va?
                    </>,
                    <FeedbackBox theme={theme} />,
                )}

                {/* ASPETTO & PREFERENZE */}
                {renderCard(
                    <>
                        <AppIcon
                            name="paint-brush"
                            size={16}
                            color={colors.textPrimary}
                        />{" "}
                        Aspetto
                    </>,
                    <>
                        <Text
                            style={[
                                styles.label,
                                { color: colors.textSecondary },
                            ]}
                        >
                            Tema
                        </Text>
                        <View style={styles.dropdownRow}>
                            <TouchableOpacity
                                style={[
                                    styles.themeOption,
                                    {
                                        backgroundColor: colors.cardAlt,
                                        borderColor: colors.border,
                                    },
                                    isDark && {
                                        backgroundColor: colors.accent,
                                        borderColor: colors.accent,
                                    },
                                ]}
                                onPress={() => {
                                    if (!isDark) onToggleTheme()
                                }}
                            >
                                <Text
                                    style={[
                                        styles.themeOptionText,
                                        { color: colors.textSecondary },
                                        isDark && styles.themeOptionTextActive,
                                    ]}
                                >
                                    <AppIcon
                                        name="moon-o"
                                        size={13}
                                        color={colors.textSecondary}
                                    />{" "}
                                    Scuro
                                </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[
                                    styles.themeOption,
                                    {
                                        backgroundColor: colors.cardAlt,
                                        borderColor: colors.border,
                                    },
                                    !isDark && {
                                        backgroundColor: colors.accent,
                                        borderColor: colors.accent,
                                    },
                                ]}
                                onPress={() => {
                                    if (isDark) onToggleTheme()
                                }}
                            >
                                <Text
                                    style={[
                                        styles.themeOptionText,
                                        { color: colors.textSecondary },
                                        !isDark && styles.themeOptionTextActive,
                                    ]}
                                >
                                    <AppIcon
                                        name="sun-o"
                                        size={13}
                                        color={colors.textSecondary}
                                    />{" "}
                                    Chiaro
                                </Text>
                            </TouchableOpacity>
                        </View>

                        <Text
                            style={[
                                styles.label,
                                { color: colors.textSecondary },
                            ]}
                        >
                            Colore dell'app
                        </Text>
                        <View style={styles.swatchRow}>
                            {ACCENT_PALETTE.map((option) => {
                                const active =
                                    (userSettings?.accentColor ?? null) ===
                                    option.color
                                return (
                                    <TouchableOpacity
                                        key={option.key}
                                        activeOpacity={0.8}
                                        onPress={() =>
                                            updateSettings({
                                                accentColor: option.color,
                                            })
                                        }
                                        style={[
                                            styles.swatch,
                                            {
                                                backgroundColor:
                                                    option.color ||
                                                    colors.cardAlt,
                                                borderColor: active
                                                    ? colors.textPrimary
                                                    : colors.border,
                                            },
                                            active && styles.swatchActive,
                                        ]}
                                    >
                                        {option.color === null && (
                                            <Text
                                                style={{
                                                    fontSize: 13,
                                                    color: colors.textSecondary,
                                                }}
                                            >
                                                <AppIcon
                                                    name="star"
                                                    size={13}
                                                    color={colors.textSecondary}
                                                />
                                            </Text>
                                        )}
                                    </TouchableOpacity>
                                )
                            })}
                        </View>
                        <Text
                            style={[
                                styles.settingDesc,
                                { color: colors.textSecondary },
                            ]}
                        >
                            Selezione:{" "}
                            {ACCENT_PALETTE.find(
                                (a) =>
                                    a.color ===
                                    (userSettings?.accentColor ?? null),
                            )?.name || "Predefinito"}
                        </Text>

                        {renderSwitchRow(
                            "Mostra i nomi sotto le icone in basso",
                            "Utile finché non riconosci le icone",
                            userSettings?.showTabLabels ?? true,
                            (val) => updateSettings({ showTabLabels: val }),
                        )}

                        <View style={styles.settingRow}>
                            <View style={{ flex: 1, marginRight: 10 }}>
                                <Text
                                    style={[
                                        styles.settingLabel,
                                        { color: colors.textPrimary },
                                    ]}
                                >
                                    Compiti: apri come
                                </Text>
                                <Text
                                    style={[
                                        styles.settingDesc,
                                        { color: colors.textSecondary },
                                    ]}
                                >
                                    Calendario oppure elenco
                                </Text>
                            </View>
                            <View style={styles.segmentedMini}>
                                <TouchableOpacity
                                    style={[
                                        styles.miniBtn,
                                        userSettings?.defaultCompitiView ===
                                            "calendario" && {
                                            backgroundColor: colors.accent,
                                        },
                                    ]}
                                    onPress={() =>
                                        updateSettings({
                                            defaultCompitiView: "calendario",
                                        })
                                    }
                                >
                                    <Text
                                        style={[
                                            styles.miniBtnText,
                                            userSettings?.defaultCompitiView ===
                                                "calendario" && {
                                                color: "#FFF",
                                            },
                                        ]}
                                    >
                                        Calendario
                                    </Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[
                                        styles.miniBtn,
                                        userSettings?.defaultCompitiView ===
                                            "lista" && {
                                            backgroundColor: colors.accent,
                                        },
                                    ]}
                                    onPress={() =>
                                        updateSettings({
                                            defaultCompitiView: "lista",
                                        })
                                    }
                                >
                                    <Text
                                        style={[
                                            styles.miniBtnText,
                                            userSettings?.defaultCompitiView ===
                                                "lista" && {
                                                color: "#FFF",
                                            },
                                        ]}
                                    >
                                        Lista
                                    </Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    </>,
                )}

                {/* ICONA E NOME (scorciatoia sulla Home) */}
                {renderCard(
                    <>
                        <AppIcon
                            name="mobile"
                            size={16}
                            color={colors.textPrimary}
                        />{" "}
                        Icona e nome
                    </>,
                    <>
                        <Text
                            style={[
                                styles.settingDesc,
                                { color: colors.textSecondary },
                            ]}
                        >
                            {Platform.OS === "android"
                                ? "Scegli un'icona (o caricane una tua) e un nome: con Salva compare sulla schermata Home una seconda icona che apre l'app. Quella originale resta tra le app e puoi toglierla dalla Home."
                                : "Il nome personalizzato compare nella schermata di accesso e nel titolo della pagina."}
                        </Text>

                        {Platform.OS === "android" && (
                            <>
                                <Text
                                    style={[
                                        styles.label,
                                        { color: colors.textSecondary },
                                    ]}
                                >
                                    Icona
                                </Text>
                                <View style={styles.iconGrid}>
                                    {iconChoices.map((icon) => {
                                        const active = appIconDraft === icon.key
                                        return (
                                            <TouchableOpacity
                                                key={icon.key ?? "default"}
                                                activeOpacity={0.8}
                                                onPress={() =>
                                                    setAppIconDraft(icon.key)
                                                }
                                                accessibilityRole="button"
                                                accessibilityLabel={icon.label}
                                                accessibilityState={{
                                                    selected: active,
                                                }}
                                                style={[
                                                    styles.iconTile,
                                                    {
                                                        backgroundColor:
                                                            colors.cardAlt,
                                                        borderColor: active
                                                            ? colors.accent
                                                            : colors.border,
                                                    },
                                                ]}
                                            >
                                                <Image
                                                    source={
                                                        ICON_DATA_URIS[
                                                            icon.key ??
                                                                "default"
                                                        ]
                                                            ? {
                                                                  uri: ICON_DATA_URIS[
                                                                      icon.key ??
                                                                          "default"
                                                                  ],
                                                              }
                                                            : icon.image
                                                    }
                                                    style={styles.iconTileImage}
                                                    resizeMode="cover"
                                                />
                                            </TouchableOpacity>
                                        )
                                    })}

                                    {/* Immagine caricata dall utente */}
                                    <TouchableOpacity
                                        activeOpacity={0.8}
                                        onPress={pickCustomIcon}

                                        accessibilityRole="button"
                                        accessibilityLabel="Carica un'immagine"
                                        style={[
                                            styles.iconTile,
                                            {
                                                backgroundColor: colors.cardAlt,
                                                borderColor:
                                                    appIconDraft ===
                                                    CUSTOM_ICON_KEY
                                                        ? colors.accent
                                                        : colors.border,
                                            },
                                        ]}
                                    >
                                        {customIconUri ? (
                                            <Image
                                                source={{ uri: customIconUri }}
                                                style={styles.iconTileImage}
                                                resizeMode="cover"
                                            />
                                        ) : (
                                            <AppIcon
                                                name="plus"
                                                size={18}
                                                color={colors.textSecondary}
                                            />
                                        )}
                                    </TouchableOpacity>
                                </View>
                                {customIconUri && (
                                    <TouchableOpacity
                                        onPress={pickCustomIcon}
                                        accessibilityRole="button"
                                    >
                                        <Text
                                            style={[
                                                styles.settingDesc,
                                                { color: colors.accent },
                                            ]}
                                        >
                                            Cambia immagine caricata
                                        </Text>
                                    </TouchableOpacity>
                                )}
                            </>
                        )}

                        <Text
                            style={[
                                styles.label,
                                { color: colors.textSecondary },
                            ]}
                        >
                            Nome
                        </Text>
                        <TextInput
                            style={[
                                styles.identityInput,
                                {
                                    backgroundColor: colors.cardAlt,
                                    borderColor: colors.border,
                                    color: colors.textPrimary,
                                },
                            ]}
                            value={appNameDraft}
                            onChangeText={setAppNameDraft}
                            placeholder={DEFAULT_APP_NAME}
                            placeholderTextColor={colors.textSecondary}
                            maxLength={MAX_APP_NAME_LENGTH}
                        />

                        <ActionButton
                            theme={theme}
                            icon={
                                Platform.OS === "android"
                                    ? "plus-circle"
                                    : "check"
                            }
                            label={
                                Platform.OS === "android"
                                    ? "Salva e aggiungi alla Home"
                                    : "Salva"
                            }
                            loadingLabel="Salvataggio..."
                            loading={savingIdentity}
                            onPress={saveAppIdentity}
                        />
                    </>,
                )}

                {/* ICONA E NOME PER L'INSTALLAZIONE (solo PWA) */}
                {Platform.OS === "web" &&
                    renderCard(
                        <>
                            <AppIcon
                                name="download"
                                size={16}
                                color={colors.textPrimary}
                            />{" "}
                            Icona e nome dell'app installata
                        </>,
                        <WebInstallIconPicker theme={theme} />,
                    )}

                {/* HOME PAGE */}
                {renderCard(
                    <>
                        <AppIcon
                            name="home"
                            size={16}
                            color={colors.textPrimary}
                        />{" "}
                        Home Page
                    </>,
                    <>
                        <Text
                            style={[
                                styles.settingDesc,
                                {
                                    color: colors.textSecondary,
                                    marginBottom: 12,
                                },
                            ]}
                        >
                            Scegli quali blocchi mostrare nella schermata Home e
                            in che ordine. Usa le frecce per spostarli e l'icona
                            occhio per attivarli o disattivarli.
                        </Text>

                        {(() => {
                            const orderedKeys = [
                                ...homeSections,
                                ...HOME_WIDGETS.map((w) => w.key).filter(
                                    (k) => !homeSections.includes(k),
                                ),
                            ]
                            return orderedKeys.map((key) => {
                                const widget = HOME_WIDGETS.find(
                                    (w) => w.key === key,
                                ) || {
                                    key,
                                    label: key,
                                    icon: "thumb-tack",
                                }
                                const enabled = homeSections.includes(key)
                                const position = homeSections.indexOf(key)
                                return (
                                    <View
                                        key={widget.key}
                                        style={[
                                            styles.reorderRow,
                                            {
                                                backgroundColor: colors.cardAlt,
                                                borderColor: colors.border,
                                                opacity: enabled ? 1 : 0.5,
                                            },
                                        ]}
                                    >
                                        <View
                                            style={{
                                                flexDirection: "row",
                                                alignItems: "center",
                                                flex: 1,
                                            }}
                                        >
                                            <AppIcon
                                                name={widget.icon}
                                                size={18}
                                                color={colors.textPrimary}
                                                style={{ marginRight: 10 }}
                                            />
                                            <View style={{ flex: 1 }}>
                                                <Text
                                                    style={[
                                                        styles.reorderText,
                                                        {
                                                            color: colors.textPrimary,
                                                        },
                                                    ]}
                                                >
                                                    {widget.label}
                                                </Text>
                                                <Text
                                                    style={{
                                                        fontSize: 11,
                                                        color: enabled
                                                            ? colors.accent
                                                            : colors.textSecondary,
                                                    }}
                                                >
                                                    {enabled
                                                        ? "Posizione " +
                                                          (position + 1) +
                                                          " in Home"
                                                        : "Nascosto dalla Home"}
                                                </Text>
                                            </View>
                                        </View>
                                        {enabled
                                            ? renderMoveActions(
                                                  position,
                                                  homeSections.length,
                                                  (dir) =>
                                                      moveWidget(position, dir),
                                              )
                                            : renderMoveActions(
                                                  0,
                                                  0,
                                                  () => undefined,
                                                  true,
                                              )}
                                        <TouchableOpacity
                                            onPress={() => toggleWidget(key)}
                                            style={[
                                                styles.reorderBtn,
                                                {
                                                    backgroundColor:
                                                        colors.card,
                                                    borderColor: colors.border,
                                                },
                                                { marginLeft: 6 },
                                            ]}
                                        >
                                            <Text style={{ fontSize: 14 }}>
                                                {enabled ? (
                                                    <AppIcon
                                                        name="eye"
                                                        size={14}
                                                        color={
                                                            colors.textPrimary
                                                        }
                                                    />
                                                ) : (
                                                    <AppIcon
                                                        name="ban"
                                                        size={14}
                                                        color={
                                                            colors.textSecondary
                                                        }
                                                    />
                                                )}
                                            </Text>
                                        </TouchableOpacity>
                                    </View>
                                )
                            })
                        })()}

                        <View style={styles.settingRow}>
                            <View style={{ flex: 1, marginRight: 10 }}>
                                <Text
                                    style={[
                                        styles.settingLabel,
                                        { color: colors.textPrimary },
                                    ]}
                                >
                                    Elementi per blocco
                                </Text>
                                <Text
                                    style={[
                                        styles.settingDesc,
                                        { color: colors.textSecondary },
                                    ]}
                                >
                                    Quanti elementi mostrare in ogni blocco
                                    della Home
                                </Text>
                            </View>
                            <View style={styles.segmentedMini}>
                                {HOME_WIDGET_COUNTS.map((count) => (
                                    <TouchableOpacity
                                        key={count}
                                        style={[
                                            styles.miniBtn,
                                            userSettings?.homeWidgetCount ===
                                                count && {
                                                backgroundColor: colors.accent,
                                            },
                                        ]}
                                        onPress={() =>
                                            updateSettings({
                                                homeWidgetCount: count,
                                            })
                                        }
                                    >
                                        <Text
                                            style={[
                                                styles.miniBtnText,
                                                userSettings?.homeWidgetCount ===
                                                    count && {
                                                    color: "#FFF",
                                                },
                                            ]}
                                        >
                                            {count}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </View>
                        </View>

                        {renderSwitchRow(
                            "Mostra saluto con nome",
                            "Intestazione con nome, cognome e classe in Home",
                            userSettings?.homeShowHeader !== false,
                            (val) => updateSettings({ homeShowHeader: val }),
                        )}

                        {renderSwitchRow(
                            "Orario in Home: mostra domani",
                            "Mostra le lezioni di domani invece di quelle di oggi",
                            userSettings?.homeOrarioNextDay === true,
                            (val) => updateSettings({ homeOrarioNextDay: val }),
                        )}
                        {renderSwitchRow(
                            "Assenze: solo da giustificare",
                            "In Home solo quelle da giustificare, più i ritardi e le uscite di oggi",
                            userSettings?.homeAssenzeOnlyPending === true,
                            (val) =>
                                updateSettings({
                                    homeAssenzeOnlyPending: val,
                                }),
                        )}
                    </>,
                )}

                {/* SEZIONI & BARRA */}
                {renderCard(
                    <>
                        <AppIcon
                            name="compass"
                            size={16}
                            color={colors.textPrimary}
                        />{" "}
                        Sezioni e barra in basso
                    </>,
                    <>
                        <Text
                            style={[
                                styles.settingDesc,
                                {
                                    color: colors.textSecondary,
                                    marginBottom: 12,
                                },
                            ]}
                        >
                            Le prime {barSlots} sezioni visibili sopra la riga
                            compaiono nella barra in basso, le successive nel
                            menu Altro. Usa le frecce per riordinare e l'icona
                            occhio per nascondere sezioni che non usi.
                        </Text>

                        {(() => {
                            let visibleCount = 0
                            return sectionOrder.map(
                                (secKey: string, idx: number) => {
                                    const meta = SECTION_META[secKey] || {
                                        label: secKey,
                                        icon: "thumb-tack",
                                    }
                                    const locked =
                                        ALWAYS_VISIBLE_SECTIONS.includes(secKey)
                                    const shown = isVisible(secKey)
                                    if (shown) visibleCount += 1
                                    const inBar =
                                        shown && visibleCount <= barSlots
                                    const showDivider =
                                        shown && visibleCount === barSlots

                                    return (
                                        <React.Fragment key={secKey}>
                                            <View
                                                style={[
                                                    styles.reorderRow,
                                                    {
                                                        backgroundColor:
                                                            colors.cardAlt,
                                                        borderColor:
                                                            colors.border,
                                                        opacity: shown
                                                            ? 1
                                                            : 0.5,
                                                    },
                                                ]}
                                            >
                                                <View
                                                    style={{
                                                        flexDirection: "row",
                                                        alignItems: "center",
                                                        flex: 1,
                                                    }}
                                                >
                                                    <AppIcon
                                                        name={meta.icon}
                                                        size={18}
                                                        color={
                                                            colors.textPrimary
                                                        }
                                                        style={{
                                                            marginRight: 10,
                                                        }}
                                                    />
                                                    <View style={{ flex: 1 }}>
                                                        <Text
                                                            style={[
                                                                styles.reorderText,
                                                                {
                                                                    color: colors.textPrimary,
                                                                },
                                                            ]}
                                                        >
                                                            {meta.label}
                                                        </Text>
                                                        <Text
                                                            style={{
                                                                fontSize: 11,
                                                                color: inBar
                                                                    ? colors.accent
                                                                    : colors.textSecondary,
                                                            }}
                                                        >
                                                            {!shown
                                                                ? "Sezione nascosta"
                                                                : inBar
                                                                  ? `Barra in basso, posto ${visibleCount}`
                                                                  : "Menu Altro"}
                                                        </Text>
                                                    </View>
                                                </View>
                                                <View
                                                    style={
                                                        styles.reorderActions
                                                    }
                                                >
                                                    <TouchableOpacity
                                                        disabled={idx === 0}
                                                        onPress={() =>
                                                            moveSection(idx, -1)
                                                        }
                                                        style={[
                                                            styles.reorderBtn,
                                                            {
                                                                backgroundColor:
                                                                    colors.card,
                                                                borderColor:
                                                                    colors.border,
                                                            },
                                                            idx === 0 && {
                                                                opacity: 0.3,
                                                            },
                                                        ]}
                                                    >
                                                        <Text
                                                            style={{
                                                                color: colors.textPrimary,
                                                                fontWeight:
                                                                    "bold",
                                                            }}
                                                        >
                                                            <AppIcon
                                                                name="caret-up"
                                                                size={12}
                                                                color={
                                                                    colors.textPrimary
                                                                }
                                                            />
                                                        </Text>
                                                    </TouchableOpacity>
                                                    <TouchableOpacity
                                                        disabled={
                                                            idx ===
                                                            sectionOrder.length -
                                                                1
                                                        }
                                                        onPress={() =>
                                                            moveSection(idx, 1)
                                                        }
                                                        style={[
                                                            styles.reorderBtn,
                                                            {
                                                                backgroundColor:
                                                                    colors.card,
                                                                borderColor:
                                                                    colors.border,
                                                            },
                                                            idx ===
                                                                sectionOrder.length -
                                                                    1 && {
                                                                opacity: 0.3,
                                                            },
                                                        ]}
                                                    >
                                                        <Text
                                                            style={{
                                                                color: colors.textPrimary,
                                                                fontWeight:
                                                                    "bold",
                                                            }}
                                                        >
                                                            <AppIcon
                                                                name="caret-down"
                                                                size={12}
                                                                color={
                                                                    colors.textPrimary
                                                                }
                                                            />
                                                        </Text>
                                                    </TouchableOpacity>
                                                    <TouchableOpacity
                                                        disabled={locked}
                                                        onPress={() =>
                                                            toggleSectionVisible(
                                                                secKey,
                                                            )
                                                        }
                                                        style={[
                                                            styles.reorderBtn,
                                                            {
                                                                backgroundColor:
                                                                    colors.card,
                                                                borderColor:
                                                                    colors.border,
                                                            },
                                                            locked && {
                                                                opacity: 0.35,
                                                            },
                                                        ]}
                                                    >
                                                        <Text
                                                            style={{
                                                                fontSize: 13,
                                                            }}
                                                        >
                                                            {shown ? (
                                                                <AppIcon
                                                                    name="eye"
                                                                    size={14}
                                                                    color={
                                                                        colors.textPrimary
                                                                    }
                                                                />
                                                            ) : (
                                                                <AppIcon
                                                                    name="ban"
                                                                    size={14}
                                                                    color={
                                                                        colors.textSecondary
                                                                    }
                                                                />
                                                            )}
                                                        </Text>
                                                    </TouchableOpacity>
                                                </View>
                                            </View>

                                            {showDivider && (
                                                <View
                                                    style={
                                                        styles.dividerContainer
                                                    }
                                                >
                                                    <View
                                                        style={[
                                                            styles.dividerLine,
                                                            {
                                                                backgroundColor:
                                                                    colors.accent,
                                                            },
                                                        ]}
                                                    />
                                                    <Text
                                                        style={[
                                                            styles.dividerText,
                                                            {
                                                                color: colors.accent,
                                                            },
                                                        ]}
                                                    >
                                                        BARRA INFERIORE ──
                                                        DIVISORE ── MENÙ ALTRO
                                                    </Text>
                                                    <View
                                                        style={[
                                                            styles.dividerLine,
                                                            {
                                                                backgroundColor:
                                                                    colors.accent,
                                                            },
                                                        ]}
                                                    />
                                                </View>
                                            )}
                                        </React.Fragment>
                                    )
                                },
                            )
                        })()}
                    </>,
                )}

                {/* NAVIGAZIONE */}
                {renderCard(
                    <>
                        <AppIcon
                            name="rocket"
                            size={16}
                            color={colors.textPrimary}
                        />{" "}
                        Navigazione
                    </>,
                    <>
                        <Text
                            style={[
                                styles.label,
                                { color: colors.textSecondary },
                            ]}
                        >
                            Schermata iniziale
                        </Text>
                        <Text
                            style={[
                                styles.settingDesc,
                                {
                                    color: colors.textSecondary,
                                    marginBottom: 10,
                                },
                            ]}
                        >
                            Sezione aperta all'avvio dell'app (solo sezioni
                            visibili).
                        </Text>
                        <View style={styles.chipWrap}>
                            {sectionOrder
                                .filter((key) => isVisible(key))
                                .map((key: string) => {
                                    const meta = SECTION_META[key] || {
                                        label: key,
                                        icon: "thumb-tack",
                                    }
                                    const active =
                                        userSettings?.defaultLandingTab === key
                                    return (
                                        <TouchableOpacity
                                            key={key}
                                            onPress={() =>
                                                updateSettings({
                                                    defaultLandingTab: key,
                                                })
                                            }
                                            style={[
                                                styles.chip,
                                                {
                                                    backgroundColor: active
                                                        ? colors.accent
                                                        : colors.cardAlt,
                                                    borderColor: active
                                                        ? colors.accent
                                                        : colors.border,
                                                },
                                            ]}
                                        >
                                            <Text
                                                style={[
                                                    styles.chipText,
                                                    {
                                                        color: active
                                                            ? "#FFFFFF"
                                                            : colors.textPrimary,
                                                    },
                                                ]}
                                            >
                                                <AppIcon
                                                    name={meta.icon}
                                                    size={13}
                                                    color={
                                                        active
                                                            ? "#FFFFFF"
                                                            : colors.textPrimary
                                                    }
                                                />{" "}
                                                {meta.label}
                                            </Text>
                                        </TouchableOpacity>
                                    )
                                })}
                        </View>

                        {renderSwitchRow(
                            "Pulsante QR nella barra",
                            "Mostra il badge QR al centro della barra in basso",
                            userSettings?.showQrFab !== false,
                            (val) => updateSettings({ showQrFab: val }),
                        )}
                    </>,
                )}

                {/* WIDGET ANDROID */}
                {renderCard(
                    <>
                        <AppIcon
                            name="puzzle-piece"
                            size={16}
                            color={colors.textPrimary}
                        />{" "}
                        Widget sulla schermata Home
                    </>,
                    !WidgetSyncService.isAvailable() ? (
                        <Text
                            style={[
                                styles.settingDesc,
                                { color: colors.textSecondary },
                            ]}
                        >
                            I widget sono disponibili solo nell’app Android.
                        </Text>
                    ) : (
                        <>
                            <Text
                                style={[
                                    styles.settingDesc,
                                    {
                                        color: colors.textSecondary,
                                        marginBottom: 12,
                                    },
                                ]}
                            >
                                Tocca Aggiungi e conferma la posizione sulla
                                Home. I contenuti si aggiornano da soli ogni 30
                                minuti.
                            </Text>

                            {[
                                {
                                    key: "qr",
                                    icon: "qrcode",
                                    title: "Codice QR",
                                    subtitle:
                                        "Il tuo pass d’ingresso, sempre a portata di mano",
                                    onAdd: () => addAndroidWidget("qr"),
                                },
                                ...ANDROID_WIDGET_PRESETS.map((preset) => ({
                                    key: preset.sectionKey,
                                    icon:
                                        ALL_SECTIONS.find(
                                            (item) =>
                                                item.key === preset.sectionKey,
                                        )?.icon ?? "thumb-tack",
                                    title: preset.title,
                                    subtitle: "Ultimi contenuti della sezione",
                                    onAdd: () =>
                                        addAndroidWidget("content", preset),
                                })),
                            ].map((item, index) => {
                                const busy = addingWidget === item.key
                                return (
                                    <View
                                        key={item.key}
                                        style={[
                                            styles.widgetRow,
                                            {
                                                borderColor: colors.border,
                                                borderTopWidth:
                                                    index === 0 ? 0 : 1,
                                            },
                                        ]}
                                    >
                                        <View
                                            style={[
                                                styles.widgetRowIcon,
                                                {
                                                    backgroundColor:
                                                        colors.cardAlt,
                                                    borderColor: colors.border,
                                                },
                                            ]}
                                        >
                                            <AppIcon
                                                name={item.icon}
                                                size={18}
                                                color={colors.accent}
                                            />
                                        </View>
                                        <View style={{ flex: 1 }}>
                                            <Text
                                                style={[
                                                    styles.widgetRowTitle,
                                                    {
                                                        color: colors.textPrimary,
                                                    },
                                                ]}
                                                numberOfLines={1}
                                            >
                                                {item.title}
                                            </Text>
                                            <Text
                                                style={[
                                                    styles.widgetRowSubtitle,
                                                    {
                                                        color: colors.textSecondary,
                                                    },
                                                ]}
                                                numberOfLines={1}
                                            >
                                                {item.subtitle}
                                            </Text>
                                        </View>
                                        <PressableScale
                                            onPress={() => void item.onAdd()}
                                            disabled={addingWidget !== null}
                                            accessibilityRole="button"
                                            accessibilityLabel={
                                                "Aggiungi widget " + item.title
                                            }
                                            style={[
                                                styles.widgetAddButton,
                                                {
                                                    backgroundColor:
                                                        colors.accent,
                                                },
                                            ]}
                                        >
                                            {busy ? (
                                                <ActivityIndicator
                                                    size="small"
                                                    color="#FFFFFF"
                                                />
                                            ) : (
                                                <AppIcon
                                                    name="plus"
                                                    size={12}
                                                    color="#FFFFFF"
                                                />
                                            )}
                                            <Text
                                                style={
                                                    styles.widgetAddButtonText
                                                }
                                            >
                                                Aggiungi
                                            </Text>
                                        </PressableScale>
                                    </View>
                                )
                            })}

                            <Text
                                style={[
                                    styles.settingDesc,
                                    {
                                        color: colors.textSecondary,
                                        marginTop: 10,
                                    },
                                ]}
                            >
                                In alternativa: tieni premuto sulla Home →
                                Widget → Axios Righi.
                            </Text>
                        </>
                    ),
                )}

                {/* SINCRONIZZAZIONE CALENDARIO (un browser non puo' usarlo) */}
                {Platform.OS !== "web" &&
                    renderCard(
                        <>
                            <AppIcon
                                name="calendar"
                                size={16}
                                color={colors.textPrimary}
                            />{" "}
                            Sincronizzazione Calendario
                        </>,
                        <>
                            <Text
                                style={[
                                    styles.settingDesc,
                                    {
                                        color: colors.textSecondary,
                                        marginBottom: 12,
                                    },
                                ]}
                            >
                                Copia i compiti dei prossimi giorni nel
                                calendario del telefono.
                            </Text>
                            <ActionButton
                                theme={theme}
                                icon="calendar"
                                label="Aggiungi i compiti"
                                loadingLabel="Aggiungo…"
                                loading={syncingCalendar}
                                onPress={confirmSyncCalendar}
                            />
                        </>,
                    )}

                {/* STUDENTE (solo account con piu' figli) */}
                {studenti.length > 1 &&
                    renderCard(
                        <>
                            <AppIcon
                                name="user"
                                size={16}
                                color={colors.textPrimary}
                            />{" "}
                            Studente
                        </>,
                        <>
                            <Text
                                style={[
                                    styles.settingDesc,
                                    {
                                        color: colors.textSecondary,
                                        marginBottom: 12,
                                    },
                                ]}
                            >
                                Scegli di chi vedere il registro. Documenti,
                                libri, PagoScuola, archivio circolari e giornata
                                in Home sono disponibili solo per il primo.
                            </Text>
                            <View style={styles.chipWrap}>
                                {studenti.map((st, i) => {
                                    const id =
                                        i === 0 ? null : String(st.idAlunno)
                                    const active = studenteScelto === id
                                    return (
                                        <TouchableOpacity
                                            key={String(st.idAlunno)}
                                            onPress={async () => {
                                                try {
                                                    await ApiService.selezionaStudente(
                                                        id,
                                                    )
                                                } catch {
                                                    toast.error(
                                                        "Studente non cambiato. Controlla internet e riprova.",
                                                    )
                                                    return
                                                }
                                                setStudenteScelto(id)
                                                toast.info(st.nome)
                                            }}
                                            style={[
                                                styles.chip,
                                                {
                                                    backgroundColor: active
                                                        ? colors.accent
                                                        : colors.cardAlt,
                                                    borderColor: active
                                                        ? colors.accent
                                                        : colors.border,
                                                },
                                            ]}
                                        >
                                            <Text
                                                style={{
                                                    color: active
                                                        ? "#FFFFFF"
                                                        : colors.textPrimary,
                                                }}
                                            >
                                                {st.nome}
                                            </Text>
                                        </TouchableOpacity>
                                    )
                                })}
                            </View>
                        </>,
                    )}

                {/* ANNO SCOLASTICO (solo development) */}
                {SchoolYear.enabled &&
                    renderCard(
                        <>
                            <AppIcon
                                name="history"
                                size={16}
                                color={colors.textPrimary}
                            />{" "}
                            Anno scolastico
                        </>,
                        <>
                            <Text
                                style={[
                                    styles.settingDesc,
                                    {
                                        color: colors.textSecondary,
                                        marginBottom: 12,
                                    },
                                ]}
                            >
                                Guarda i dati degli anni passati (dal portale
                                web di Axios): voti, compiti, verifiche,
                                argomenti, assenze, pagella, documenti e
                                circolari d'archivio. Note, orario, permessi e
                                la Home restano solo per l'anno corrente.
                            </Text>
                            {schoolYears === null ? (
                                <Text
                                    style={[
                                        styles.settingDesc,
                                        { color: colors.textSecondary },
                                    ]}
                                >
                                    Caricamento anni...
                                </Text>
                            ) : schoolYears.length === 0 ? (
                                <Text
                                    style={[
                                        styles.settingDesc,
                                        { color: colors.textSecondary },
                                    ]}
                                >
                                    Nessun anno trovato nel curriculum.
                                </Text>
                            ) : (
                                <View style={styles.chipWrap}>
                                    {schoolYears.map((year, i) => {
                                        const isCurrent = i === 0
                                        const active = isCurrent
                                            ? selectedYear === null
                                            : selectedYear === year
                                        return (
                                            <TouchableOpacity
                                                key={year}
                                                onPress={() => {
                                                    SchoolYear.select(
                                                        isCurrent ? null : year,
                                                    )
                                                    toast.info(
                                                        isCurrent
                                                            ? "Anno corrente"
                                                            : "Anno " + year,
                                                    )
                                                }}
                                                style={[
                                                    styles.chip,
                                                    {
                                                        backgroundColor: active
                                                            ? colors.accent
                                                            : colors.cardAlt,
                                                        borderColor: active
                                                            ? colors.accent
                                                            : colors.border,
                                                    },
                                                ]}
                                            >
                                                <Text
                                                    style={[
                                                        styles.chipText,
                                                        {
                                                            color: active
                                                                ? "#FFFFFF"
                                                                : colors.textPrimary,
                                                        },
                                                    ]}
                                                >
                                                    {year}
                                                    {isCurrent
                                                        ? " (corrente)"
                                                        : ""}
                                                </Text>
                                            </TouchableOpacity>
                                        )
                                    })}
                                </View>
                            )}
                        </>,
                    )}

                {/* AGGIORNAMENTI */}
                {Platform.OS === "android" &&
                    onCheckForUpdates &&
                    renderCard(
                        <>
                            <AppIcon
                                name="download"
                                size={16}
                                color={colors.textPrimary}
                            />{" "}
                            Aggiornamenti
                        </>,
                        <>
                            <Text
                                style={[
                                    styles.settingDesc,
                                    { color: colors.textSecondary },
                                ]}
                            >
                                Versione installata {CURRENT_BUILD_VERSION}
                                {CURRENT_BUILD_CODE
                                    ? " (" + CURRENT_BUILD_CODE + ")"
                                    : ""}
                            </Text>
                            <ActionButton
                                theme={theme}
                                icon="refresh"
                                label="Controlla aggiornamenti"
                                loadingLabel="Controllo in corso..."
                                loading={checkingUpdates}
                                onPress={checkForUpdates}
                            />
                        </>,
                    )}

                {/* SEGNALAZIONE ERRORI */}
                {renderCard(
                    <>
                        <AppIcon
                            name="bug"
                            size={16}
                            color={colors.textPrimary}
                        />{" "}
                        Problemi e messaggi
                    </>,
                    <>
                        <Text
                            style={[
                                styles.settingDesc,
                                { color: colors.textSecondary },
                            ]}
                        >
                            Quando qualcosa va storto l'app prepara una
                            segnalazione e chiede se inviarla allo sviluppatore.
                            Quelle non inviate si eliminano dopo 7 giorni.
                        </Text>
                        {renderSwitchRow(
                            "Invia le segnalazioni in automatico",
                            "Senza chiedere ogni volta",
                            logAutoSend,
                            async (val) => {
                                setLogAutoSend(val)
                                await ErrorReporter.setAutoSend(val)
                                setLogReports(await ErrorReporter.list())
                            },
                        )}
                        <TouchableOpacity
                            onPress={() => setShowLogInfo((v) => !v)}
                            style={{ paddingVertical: 8 }}
                        >
                            <Text
                                style={{
                                    color: colors.accent,
                                    fontWeight: "700",
                                    fontSize: 13,
                                }}
                            >
                                <AppIcon
                                    name={
                                        showLogInfo
                                            ? "caret-down"
                                            : "caret-right"
                                    }
                                    size={12}
                                    color={colors.accent}
                                />{" "}
                                Cosa contiene una segnalazione
                            </Text>
                        </TouchableOpacity>
                        {showLogInfo && <LogContentsNotice theme={theme} />}
                        {renderSwitchRow(
                            "Chiedi quando qualcosa non torna",
                            "Al massimo una volta a settimana, solo se l'app nota un comportamento strano",
                            askFeedback,
                            (val) => {
                                setAskFeedback(val)
                                Feedback.setEnabled(val)
                            },
                        )}
                        <Text
                            style={[
                                styles.settingDesc,
                                { color: colors.textSecondary, marginTop: 8 },
                            ]}
                        >
                            {logReports.length === 0
                                ? "Nessuna segnalazione da inviare."
                                : logReports.length === 1
                                  ? "1 segnalazione salvata"
                                  : logReports.length + " segnalazioni salvate"}
                            {logReports.some((r) => r.status === "queued")
                                ? " · in attesa di invio"
                                : ""}
                        </Text>
                        {logReports.length > 0 && (
                            <>
                                <ActionButton
                                    theme={theme}
                                    icon="paper-plane"
                                    label="Invia ora"
                                    loadingLabel="Invio in corso..."
                                    loading={sendingLogs}
                                    onPress={sendLogsNow}
                                />
                                <ActionButton
                                    theme={theme}
                                    icon="trash"
                                    variant="secondary"
                                    label="Elimina le segnalazioni"
                                    onPress={async () => {
                                        await ErrorReporter.deleteAll()
                                        await refreshLogs()
                                        toast.success("Segnalazioni eliminate")
                                    }}
                                    style={{ marginTop: 8 }}
                                />
                            </>
                        )}
                    </>,
                )}

                {/* NOTIFICHE */}
                {pushAllowed !== null &&
                    renderCard(
                        <>
                            <AppIcon
                                name="bell"
                                size={16}
                                color={colors.textPrimary}
                            />{" "}
                            Notifiche
                        </>,
                        <>
                            <Text
                                style={[
                                    styles.settingDesc,
                                    { color: colors.textSecondary },
                                ]}
                            >
                                {pushAllowed
                                    ? "Attive: l'app ti avvisa di voti, compiti e circolari."
                                    : "Disattivate: il telefono non ti avvisa. Tocca il pulsante, apri «Notifiche» e attivale."}
                            </Text>
                            {!pushAllowed && (
                                <ActionButton
                                    theme={theme}
                                    label="Attiva le notifiche"
                                    onPress={() =>
                                        Linking.openSettings().catch(() => {})
                                    }
                                    style={{ marginTop: 10 }}
                                />
                            )}
                        </>,
                    )}

                {/* ACCOUNT & LOGOUT */}
                {renderCard(
                    <>
                        <AppIcon
                            name="lock"
                            size={16}
                            color={colors.textPrimary}
                        />{" "}
                        Account
                    </>,
                    <>
                        {canConfirmDeviceOwner && (
                            <ActionButton
                                label="Mostra la password di Axios"
                                icon="eye"
                                variant="secondary"
                                theme={theme}
                                onPress={showPassword}
                                style={{ marginBottom: 10 }}
                            />
                        )}
                        <TouchableOpacity
                            style={styles.logoutButton}
                            onPress={confirmLogout}
                            disabled={leaving}
                            accessibilityRole="button"
                        >
                            <Text style={styles.logoutButtonText}>
                                {leaving ? "Esco…" : "Esci dall'account"}
                            </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[
                                styles.resetButton,
                                {
                                    borderColor: colors.border,
                                    backgroundColor: colors.cardAlt,
                                },
                            ]}
                            onPress={handleReset}
                        >
                            <Text
                                style={[
                                    styles.resetButtonText,
                                    { color: colors.textPrimary },
                                ]}
                            >
                                Ripristina impostazioni predefinite
                            </Text>
                        </TouchableOpacity>
                    </>,
                )}
            </ScrollView>
        </>
    )
}

const styles = StyleSheet.create({
    widgetRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingVertical: 10,
    },
    widgetRowIcon: {
        width: 40,
        height: 40,
        borderRadius: 12,
        borderWidth: 1,
        alignItems: "center",
        justifyContent: "center",
    },
    widgetRowTitle: { fontSize: 15, fontWeight: "700" },
    widgetRowSubtitle: { fontSize: 12, marginTop: 2 },
    widgetAddButton: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        borderRadius: 999,
        paddingVertical: 8,
        paddingHorizontal: 12,
        minWidth: 96,
        justifyContent: "center",
    },
    widgetAddButtonText: { color: "#FFFFFF", fontWeight: "700", fontSize: 13 },
    container: { flex: 1 },
    header: { padding: 20, paddingBottom: 8 },
    title: { fontSize: 22, fontWeight: "bold" },
    subtitle: { fontSize: 12, marginTop: 6, lineHeight: 17 },
    card: {
        marginHorizontal: 16,
        marginBottom: 16,
        borderRadius: 16,
        padding: 20,
        borderWidth: 1,
    },
    cardTitle: { fontSize: 16, fontWeight: "bold", marginBottom: 12 },
    label: {
        fontSize: 12,
        fontWeight: "700",
        marginBottom: 8,
        letterSpacing: 0.5,
    },
    dropdownRow: { flexDirection: "row", gap: 12, marginBottom: 16 },
    themeOption: {
        flex: 1,
        paddingVertical: 12,
        borderRadius: 10,
        borderWidth: 1,
        alignItems: "center",
    },
    themeOptionText: { fontSize: 13, fontWeight: "bold" },
    themeOptionTextActive: { color: "#FFFFFF" },
    settingRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingVertical: 12,
        borderTopWidth: 1,
        borderTopColor: "rgba(128,128,128,0.15)",
    },
    settingLabel: { fontSize: 14, fontWeight: "600" },
    settingDesc: { fontSize: 11, marginTop: 2 },
    segmentedMini: {
        flexDirection: "row",
        backgroundColor: "rgba(128,128,128,0.1)",
        borderRadius: 8,
        padding: 2,
    },
    miniBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 },
    miniBtnText: { fontSize: 11, fontWeight: "bold", color: "#888" },
    reorderRow: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        padding: 12,
        borderRadius: 10,
        borderWidth: 1,
        marginBottom: 8,
    },
    reorderText: { fontSize: 14, fontWeight: "bold" },
    reorderActions: { flexDirection: "row", gap: 6 },
    reorderBtn: {
        width: 32,
        height: 32,
        borderRadius: 6,
        borderWidth: 1,
        justifyContent: "center",
        alignItems: "center",
    },
    dividerContainer: {
        flexDirection: "row",
        alignItems: "center",
        marginVertical: 12,
    },
    dividerLine: { flex: 1, height: 2 },
    dividerText: {
        marginHorizontal: 8,
        fontSize: 9,
        fontWeight: "bold",
        letterSpacing: 1,
    },
    identityInput: {
        borderRadius: 10,
        borderWidth: 1,
        paddingHorizontal: 12,
        paddingVertical: 10,
        fontSize: 15,
        marginBottom: 4,
    },
    iconGrid: {
        flexDirection: "row",
        flexWrap: "wrap",
        marginBottom: 8,
    },
    iconTile: {
        width: 48,
        height: 48,
        borderRadius: 14,
        borderWidth: 2,
        alignItems: "center",
        justifyContent: "center",
        marginRight: 8,
        marginBottom: 8,
    },
    iconTileImage: {
        width: 40,
        height: 40,
        borderRadius: 10,
    },
    swatchRow: {
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 10,
        marginBottom: 8,
    },
    swatch: {
        width: 34,
        height: 34,
        borderRadius: 17,
        borderWidth: 2,
        alignItems: "center",
        justifyContent: "center",
    },
    swatchActive: { borderWidth: 3 },
    chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    chip: {
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 20,
        borderWidth: 1,
    },
    chipText: { fontSize: 12, fontWeight: "600" },
    syncButton: { borderRadius: 8, paddingVertical: 12, alignItems: "center" },
    syncButtonText: { color: "#FFFFFF", fontWeight: "bold" },
    logoutButton: {
        backgroundColor: "#7F1D1D",
        borderRadius: 8,
        paddingVertical: 12,
        alignItems: "center",
    },
    logoutButtonText: { color: "#FEE2E2", fontWeight: "bold" },
    resetButton: {
        borderRadius: 8,
        paddingVertical: 12,
        alignItems: "center",
        borderWidth: 1,
        marginTop: 10,
    },
    resetButtonText: { fontWeight: "600", fontSize: 13 },
})
