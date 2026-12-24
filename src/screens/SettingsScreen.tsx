import { riempi, testi } from "../testi"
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
    BackHandler,
} from "react-native"
import * as Calendar from "expo-calendar/legacy"
import {
    StorageService,
    CalendarSyncConfig,
    UserSettings,
    compitoKey,
} from "../services/storage"
import { PushService } from "../push/pushService"
import { PushSettings } from "../components/PushSettings"
import { SubjectColors } from "../components/SubjectColors"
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

type Page =
    | "aspetto"
    | "materie"
    | "home"
    | "sezioni"
    | "icona"
    | "widget"
    | "notifiche"
    | "calendario"
    | "problemi"
    | "aggiornamenti"
    | "account"

interface MenuItem {
    page: Page
    icon: string
    label: string
    desc: string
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
    const [page, setPage] = useState<Page | null>(null)
    // Indietro di Android: dalla sottopagina all'elenco.
    useEffect(() => {
        if (!page || Platform.OS === "web") return
        const sub = BackHandler.addEventListener("hardwareBackPress", () => {
            setPage(null)
            return true
        })
        return () => sub.remove()
    }, [page])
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
                        ? testi.settings.qr
                        : pinnedWidget.title ||
                          pinnedWidget.sectionKey ||
                          "contenuto"
                toast.success(
                    riempi(testi.settings.widgetAggiuntoAllaSchermataHome, {
                        label,
                    }),
                )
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
                toast.info(testi.settings.confermaLaPosizioneDelWidget)
            } else {
                showDialog(
                    testi.settings.consentiLAggiuntaAllaSchermata,
                    testi.settings.ilTelefonoNonHaAggiunto,
                    [
                        { text: testi.comuni.nonOra, style: "cancel" },
                        {
                            text: testi.settings.apriImpostazioni,
                            onPress: () => {
                                void Linking.openSettings().catch((error) => {
                                    console.warn(
                                        "Could not open app settings:",
                                        error,
                                    )
                                    showDialog(
                                        testi.settings
                                            .impostazioniNonDisponibili,
                                        testi.settings
                                            .apriLeImpostazioniAndroidCerca,
                                    )
                                })
                            },
                        },
                    ],
                )
            }
        } catch (error: any) {
            console.warn("widget:", error)
            toast.error(testi.settings.widgetNonAggiuntoRiprova)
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
            label: testi.comuni.originale,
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
            testi.settings.uscireDallAccount,
            testi.settings.perRientrareServonoCodiceUtente,
            [
                { text: testi.comuni.annulla, style: "cancel" },
                ...(canConfirmDeviceOwner
                    ? [
                          {
                              text: testi.comuni.mostraPassword,
                              onPress: showPassword,
                          },
                      ]
                    : []),
                {
                    text: testi.settings.esci,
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
                testi.settings.mostraLaPassword,
                testi.settings.confermaCheSeiTuPer,
            )
            if (!confirmed) return
        } catch {
            showDialog(
                testi.settings.confermaNonDisponibile,
                testi.settings.nonEStatoPossibileAprire,
            )
            return
        }
        const { username, password } = await SecureAuthService.getCredentials()
        if (!password) {
            showDialog(
                testi.comuni.password,
                testi.settings.nessunaPasswordSalvataSuQuesto,
            )
            return
        }
        showDialog(
            testi.settings.leTueCredenzialiAxios,
            undefined,
            [{ text: testi.comuni.chiudi, style: "cancel" }],
            [
                { label: testi.comuni.codiceUtente, value: username },
                { label: testi.comuni.password, value: password },
            ],
        )
    }

    const [askFeedback, setAskFeedback] = useState(true)
    // Notifiche: null = non disponibili qui (web).
    const [pushAllowed, setPushAllowed] = useState<boolean | null>(null)
    useEffect(() => {
        if (!PushService.isAvailable()) return
        // Prima di Android 13 il permesso non esiste: sono sempre attive.
        if (Number(Platform.Version) < 33) {
            setPushAllowed(true)
            return
        }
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
                toast.success(testi.settings.segnalazioniInviateGrazie)
            else toast.info(testi.settings.nonInviateRiprovoDaSolo)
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
                friendlyError(error, testi.settings.nonRiescoAControllareGli),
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
            toast.error(testi.settings.nonRiescoAUsareQuesta)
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
                toast.success(testi.settings.nomeSalvato)
                return
            }
            const ok = await AppShortcutService.pin(
                appIconDraft,
                cleanName,
                customIconUri,
            )
            if (!ok) throw new Error(testi.settings.ilTelefonoNonHaAggiunto2)
            toast.success(testi.settings.salvatoConfermaLaScorciatoiaSulla)
        } catch (error: any) {
            console.warn("scorciatoia:", error)
            toast.error(
                friendlyError(error, testi.settings.iconaNonAggiuntaAllaHome),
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
            testi.settings.ripristinaImpostazioni,
            testi.settings.tutteLePersonalizzazioniHomeSezioni,
            [
                { text: testi.comuni.annulla, style: "cancel" },
                {
                    text: testi.settings.ripristina,
                    style: "destructive",
                    onPress: async () => {
                        const clean = await StorageService.resetUserSettings()
                        setUserSettings(clean)
                        onUpdateSettings()
                        toast.success(testi.settings.impostazioniRipristinate)
                    },
                },
            ],
        )
    }

    const confirmSyncCalendar = () =>
        showDialog(
            testi.settings.aggiungereICompitiAlCalendario,
            testi.settings.aggiungoAlCalendarioDelTelefono,
            [
                { text: testi.comuni.annulla, style: "cancel" },
                { text: testi.comuni.aggiungi, onPress: handleSyncCalendar },
            ],
        )

    const handleSyncCalendar = async () => {
        if (syncingCalendar) return
        setSyncingCalendar(true)
        try {
            const { status } = await Calendar.requestCalendarPermissionsAsync()
            if (status !== "granted") {
                toast.error(testi.settings.serveIlPermessoPerIl)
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
                toast.error(
                    testi.settings.nessunCalendarioModificabileSulDispositivo,
                )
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
                    title: riempi(testi.settings.compito, {
                        materia: c.materia,
                        compito: c.compito,
                    }),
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
                    ? testi.settings.nessunCompitoNuovoDaAggiungere
                    : count === 1
                      ? testi.settings.n1CompitoAggiuntoAlCalendario
                      : riempi(testi.settings.compitiAggiuntiAlCalendario, {
                            count,
                        }),
            )
        } catch (e: any) {
            console.warn("calendario:", e)
            toast.error(friendlyError(e, testi.settings.nonRiescoAScrivereNel))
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
            {/* La scheda principale ha gia' il titolo della pagina. */}
            {title &&
                (page === "sezioni" ||
                    page === "icona" ||
                    page === "account") && (
                    <Text
                        style={[
                            styles.cardTitle,
                            { color: colors.textPrimary },
                        ]}
                    >
                        {title}
                    </Text>
                )}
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

    const renderChoice = <T extends string | number>(
        label: string,
        desc: string,
        options: readonly (readonly [T, string])[],
        value: T | undefined,
        onChange: (val: T) => void,
    ) => (
        <View style={styles.settingRow}>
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
            <View style={styles.segmentedMini}>
                {options.map(([key, text]) => {
                    const active = value === key
                    return (
                        <TouchableOpacity
                            key={key}
                            accessibilityRole="button"
                            accessibilityState={{ selected: active }}
                            style={[
                                styles.miniBtn,
                                active && { backgroundColor: colors.accent },
                            ]}
                            onPress={() => onChange(key)}
                        >
                            <Text
                                style={[
                                    styles.miniBtnText,
                                    active && { color: "#FFF" },
                                ]}
                            >
                                {text}
                            </Text>
                        </TouchableOpacity>
                    )
                })}
            </View>
        </View>
    )

    // Pagina principale: voci raggruppate, ognuna apre la sua pagina.
    const groups: { title: string; items: (MenuItem | false)[] }[] = [
        {
            title: testi.settings.personalizza,
            items: [
                {
                    page: "aspetto",
                    icon: "paint-brush",
                    label: testi.settings.aspetto,
                    desc: testi.settings.temaEColoreDellApp,
                },
                {
                    page: "materie",
                    icon: "book",
                    label: testi.settings.materieEOrario,
                    desc: testi.settings.coloriDelleMaterieOrarioA,
                },
                {
                    page: "home",
                    icon: "home",
                    label: testi.settings.schermataHome,
                    desc: testi.settings.cosaMostrareEInChe,
                },
                {
                    page: "sezioni",
                    icon: "compass",
                    label: testi.settings.sezioniEBarraInBasso,
                    desc: testi.settings.ordineSchermataInizialePulsanteQr,
                },
                {
                    page: "icona",
                    icon: "mobile",
                    label: testi.settings.iconaENome,
                    desc: testi.settings.comeAppareLAppSul,
                },
                WidgetSyncService.isAvailable() && {
                    page: "widget",
                    icon: "puzzle-piece",
                    label: testi.settings.widget,
                    desc: testi.settings.daAggiungereAllaHomeDel,
                },
            ],
        },
        {
            title: testi.comuni.avvisi,
            items: [
                pushAllowed !== null && {
                    page: "notifiche",
                    icon: "bell",
                    label: testi.settings.notifiche,
                    desc: pushAllowed
                        ? testi.settings.scegliDiCosaEssereAvvisato
                        : testi.settings.disattivateToccaPerAttivarle,
                },
                Platform.OS !== "web" && {
                    page: "calendario",
                    icon: "calendar",
                    label: testi.settings.calendarioDelTelefono,
                    desc: testi.settings.copiaICompitiNelCalendario,
                },
            ],
        },
        {
            title: testi.settings.aiuto,
            items: [
                {
                    page: "problemi",
                    icon: "bug",
                    label: testi.settings.problemiEIdee,
                    desc:
                        logReports.length > 0
                            ? riempi(testi.settings.segnalazioniDaInviare, {
                                  length: logReports.length,
                              })
                            : testi.settings.scriviAlloSviluppatore,
                },
                Platform.OS === "android" &&
                    !!onCheckForUpdates && {
                        page: "aggiornamenti",
                        icon: "download",
                        label: testi.settings.aggiornamenti,
                        desc: riempi(testi.settings.versione, {
                            CURRENT_BUILD_VERSION,
                        }),
                    },
            ],
        },
        {
            title: testi.settings.account,
            items: [
                {
                    page: "account",
                    icon: "lock",
                    label: testi.settings.account,
                    desc: canConfirmDeviceOwner
                        ? "Password, uscita, ripristino"
                        : "Uscita, ripristino",
                },
            ],
        },
    ]
    const current = groups
        .flatMap((g) => g.items)
        .find((i): i is MenuItem => !!i && i.page === page)

    const renderMenu = () =>
        groups.map((group) => {
            const items = group.items.filter((i): i is MenuItem => !!i)
            if (items.length === 0) return null
            return (
                <View key={group.title}>
                    <Text
                        style={[
                            styles.groupTitle,
                            { color: colors.textSecondary },
                        ]}
                    >
                        {group.title}
                    </Text>
                    <View
                        style={[
                            styles.group,
                            {
                                backgroundColor: colors.card,
                                borderColor: colors.border,
                            },
                        ]}
                    >
                        {items.map((item, i) => (
                            <TouchableOpacity
                                key={item.page}
                                onPress={() => setPage(item.page)}
                                accessibilityRole="button"
                                accessibilityLabel={item.label}
                                style={[
                                    styles.menuRow,
                                    i > 0 && {
                                        borderTopWidth: 1,
                                        borderTopColor: colors.border,
                                    },
                                ]}
                            >
                                <View style={styles.menuIcon}>
                                    <AppIcon
                                        name={item.icon}
                                        size={18}
                                        color={colors.accent}
                                    />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text
                                        style={[
                                            styles.menuLabel,
                                            { color: colors.textPrimary },
                                        ]}
                                    >
                                        {item.label}
                                    </Text>
                                    <Text
                                        style={[
                                            styles.menuDesc,
                                            { color: colors.textSecondary },
                                        ]}
                                    >
                                        {item.desc}
                                    </Text>
                                </View>
                                <AppIcon
                                    name="caret-right"
                                    size={14}
                                    color={colors.textSecondary}
                                />
                            </TouchableOpacity>
                        ))}
                    </View>
                </View>
            )
        })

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
                // Ogni pagina si apre dall'inizio.
                key={page ?? "menu"}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.content}
                style={[
                    styles.container,
                    { backgroundColor: colors.background },
                ]}
            >
                <View style={styles.header}>
                    {current && (
                        <TouchableOpacity
                            onPress={() => setPage(null)}
                            accessibilityRole="button"
                            accessibilityLabel={
                                testi.settings.tornaAlleImpostazioni
                            }
                            style={styles.back}
                        >
                            <AppIcon
                                name="arrow-left"
                                size={18}
                                color={colors.textPrimary}
                            />
                        </TouchableOpacity>
                    )}
                    <Text style={[styles.title, { color: colors.textPrimary }]}>
                        {current?.label ?? testi.comuni.impostazioni}
                    </Text>
                </View>

                {!current && renderMenu()}

                {/* ASPETTO & PREFERENZE */}
                {page === "aspetto" &&
                    renderCard(
                        <>
                            <AppIcon
                                name="paint-brush"
                                size={16}
                                color={colors.textPrimary}
                            />{" "}
                            {testi.settings.aspetto}
                        </>,
                        <>
                            <Text
                                style={[
                                    styles.label,
                                    { color: colors.textSecondary },
                                ]}
                            >
                                {testi.settings.tema}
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
                                            isDark &&
                                                styles.themeOptionTextActive,
                                        ]}
                                    >
                                        <AppIcon
                                            name="moon-o"
                                            size={13}
                                            color={colors.textSecondary}
                                        />{" "}
                                        {testi.settings.scuro}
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
                                            !isDark &&
                                                styles.themeOptionTextActive,
                                        ]}
                                    >
                                        <AppIcon
                                            name="sun-o"
                                            size={13}
                                            color={colors.textSecondary}
                                        />{" "}
                                        {testi.settings.chiaro}
                                    </Text>
                                </TouchableOpacity>
                            </View>

                            <Text
                                style={[
                                    styles.label,
                                    { color: colors.textSecondary },
                                ]}
                            >
                                {testi.settings.coloreDellApp}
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
                                                        color={
                                                            colors.textSecondary
                                                        }
                                                    />
                                                </Text>
                                            )}
                                        </TouchableOpacity>
                                    )
                                })}
                            </View>
                        </>,
                    )}

                {/* ICONA E NOME (scorciatoia sulla Home) */}
                {page === "icona" &&
                    renderCard(
                        null,
                        <>
                            <Text
                                style={[
                                    styles.settingDesc,
                                    { color: colors.textSecondary },
                                ]}
                            >
                                {Platform.OS === "android"
                                    ? testi.settings.scegliUnIconaOCaricane
                                    : testi.settings
                                          .ilNomePersonalizzatoCompareNella}
                            </Text>

                            {Platform.OS === "android" && (
                                <>
                                    <Text
                                        style={[
                                            styles.label,
                                            { color: colors.textSecondary },
                                        ]}
                                    >
                                        {testi.settings.icona}
                                    </Text>
                                    <View style={styles.iconGrid}>
                                        {iconChoices.map((icon) => {
                                            const active =
                                                appIconDraft === icon.key
                                            return (
                                                <TouchableOpacity
                                                    key={icon.key ?? "default"}
                                                    activeOpacity={0.8}
                                                    onPress={() =>
                                                        setAppIconDraft(
                                                            icon.key,
                                                        )
                                                    }
                                                    accessibilityRole="button"
                                                    accessibilityLabel={
                                                        icon.label
                                                    }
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
                                                        style={
                                                            styles.iconTileImage
                                                        }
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
                                            accessibilityLabel={
                                                testi.comuni.caricaUnImmagine
                                            }
                                            style={[
                                                styles.iconTile,
                                                {
                                                    backgroundColor:
                                                        colors.cardAlt,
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
                                                    source={{
                                                        uri: customIconUri,
                                                    }}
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
                                                {
                                                    testi.settings
                                                        .cambiaImmagineCaricata
                                                }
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
                                {testi.comuni.nome}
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
                                        ? testi.settings.salvaEAggiungiAllaHome
                                        : testi.comuni.salva
                                }
                                loadingLabel={testi.settings.salvo}
                                loading={savingIdentity}
                                onPress={saveAppIdentity}
                            />
                        </>,
                    )}

                {/* COLORI DELLE MATERIE */}
                {page === "materie" &&
                    renderCard(
                        <>
                            <AppIcon
                                name="book"
                                size={16}
                                color={colors.textPrimary}
                            />{" "}
                            {testi.settings.coloriDelleMaterie}
                        </>,
                        <>
                            {renderChoice(
                                testi.comuni.orario,
                                testi.settings.lineaColorataALatoO,
                                [
                                    ["linee", testi.settings.linee],
                                    ["pieno", testi.settings.pieno],
                                ],
                                userSettings?.orarioStyle,
                                (orarioStyle) =>
                                    updateSettings({ orarioStyle }),
                            )}
                            <SubjectColors
                                theme={theme}
                                value={userSettings?.subjectColors ?? {}}
                                onChange={(subjectColors) =>
                                    updateSettings({ subjectColors })
                                }
                            />
                        </>,
                    )}

                {/* ICONA E NOME PER L'INSTALLAZIONE (solo PWA) */}
                {page === "icona" &&
                    Platform.OS === "web" &&
                    renderCard(
                        <>
                            <AppIcon
                                name="download"
                                size={16}
                                color={colors.textPrimary}
                            />{" "}
                            {testi.settings.iconaENomeDellApp}
                        </>,
                        <WebInstallIconPicker theme={theme} />,
                    )}

                {/* HOME PAGE */}
                {page === "home" &&
                    renderCard(
                        <>
                            <AppIcon
                                name="home"
                                size={16}
                                color={colors.textPrimary}
                            />{" "}
                            {testi.settings.homePage}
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
                                {testi.settings.frecceEOcchio}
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
                                                    backgroundColor:
                                                        colors.cardAlt,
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
                                                    {!enabled && (
                                                        <Text
                                                            style={{
                                                                fontSize: 11,
                                                                color: colors.textSecondary,
                                                            }}
                                                        >
                                                            {
                                                                testi.settings
                                                                    .nascostoDallaHome
                                                            }
                                                        </Text>
                                                    )}
                                                </View>
                                            </View>
                                            {enabled
                                                ? renderMoveActions(
                                                      position,
                                                      homeSections.length,
                                                      (dir) =>
                                                          moveWidget(
                                                              position,
                                                              dir,
                                                          ),
                                                  )
                                                : renderMoveActions(
                                                      0,
                                                      0,
                                                      () => undefined,
                                                      true,
                                                  )}
                                            <TouchableOpacity
                                                onPress={() =>
                                                    toggleWidget(key)
                                                }
                                                style={[
                                                    styles.reorderBtn,
                                                    {
                                                        backgroundColor:
                                                            colors.card,
                                                        borderColor:
                                                            colors.border,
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

                            {renderChoice(
                                testi.settings.elementiPerBlocco,
                                testi.settings.quantiElementiMostrareInOgni,
                                HOME_WIDGET_COUNTS.map((n) => [n, String(n)]),
                                userSettings?.homeWidgetCount,
                                (homeWidgetCount) =>
                                    updateSettings({ homeWidgetCount }),
                            )}

                            {renderSwitchRow(
                                testi.settings.mostraSalutoConNome,
                                testi.settings.intestazioneConNomeCognomeE,
                                userSettings?.homeShowHeader !== false,
                                (val) =>
                                    updateSettings({ homeShowHeader: val }),
                            )}

                            {renderSwitchRow(
                                testi.settings.orarioInHomeMostraDomani,
                                testi.settings.mostraLeLezioniDiDomani,
                                userSettings?.homeOrarioNextDay === true,
                                (val) =>
                                    updateSettings({ homeOrarioNextDay: val }),
                            )}
                            {renderSwitchRow(
                                testi.settings.assenzeSoloDaGiustificare,
                                testi.settings.inHomeSoloQuelleDa,
                                userSettings?.homeAssenzeOnlyPending === true,
                                (val) =>
                                    updateSettings({
                                        homeAssenzeOnlyPending: val,
                                    }),
                            )}
                        </>,
                    )}

                {/* SEZIONI & BARRA */}
                {page === "sezioni" &&
                    renderCard(
                        null,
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
                                {riempi(testi.settings.lePrimeNellaBarra, {
                                    barSlots,
                                })}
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
                                            ALWAYS_VISIBLE_SECTIONS.includes(
                                                secKey,
                                            )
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
                                                            flexDirection:
                                                                "row",
                                                            alignItems:
                                                                "center",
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
                                                        <View
                                                            style={{ flex: 1 }}
                                                        >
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
                                                                    ? testi
                                                                          .settings
                                                                          .sezioneNascosta
                                                                    : inBar
                                                                      ? riempi(
                                                                            testi
                                                                                .settings
                                                                                .barraInBassoPosto,
                                                                            {
                                                                                visibleCount,
                                                                            },
                                                                        )
                                                                      : testi
                                                                            .settings
                                                                            .menuAltro}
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
                                                                moveSection(
                                                                    idx,
                                                                    -1,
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
                                                                moveSection(
                                                                    idx,
                                                                    1,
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
                                                                        size={
                                                                            14
                                                                        }
                                                                        color={
                                                                            colors.textPrimary
                                                                        }
                                                                    />
                                                                ) : (
                                                                    <AppIcon
                                                                        name="ban"
                                                                        size={
                                                                            14
                                                                        }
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
                                                            {
                                                                testi.settings
                                                                    .barraInferioreDivisoreMenuAltro
                                                            }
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
                {page === "sezioni" &&
                    renderCard(
                        <>
                            <AppIcon
                                name="rocket"
                                size={16}
                                color={colors.textPrimary}
                            />{" "}
                            {testi.settings.navigazione}
                        </>,
                        <>
                            <Text
                                style={[
                                    styles.label,
                                    { color: colors.textSecondary },
                                ]}
                            >
                                {testi.settings.schermataIniziale}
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
                                {testi.settings.sezioneApertaAllAvvioDell}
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
                                            userSettings?.defaultLandingTab ===
                                            key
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
                                testi.settings.pulsanteQrNellaBarra,
                                testi.settings.mostraIlBadgeQrAl,
                                userSettings?.showQrFab !== false,
                                (val) => updateSettings({ showQrFab: val }),
                            )}
                            {renderSwitchRow(
                                testi.settings.mostraINomiSottoLe,
                                testi.settings.utileFincheNonRiconosciLe,
                                userSettings?.showTabLabels ?? true,
                                (val) => updateSettings({ showTabLabels: val }),
                            )}
                            {renderChoice(
                                testi.settings.compitiApriCome,
                                testi.settings.calendarioOppureElenco,
                                [
                                    ["calendario", testi.settings.calendario],
                                    ["lista", testi.settings.lista],
                                ],
                                userSettings?.defaultCompitiView,
                                (defaultCompitiView) =>
                                    updateSettings({ defaultCompitiView }),
                            )}
                            {renderSwitchRow(
                                testi.settings.circolariNonLetteInAlto,
                                testi.settings.spentoInOrdineDiData,
                                userSettings?.unreadFirst === true,
                                (unreadFirst) =>
                                    updateSettings({ unreadFirst }),
                            )}
                        </>,
                    )}

                {/* WIDGET ANDROID */}
                {page === "widget" &&
                    renderCard(
                        <>
                            <AppIcon
                                name="puzzle-piece"
                                size={16}
                                color={colors.textPrimary}
                            />{" "}
                            {testi.settings.widgetSullaSchermataHome}
                        </>,
                        !WidgetSyncService.isAvailable() ? (
                            <Text
                                style={[
                                    styles.settingDesc,
                                    { color: colors.textSecondary },
                                ]}
                            >
                                {testi.settings.iWidgetSonoDisponibiliSolo}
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
                                    {testi.settings.toccaAggiungiEConfermaLa}
                                </Text>

                                {[
                                    {
                                        key: "qr",
                                        icon: "qrcode",
                                        title: testi.settings.codiceQr,
                                        subtitle:
                                            testi.settings.ilTuoPassDIngresso,
                                        onAdd: () => addAndroidWidget("qr"),
                                    },
                                    ...ANDROID_WIDGET_PRESETS.map((preset) => ({
                                        key: preset.sectionKey,
                                        icon:
                                            ALL_SECTIONS.find(
                                                (item) =>
                                                    item.key ===
                                                    preset.sectionKey,
                                            )?.icon ?? "thumb-tack",
                                        title: preset.title,
                                        subtitle: "",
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
                                                        borderColor:
                                                            colors.border,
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
                                                {!!item.subtitle && (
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
                                                )}
                                            </View>
                                            <PressableScale
                                                onPress={() =>
                                                    void item.onAdd()
                                                }
                                                disabled={addingWidget !== null}
                                                accessibilityRole="button"
                                                accessibilityLabel={riempi(
                                                    testi.settings
                                                        .aggiungiWidget,
                                                    { title: item.title },
                                                )}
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
                                                    {testi.comuni.aggiungi}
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
                                    {
                                        testi.settings
                                            .inAlternativaTieniPremutoSulla
                                    }
                                </Text>
                            </>
                        ),
                    )}

                {/* SINCRONIZZAZIONE CALENDARIO (un browser non puo' usarlo) */}
                {page === "calendario" &&
                    Platform.OS !== "web" &&
                    renderCard(
                        <>
                            <AppIcon
                                name="calendar"
                                size={16}
                                color={colors.textPrimary}
                            />{" "}
                            {testi.settings.sincronizzazioneCalendario}
                        </>,
                        <>
                            <ActionButton
                                theme={theme}
                                icon="calendar"
                                label={testi.settings.aggiungiICompiti}
                                loadingLabel={testi.settings.aggiungo}
                                loading={syncingCalendar}
                                onPress={confirmSyncCalendar}
                            />
                        </>,
                    )}

                {/* STUDENTE (solo account con piu' figli) */}
                {page === "account" &&
                    studenti.length > 1 &&
                    renderCard(
                        <>
                            <AppIcon
                                name="user"
                                size={16}
                                color={colors.textPrimary}
                            />{" "}
                            {testi.comuni.studente}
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
                                {testi.settings.scegliDiChiVedereIl}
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
                                                        testi.settings
                                                            .studenteNonCambiatoControllaInternet,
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
                {page === "account" &&
                    SchoolYear.enabled &&
                    renderCard(
                        <>
                            <AppIcon
                                name="history"
                                size={16}
                                color={colors.textPrimary}
                            />{" "}
                            {testi.comuni.annoScolastico}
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
                                {testi.settings.guardaIDatiDegliAnni}
                            </Text>
                            {schoolYears === null ? (
                                <Text
                                    style={[
                                        styles.settingDesc,
                                        { color: colors.textSecondary },
                                    ]}
                                >
                                    {testi.comuni.carico}
                                </Text>
                            ) : schoolYears.length === 0 ? (
                                <Text
                                    style={[
                                        styles.settingDesc,
                                        { color: colors.textSecondary },
                                    ]}
                                >
                                    {
                                        testi.settings
                                            .nessunAnnoTrovatoNelCurriculum
                                    }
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
                                                            ? testi.settings
                                                                  .annoCorrente
                                                            : riempi(
                                                                  testi.settings
                                                                      .anno,
                                                                  { year },
                                                              ),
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
                                                        ? testi.settings
                                                              .corrente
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
                {page === "aggiornamenti" &&
                    Platform.OS === "android" &&
                    onCheckForUpdates &&
                    renderCard(
                        <>
                            <AppIcon
                                name="download"
                                size={16}
                                color={colors.textPrimary}
                            />{" "}
                            {testi.settings.aggiornamenti}
                        </>,
                        <>
                            <Text
                                style={[
                                    styles.settingDesc,
                                    { color: colors.textSecondary },
                                ]}
                            >
                                {riempi(testi.settings.versioneInstallata, {
                                    CURRENT_BUILD_VERSION,
                                    valore: CURRENT_BUILD_CODE
                                        ? " (" + CURRENT_BUILD_CODE + ")"
                                        : "",
                                })}
                            </Text>
                            <ActionButton
                                theme={theme}
                                icon="refresh"
                                label={testi.settings.controllaAggiornamenti}
                                loadingLabel={testi.settings.controllo}
                                loading={checkingUpdates}
                                onPress={checkForUpdates}
                            />
                        </>,
                    )}

                {/* SEGNALAZIONE ERRORI */}
                {page === "problemi" &&
                    renderCard(
                        <>
                            <AppIcon
                                name="bug"
                                size={16}
                                color={colors.textPrimary}
                            />{" "}
                            {testi.settings.problemiEMessaggi}
                        </>,
                        <>
                            <FeedbackBox theme={theme} />
                            <Text
                                style={[
                                    styles.settingDesc,
                                    {
                                        color: colors.textSecondary,
                                        marginTop: 20,
                                    },
                                ]}
                            >
                                {testi.settings.quandoQualcosaVaStortoL}
                            </Text>
                            {renderSwitchRow(
                                testi.settings.inviaLeSegnalazioniInAutomatico,
                                testi.settings.senzaChiedereOgniVolta,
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
                                    {testi.settings.cosaContieneUnaSegnalazione}
                                </Text>
                            </TouchableOpacity>
                            {showLogInfo && <LogContentsNotice theme={theme} />}
                            {renderSwitchRow(
                                testi.settings.chiediQuandoQualcosaNonTorna,
                                testi.settings.alMassimoUnaVoltaA,
                                askFeedback,
                                (val) => {
                                    setAskFeedback(val)
                                    Feedback.setEnabled(val)
                                },
                            )}
                            <Text
                                style={[
                                    styles.settingDesc,
                                    {
                                        color: colors.textSecondary,
                                        marginTop: 8,
                                    },
                                ]}
                            >
                                {logReports.length === 0
                                    ? testi.settings
                                          .nessunaSegnalazioneDaInviare
                                    : logReports.length === 1
                                      ? testi.settings.n1SegnalazioneSalvata
                                      : riempi(
                                            testi.settings.segnalazioniSalvate,
                                            { length: logReports.length },
                                        )}
                                {logReports.some((r) => r.status === "queued")
                                    ? testi.settings.inAttesaDiInvio
                                    : ""}
                            </Text>
                            {logReports.length > 0 && (
                                <>
                                    <ActionButton
                                        theme={theme}
                                        icon="paper-plane"
                                        label={testi.settings.inviaOra}
                                        loadingLabel={testi.comuni.invioInCorso}
                                        loading={sendingLogs}
                                        onPress={sendLogsNow}
                                    />
                                    <ActionButton
                                        theme={theme}
                                        icon="trash"
                                        variant="secondary"
                                        label={
                                            testi.settings.eliminaLeSegnalazioni
                                        }
                                        onPress={async () => {
                                            await ErrorReporter.deleteAll()
                                            await refreshLogs()
                                            toast.success(
                                                testi.settings
                                                    .segnalazioniEliminate,
                                            )
                                        }}
                                        style={{ marginTop: 8 }}
                                    />
                                </>
                            )}
                        </>,
                    )}

                {/* NOTIFICHE */}
                {page === "notifiche" &&
                    pushAllowed !== null &&
                    renderCard(
                        <>
                            <AppIcon
                                name="bell"
                                size={16}
                                color={colors.textPrimary}
                            />{" "}
                            {testi.settings.notifiche}
                        </>,
                        <>
                            <Text
                                style={[
                                    styles.settingDesc,
                                    { color: colors.textSecondary },
                                ]}
                            >
                                {pushAllowed
                                    ? testi.settings.scegliDiCosaVuoiEssere
                                    : testi.settings.disattivateIlTelefonoNonTi}
                            </Text>
                            {!pushAllowed && (
                                <ActionButton
                                    theme={theme}
                                    label={testi.settings.attivaLeNotifiche}
                                    onPress={() =>
                                        Linking.openSettings().catch(() => {})
                                    }
                                    style={{ marginTop: 10 }}
                                />
                            )}
                            {pushAllowed && (
                                <PushSettings
                                    theme={theme}
                                    renderRow={renderSwitchRow}
                                />
                            )}
                        </>,
                    )}

                {/* ACCOUNT & LOGOUT */}
                {page === "account" &&
                    renderCard(
                        null,
                        <>
                            {canConfirmDeviceOwner && (
                                <ActionButton
                                    label={
                                        testi.settings.mostraLaPasswordDiAxios
                                    }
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
                                    {leaving
                                        ? testi.settings.esco
                                        : testi.settings.esciDallAccount}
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
                                    {
                                        testi.settings
                                            .ripristinaImpostazioniPredefinite
                                    }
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
    content: { paddingBottom: 24 },
    header: {
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 20,
        paddingVertical: 14,
        minHeight: 64,
    },
    back: {
        width: 44,
        height: 44,
        marginLeft: -14,
        alignItems: "center",
        justifyContent: "center",
    },
    groupTitle: {
        fontSize: 13,
        fontWeight: "700",
        marginHorizontal: 20,
        marginBottom: 6,
    },
    group: {
        marginHorizontal: 16,
        marginBottom: 18,
        borderRadius: 16,
        borderWidth: 1,
    },
    menuRow: {
        flexDirection: "row",
        alignItems: "center",
        minHeight: 58,
        paddingVertical: 8,
        paddingHorizontal: 14,
    },
    menuIcon: { width: 26, marginRight: 12, alignItems: "center" },
    menuLabel: { fontSize: 15, fontWeight: "600" },
    menuDesc: { fontSize: 12, marginTop: 2 },
    title: { fontSize: 22, fontWeight: "bold" },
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
