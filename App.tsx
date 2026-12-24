import { testi } from "./src/testi"
import { setSubjectColors } from "./src/utils/colorHasher"
import { PushService } from "./src/push/pushService"
import { tabForNotification } from "./src/push/route"
import React, { useCallback, useEffect, useRef, useState } from "react"
import {
    View,
    Text,
    StyleSheet,
    SafeAreaView,
    StatusBar,
    TouchableOpacity,
    Modal,
    Platform,
    ScrollView,
    TurboModuleRegistry,
    AppState,
    BackHandler,
    PermissionsAndroid,
} from "react-native"
import { AuthScreen } from "./src/screens/AuthScreen"
import { isMaintenance } from "./src/utils/maintenance"
import { countInstall } from "./src/services/installCount"
import { DialogHost, showDialog } from "./src/components/Dialog"
import { HomeScreen as HomePage } from "./src/screens/HomeScreen"
import { CompitiScreen as CompitiPage } from "./src/screens/CompitiScreen"
import { VotiScreen as VotiPage } from "./src/screens/VotiScreen"
import { NoteScreen as NotePage } from "./src/screens/NoteScreen"
import { AnnotazioniScreen as AnnotazioniPage } from "./src/screens/AnnotazioniScreen"
import { ComunicazioniScreen as ComunicazioniPage } from "./src/screens/ComunicazioniScreen"
import { DocumentiScreen as DocumentiPage } from "./src/screens/DocumentiScreen"
import { LibriScreen as LibriPage } from "./src/screens/LibriScreen"
import { PagoscuolaScreen } from "./src/screens/PagoscuolaScreen"
import { SettingsScreen } from "./src/screens/SettingsScreen"
import { AssenzeScreen as AssenzePage } from "./src/screens/AssenzeScreen"
import { OrarioScreen as OrarioPage } from "./src/screens/OrarioScreen"
import { TabelloneScreen as TabellonePage } from "./src/screens/TabelloneScreen"
import { PermessiScreen as PermessiPage } from "./src/screens/PermessiScreen"
import { CurriculumScreen as CurriculumPage } from "./src/screens/CurriculumScreen"
import { StudenteScreen } from "./src/screens/StudenteScreen"
import { ArgomentiScreen as ArgomentiPage } from "./src/screens/ArgomentiScreen"
import { SearchScreen } from "./src/screens/SearchScreen"
import { PagellaScreen as PagellaPage } from "./src/screens/PagellaScreen"
import { ApiService } from "./src/services/apiService"
import { isAppBusy } from "./src/services/appBusy"
import { LoginGuard } from "./src/services/loginGuard"
import { AWAY_MS, startOta, updateNow } from "./src/services/otaUpdates"
import { friendlyError, isCredentialError } from "./src/utils/errors"
import { BootScreen } from "./src/components/BootScreen"
import { ErrorBoundary } from "./src/components/ErrorBoundary"
import { FeedbackPrompt } from "./src/components/FeedbackPrompt"
import { DataCache } from "./src/services/cache"
import { OfflineBanner } from "./src/components/OfflineBanner"
import { SchoolYearBanner } from "./src/components/SchoolYearBanner"
import { SchoolYear } from "./src/services/schoolYear"
import {
    SecureAuthService,
    DEFAULT_CODICE_FISCALE,
} from "./src/services/secureAuth"
import { StorageService } from "./src/services/storage"
import { AppShortcutService } from "./src/services/appShortcut"
import { WidgetSyncService } from "./src/services/widgetSync"
import { VisualQRCode } from "./src/components/VisualQRCode"
import { AppIcon } from "./src/components/AppIcon"
import {
    FadeInView,
    PressableScale,
    ToastHost,
    toast,
} from "./src/components/ui"
import { ErrorReportDialog } from "./src/components/ErrorReportDialog"
import {
    ErrorReporter,
    Logger,
    startDiagnostics,
} from "./src/services/diagnostics"

import { SECTION_META, DEFAULT_SECTION_ORDER } from "./src/constants/sections"
import { getColors, setAccentColor } from "./src/constants/colors"
import { WebAppBanner } from "./src/components/WebAppBanner"
import {
    BuildUpdateHost,
    showBuildUpdate,
} from "./src/components/BuildUpdateModal"
import { BuildUpdateService } from "./src/services/buildUpdate"
import {
    SafeAreaProvider,
    SafeAreaInsetsContext,
    initialWindowMetrics,
} from "react-native-safe-area-context"

// Aprire un menu o una finestra non ridisegna la pagina sotto.
const HomeScreen = React.memo(HomePage)
const CompitiScreen = React.memo(CompitiPage)
const VotiScreen = React.memo(VotiPage)
const NoteScreen = React.memo(NotePage)
const AnnotazioniScreen = React.memo(AnnotazioniPage)
const ComunicazioniScreen = React.memo(ComunicazioniPage)
const DocumentiScreen = React.memo(DocumentiPage)
const LibriScreen = React.memo(LibriPage)
const AssenzeScreen = React.memo(AssenzePage)
const OrarioScreen = React.memo(OrarioPage)
const TabelloneScreen = React.memo(TabellonePage)
const ArgomentiScreen = React.memo(ArgomentiPage)
const PagellaScreen = React.memo(PagellaPage)
const PermessiScreen = React.memo(PermessiPage)
const CurriculumScreen = React.memo(CurriculumPage)

type Tab = string

/** Notifiche: prima si spiega a cosa servono, poi Android chiede il permesso. */
async function startPush() {
    const asked = "notifiche_spiegate"
    if (
        PushService.isAvailable() &&
        Number(Platform.Version) >= 33 &&
        !(await StorageService.getFlag(asked)) &&
        !(await PermissionsAndroid.check(
            PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
        ).catch(() => true))
    ) {
        await StorageService.setFlag(asked, true)
        showDialog(
            testi.app.avvisiSulTelefono,
            testi.app.lAppPuoAvvisartiQuando,
            [{ text: testi.app.avanti, onPress: () => PushService.start() }],
        )
        return
    }
    await PushService.start()
}

/** Da fare una volta entrati, con la sessione attiva. */
function afterLogin(how: "nuovo" | "reset" | "esistente") {
    startPush().catch((e) => console.warn("notifiche:", e))
    countInstall(how)
    ApiService.resolveAndStoreStudentClass().catch((e) =>
        console.warn("student class:", e),
    )
}

// Extra data attached to every error report (see LOG_CONTENTS).
ErrorReporter.setContextProvider("settings", () =>
    StorageService.getUserSettings(),
)
ErrorReporter.setContextProvider("cache", () => {
    const all = DataCache.all()
    const summary: Record<string, any> = {}
    for (const key of Object.keys(all)) {
        const value = all[key]
        const savedAt = DataCache.savedAt(key)
        summary[key] = {
            items: Array.isArray(value) ? value.length : typeof value,
            savedAt: savedAt ? new Date(savedAt).toISOString() : null,
        }
    }
    return { status: DataCache.getStatus(), entries: summary }
})
ErrorReporter.setContextProvider("account", () => ({
    loggedIn: ApiService.isLoggedIn(),
    classe: ApiService.getStudentInfo()?.classe ?? null,
}))

const REFUSED = testi.app.ilRegistroNonAccettaPiu

function AppInner() {
    // Legge gli inset dal provider se presente, altrimenti fallback a 0
    // (nessun crash se il modulo nativo non e compilato nell APK).
    const ctxInsets = React.useContext(SafeAreaInsetsContext)
    const insets = ctxInsets ?? { top: 0, right: 0, bottom: 0, left: 0 }
    // Nei log: spiega le segnalazioni di barre coperte dai tasti di sistema.
    useEffect(() => {
        Logger.log("app", "margini di sistema", {
            sopra: insets.top,
            sotto: insets.bottom,
            letti: ctxInsets !== null,
        })
    }, [insets.top, insets.bottom])
    // La pagina passa sotto l'orologio (Android e PWA su iPhone); in basso ci
    // pensa gia' la barra delle sezioni. StatusBar.currentHeight da solo non
    // basta: su alcuni telefoni e' 0.
    const topInset = {
        paddingTop: Math.max(insets.top, StatusBar.currentHeight ?? 0, 10),
        paddingBottom: 0,
    }
    const [isAuthenticated, setIsAuthenticated] = useState(false)
    const [isCheckingAuth, setIsCheckingAuth] = useState(true)
    const [userSettings, setUserSettings] = useState<any>({
        showTabLabels: true,
    })
    const [currentTab, setCurrentTab] = useState<Tab>("Home")
    const [reloadKey, setReloadKey] = useState(0)
    // Anno scolastico passato in visualizzazione (null = corrente).
    const [schoolYear, setSchoolYear] = useState<string | null>(
        SchoolYear.selected(),
    )
    const navigateTo = useCallback(
        (tab: string) => setCurrentTab(tab as Tab),
        [],
    )
    useEffect(() => SchoolYear.subscribe(setSchoolYear), [])
    const [theme, setTheme] = useState<"dark" | "light">("dark")
    const [showQrModal, setShowQrModal] = useState(false)
    const [showMoreMenu, setShowMoreMenu] = useState(false)
    const [appName, setAppName] = useState<string>("")
    // Perche' si vede la schermata di accesso (es. password cambiata).
    const [authNotice, setAuthNotice] = useState<string | null>(null)
    const [mustChange, setMustChange] = useState(false)
    // Accesso salvato: si entra da soli appena Axios riapre.
    const [authWaiting, setAuthWaiting] = useState(false)
    const authenticated = useRef(false)
    authenticated.current = isAuthenticated
    const checkingAuth = useRef(true)
    checkingAuth.current = isCheckingAuth

    // Sul web il nome personalizzato aggiorna il titolo della scheda.
    useEffect(() => {
        if (Platform.OS !== "web") return
        const name = AppShortcutService.displayName(appName)
        try {
            document.title = name
        } catch {
            // document non disponibile
        }
    }, [appName])
    const refreshSettings = async () => {
        const settings = await StorageService.getUserSettings()
        setUserSettings(settings)
        setAppName(settings.appName || "")
        applySettings(settings)
    }

    const applySettings = (settings: any) => {
        setAccentColor(settings?.accentColor ?? null)
        setSubjectColors(settings?.subjectColors)
        if (
            settings?.activeTheme === "dark" ||
            settings?.activeTheme === "light"
        ) {
            setTheme(settings.activeTheme)
        }
    }

    useEffect(() => {
        ;(async () => {
            try {
                const settings = await StorageService.getUserSettings()
                setUserSettings(settings)
                setAppName(settings.appName || "")
                applySettings(settings)
                // Riattiva l icona se una vecchia build l aveva disattivata.
                AppShortcutService.repair()
                if (settings.defaultLandingTab)
                    setCurrentTab(settings.defaultLandingTab as Tab)

                await DataCache.warm()
                startDiagnostics().catch(() => {})
                const creds = await SecureAuthService.getCredentials()
                if (!creds.username || !creds.password) return
                const { username, password } = creds
                if ((await LoginGuard.automatic()) === "no") {
                    setAuthNotice(REFUSED)
                    return
                }
                if (ApiService.hasSavedData(DEFAULT_CODICE_FISCALE, username)) {
                    // Subito dentro con i dati salvati: l'accesso avviene in
                    // sottofondo, l'esito arriva da ApiService.onSession.
                    ApiService.setCredentials(
                        DEFAULT_CODICE_FISCALE,
                        username,
                        password,
                    )
                    setIsAuthenticated(true)
                    ApiService.ensureSession()
                    return
                }
                try {
                    const result = await ApiService.login(
                        DEFAULT_CODICE_FISCALE,
                        username,
                        password,
                    )
                    if (result?.deveCambiarePassword) {
                        setMustChange(true)
                        return
                    }
                    setIsAuthenticated(true)
                    sessionStarted.current = true
                    afterLogin("esistente")
                } catch (e) {
                    if (isMaintenance(e)) setAuthWaiting(true)
                    else
                        setAuthNotice(
                            isCredentialError(e) ? REFUSED : friendlyError(e),
                        )
                }
            } catch (e) {
                console.warn("Auto-login check failed:", e)
            } finally {
                setIsCheckingAuth(false)
            }
        })()
    }, [])

    useEffect(
        () =>
            startOta(
                () =>
                    !authenticated.current &&
                    !checkingAuth.current &&
                    !isAppBusy(),
            ),
        [],
    )

    // Indietro di Android: prima alla Home, e solo da li' si esce. Le finestre
    // aperte si chiudono da sole prima di arrivare qui.
    useEffect(() => {
        if (Platform.OS === "web" || !isAuthenticated) return
        const sub = BackHandler.addEventListener("hardwareBackPress", () => {
            if (currentTab === "Home") return false
            setCurrentTab("Home")
            return true
        })
        return () => sub.remove()
    }, [isAuthenticated, currentTab])

    // Riaperta dopo un po' o il giorno dopo: dati di nuovo dal registro.
    useEffect(() => {
        let leftAt = 0
        const sub = AppState.addEventListener("change", (state) => {
            if (state === "background") leftAt = Date.now()
            if (state !== "active" || !leftAt) return
            // Via solo un attimo: i dati di prima vanno ancora bene.
            if (Date.now() - leftAt > 60_000) DataCache.expireLive()
            if (isAppBusy()) return
            const now = new Date()
            const newDay =
                new Date(leftAt).toDateString() !== now.toDateString()
            if (newDay || now.getTime() - leftAt > 6 * AWAY_MS)
                setReloadKey((k) => k + 1)
            leftAt = 0
        })
        return () => sub.remove()
    }, [])

    const sessionStarted = useRef(false)
    // Notifica toccata: apre la sezione relativa (voti, comunicazioni...).
    useEffect(() => {
        const open = (n: Parameters<typeof tabForNotification>[0]) => {
            const tab = tabForNotification(n)
            Logger.log("app", "push: notifica aperta", { tab: tab ?? "Home" })
            if (!tab) return
            DataCache.expireLive()
            setCurrentTab(tab)
            // Se la sezione era gia' aperta la ricarica con i dati nuovi.
            setReloadKey((k) => k + 1)
        }
        PushService.syncRules().catch((e) => console.warn("notifiche:", e))
        const off = PushService.onNotificationOpened(open)
        // App aperta: Android non mostra la notifica, quindi un avviso qui.
        const offReceived = PushService.onNotification((n) => {
            DataCache.expireLive()
            const d = PushService.describe(n)
            const text = [d.title, d.body].filter(Boolean).join("\n")
            if (!d.show || !text || AppState.currentState !== "active") return
            toast.info(
                text + (tabForNotification(n) ? testi.app.toccaPerAprire : ""),
                () => open(n),
            )
        })
        const offSession = ApiService.onSession((event) => {
            if (event === "ripristinata") {
                // Aperta senza rete, o avvio con i dati salvati.
                if (!sessionStarted.current) {
                    sessionStarted.current = true
                    afterLogin("esistente")
                } else PushService.ensureStarted()
                return
            }
            if (event === "password-scaduta") setMustChange(true)
            else setAuthNotice(REFUSED)
            setIsAuthenticated(false)
        })
        // Al ritorno in app: filtro destinatario aggiornato e log del nativo.
        const sub = AppState.addEventListener("change", (state) => {
            if (state === "active") PushService.refresh().catch(() => {})
        })
        return () => {
            off()
            offReceived()
            offSession()
            sub.remove()
        }
    }, [])

    // Controllo manuale da Impostazioni: prima un nuovo APK (serve per le
    // modifiche native), poi un aggiornamento OTA del bundle JS.
    const checkForUpdatesManually = async (): Promise<string | null> => {
        if (BuildUpdateService.isAvailable()) {
            const info = await BuildUpdateService.check({
                ignoreSkipped: true,
                throwOnError: true,
            })
            if (info) {
                showBuildUpdate(info)
                return null
            }
        }
        if (await updateNow()) return null
        return testi.app.lAppEAggiornataAll
    }

    const toggleTheme = async () => {
        const newTheme = theme === "dark" ? "light" : "dark"
        setTheme(newTheme)
        await StorageService.saveUserSettings({ activeTheme: newTheme })
        // Push the new theme to the Android widget immediately, otherwise it
        // stays on the old palette until the next full sync.
        try {
            if (WidgetSyncService.isAvailable()) {
                await WidgetSyncService.syncWidgetData(
                    ApiService.getQRCode(),
                    newTheme,
                )
            }
        } catch (error) {
            console.warn("Could not sync widget theme:", error)
        }
    }

    useEffect(() => {
        Logger.log("nav", "schermata: " + currentTab)
    }, [currentTab])

    if (isCheckingAuth)
        return <BootScreen message={testi.app.accessoAlRegistro} />

    if (!isAuthenticated) {
        return (
            <SafeAreaView
                style={[
                    styles.safeArea,
                    theme === "light" ? styles.lightBg : styles.darkBg,
                    topInset,
                ]}
            >
                <StatusBar
                    barStyle={
                        theme === "light" ? "dark-content" : "light-content"
                    }
                    backgroundColor={theme === "light" ? "#FFFFFF" : "#000000"}
                />
                <ToastHost theme={theme} bottomOffset={24} />
                <BuildUpdateHost theme={theme} />
                <ErrorReportDialog theme={theme} />
                <DialogHost theme={theme} />
                <AuthScreen
                    notice={authNotice}
                    mustChange={mustChange}
                    waiting={authWaiting}
                    onLoginSuccess={(usedReset) => {
                        setAuthNotice(null)
                        setMustChange(false)
                        setAuthWaiting(false)
                        setIsAuthenticated(true)
                        sessionStarted.current = true
                        afterLogin(usedReset ? "reset" : "nuovo")
                    }}
                    theme={theme}
                    appName={appName}
                />
            </SafeAreaView>
        )
    }

    const isDark = theme === "dark"
    const colors = getColors(theme)

    const isSectionVisible = (key: string) =>
        userSettings?.visibleModules?.[key] !== false

    // Anche una sezione nascosta dal menu si apre, se la si tocca altrove.

    const renderScreen = () => {
        switch (currentTab) {
            case "Home":
                return <HomeScreen theme={theme} onNavigate={navigateTo} />
            case "Compiti":
                return <CompitiScreen theme={theme} />
            case "Voti":
                return <VotiScreen theme={theme} />
            case "Note":
                return <NoteScreen theme={theme} />
            case "Annotazioni":
                return <AnnotazioniScreen theme={theme} />
            case "Comunicazioni":
                return <ComunicazioniScreen theme={theme} />
            case "Documenti":
                return <DocumentiScreen theme={theme} />
            case "Libri":
                return <LibriScreen theme={theme} />
            case "Pagoscuola":
                return <PagoscuolaScreen theme={theme} />
            case "Settings":
                return (
                    <SettingsScreen
                        theme={theme}
                        onToggleTheme={toggleTheme}
                        onLogout={async () => {
                            // Senza rete non si resta bloccati ad aspettare.
                            await Promise.race([
                                PushService.stop().catch(() => {}),
                                new Promise((r) => setTimeout(r, 6000)),
                            ])
                            await SecureAuthService.clearCredentials()
                            await ApiService.logout()
                            await WidgetSyncService.clear().catch(() => {})
                            sessionStarted.current = false
                            setAuthNotice(null)
                            setCurrentTab("Home")
                            setIsAuthenticated(false)
                        }}
                        onUpdateSettings={refreshSettings}
                        onCheckForUpdates={checkForUpdatesManually}
                    />
                )
            case "Assenze":
                return <AssenzeScreen theme={theme} />
            case "Orario":
                return <OrarioScreen theme={theme} />
            case "Tabellone":
                return <TabelloneScreen theme={theme} />

            case "Pagella":
                return <PagellaScreen theme={theme} />
            case "Argomenti":
                return <ArgomentiScreen theme={theme} />
            case "Curriculum":
                return <CurriculumScreen theme={theme} />
            case "Permessi":
                return <PermessiScreen theme={theme} />
            case "Studente":
                return <StudenteScreen theme={theme} />
            case "Cerca":
                return <SearchScreen theme={theme} onNavigate={navigateTo} />
            default:
                return <HomeScreen theme={theme} onNavigate={navigateTo} />
        }
    }

    const visibleSectionOrder = (
        userSettings?.sectionOrder || DEFAULT_SECTION_ORDER
    ).filter(isSectionVisible)
    const qrFabVisible = userSettings?.showQrFab !== false
    const barSlots = qrFabVisible ? 3 : 4
    const bottomBarTabs = visibleSectionOrder.slice(0, barSlots)
    // Le Impostazioni si aprono dall'ingranaggio nella Home.
    const altroTabs = visibleSectionOrder
        .slice(barSlots)
        .filter((key: string) => key !== "Settings")
    const leftBarTabs = qrFabVisible
        ? bottomBarTabs.slice(0, 2)
        : bottomBarTabs.slice(0, 3)
    const rightBarTabs = qrFabVisible
        ? bottomBarTabs.slice(2)
        : bottomBarTabs.slice(3)

    const renderTabButton = (tabKey: string) => {
        const meta = SECTION_META[tabKey] || {
            icon: "thumb-tack",
            label: tabKey,
        }

        const isActive = currentTab === tabKey
        return (
            <PressableScale
                key={tabKey}
                style={styles.tabItem}
                pressedScale={0.9}
                onPress={() => setCurrentTab(tabKey)}
                accessibilityRole="tab"
                accessibilityLabel={meta.label}
                accessibilityState={{ selected: isActive }}
            >
                <View
                    style={[
                        styles.tabPill,
                        isActive && { backgroundColor: colors.accent + "26" },
                    ]}
                >
                    <AppIcon
                        name={meta.icon}
                        size={20}
                        color={isActive ? colors.tabActive : colors.tabInactive}
                    />
                </View>

                {userSettings?.showTabLabels !== false && (
                    <Text
                        style={[
                            styles.tabLabel,
                            isActive && {
                                color: colors.tabActive,
                                fontWeight: "bold",
                            },
                        ]}
                        numberOfLines={1}
                    >
                        {meta.label}
                    </Text>
                )}
            </PressableScale>
        )
    }

    return (
        <SafeAreaView
            style={[
                styles.safeArea,
                isDark ? styles.darkBg : styles.lightBg,
                topInset,
                (showMoreMenu || showQrModal) && styles.blurred,
            ]}
        >
            <StatusBar
                barStyle={isDark ? "light-content" : "dark-content"}
                backgroundColor={isDark ? "#000000" : "#FFFFFF"}
            />

            <OfflineBanner theme={theme} />
            <SchoolYearBanner theme={theme} year={schoolYear} />
            <View style={styles.contentView}>
                {/* key: each tab change replays the entrance animation;
                    changing school year reloads the screen */}
                <FadeInView
                    key={
                        currentTab + "|" + (schoolYear ?? "") + "|" + reloadKey
                    }
                    style={styles.contentView}
                    distance={6}
                    duration={180}
                >
                    <ErrorBoundary theme={theme} name={currentTab}>
                        {renderScreen()}
                    </ErrorBoundary>
                </FadeInView>
            </View>

            {/* Bottom Bar with Center QR FAB */}
            <View
                style={[
                    styles.tabBar,
                    {
                        backgroundColor: colors.tabBar,
                        borderTopColor: colors.tabBarBorder,
                        paddingBottom: Math.max(insets.bottom, 16),
                    },
                ]}
            >
                {leftBarTabs.map(renderTabButton)}

                {qrFabVisible && (
                    <PressableScale
                        pressedScale={0.9}
                        accessibilityRole="button"
                        accessibilityLabel={testi.app.mostraCodiceQr}
                        style={[
                            styles.qrFabButton,
                            { backgroundColor: colors.accent },
                        ]}
                        onPress={() => setShowQrModal(true)}
                    >
                        <AppIcon
                            name="id-card"
                            size={20}
                            color="#FFFFFF"
                            style={styles.qrFabIcon}
                        />
                    </PressableScale>
                )}

                {rightBarTabs.map(renderTabButton)}

                <PressableScale
                    style={styles.tabItem}
                    pressedScale={0.9}
                    onPress={() => setShowMoreMenu(true)}
                    accessibilityRole="button"
                    accessibilityLabel={testi.app.altreSezioni}
                >
                    <View style={styles.tabPill}>
                        <AppIcon
                            name="th-large"
                            size={20}
                            color={colors.tabInactive}
                        />
                    </View>

                    {userSettings?.showTabLabels !== false && (
                        <Text style={styles.tabLabel}>
                            {testi.comuni.altro}
                        </Text>
                    )}
                </PressableScale>
            </View>

            <ToastHost theme={theme} bottomOffset={84} />
            <FeedbackPrompt
                theme={theme}
                bottomOffset={84 + Math.max(insets.bottom, 16)}
            />
            <ErrorReportDialog theme={theme} />
            <DialogHost theme={theme} />

            {/* More Menu Modal with Reordered Altro Categories */}
            <Modal
                visible={showMoreMenu}
                transparent={true}
                animationType="slide"
                onRequestClose={() => setShowMoreMenu(false)}
            >
                <TouchableOpacity
                    style={styles.modalOverlay}
                    activeOpacity={1}
                    onPress={() => setShowMoreMenu(false)}
                >
                    <TouchableOpacity
                        activeOpacity={1}
                        onPress={(e) => e.stopPropagation()}
                        style={[
                            styles.menuModalContent,
                            isDark ? styles.darkCard : styles.lightCard,
                        ]}
                    >
                        <Text
                            style={[
                                styles.menuTitle,
                                isDark ? styles.textLight : styles.textDark,
                            ]}
                        >
                            {testi.app.tutteLeSezioni}
                        </Text>

                        <PressableScale
                            pressedScale={0.98}
                            onPress={() => {
                                setCurrentTab("Cerca")
                                setShowMoreMenu(false)
                            }}
                            accessibilityRole="search"
                            style={[
                                styles.menuSearch,
                                {
                                    backgroundColor: colors.cardAlt,
                                    borderColor: colors.border,
                                },
                            ]}
                        >
                            <AppIcon
                                name="search"
                                size={15}
                                color={colors.textSecondary}
                            />
                            <Text
                                style={[
                                    styles.menuSearchText,
                                    { color: colors.textSecondary },
                                ]}
                            >
                                {testi.app.cercaNelRegistro}
                            </Text>
                        </PressableScale>

                        <ScrollView style={{ maxHeight: 420 }}>
                            {altroTabs.map((tabKey: string) => {
                                const meta = SECTION_META[tabKey] || {
                                    icon: "thumb-tack",
                                    label: tabKey,
                                }

                                const isActive = currentTab === tabKey
                                return (
                                    <TouchableOpacity
                                        key={tabKey}
                                        style={[
                                            styles.menuItem,
                                            {
                                                borderBottomColor: isDark
                                                    ? "#222"
                                                    : "#E5E7EB",
                                            },
                                        ]}
                                        onPress={() => {
                                            setCurrentTab(tabKey)
                                            setShowMoreMenu(false)
                                        }}
                                    >
                                        <AppIcon
                                            name={meta.icon}
                                            size={18}
                                            color={
                                                isDark ? "#E5E7EB" : "#111827"
                                            }
                                            style={styles.menuItemIcon}
                                        />

                                        <Text
                                            style={[
                                                styles.menuItemText,
                                                isDark
                                                    ? styles.textLight
                                                    : styles.textDark,
                                                isActive && {
                                                    color: colors.tint,
                                                },
                                            ]}
                                        >
                                            {meta.label}
                                        </Text>
                                    </TouchableOpacity>
                                )
                            })}
                        </ScrollView>
                    </TouchableOpacity>
                </TouchableOpacity>
            </Modal>

            {/* QR Pass Modal (Large as possible, Version 11 appearance) */}
            <Modal
                visible={showQrModal}
                transparent={true}
                animationType="fade"
                onRequestClose={() => setShowQrModal(false)}
            >
                <TouchableOpacity
                    style={styles.modalOverlay}
                    activeOpacity={1}
                    onPress={() => setShowQrModal(false)}
                >
                    <TouchableOpacity
                        activeOpacity={1}
                        onPress={(e) => e.stopPropagation()}
                        style={[
                            styles.qrModalContent,
                            isDark ? styles.darkCard : styles.lightCard,
                        ]}
                    >
                        <Text
                            style={[
                                styles.qrModalTitle,
                                isDark ? styles.textLight : styles.textDark,
                            ]}
                        >
                            {testi.app.badgePresenze}
                        </Text>
                        <VisualQRCode
                            value={showQrModal ? ApiService.getQRCode() : null}
                            size={280}
                        />
                    </TouchableOpacity>
                </TouchableOpacity>
            </Modal>

            {/* Solo web: come installare l'app, o cosa manca */}
            {Platform.OS === "web" && <WebAppBanner />}
            <BuildUpdateHost theme={theme} />
        </SafeAreaView>
    )
}

const styles = StyleSheet.create({
    safeArea: {
        flex: 1,
    },
    darkBg: { backgroundColor: "#000000" },
    lightBg: { backgroundColor: "#FFFFFF" },
    contentView: { flex: 1 },
    tabBar: {
        flexDirection: "row",
        borderTopWidth: 1,
        paddingBottom: 16,
        paddingTop: 8,
        alignItems: "center",
    },
    // Fixed height = QR button (52 + 8 margin), so the bar keeps the same
    // size with or without it and with or without labels.
    tabItem: {
        flex: 1,
        height: 60,
        alignItems: "center",
        justifyContent: "center",
    },
    // Explicit size and radius: a radius larger than the view renders
    // square on some Android versions.
    tabPill: {
        width: 56,
        height: 30,
        borderRadius: 15,
        overflow: "hidden",
        alignItems: "center",
        justifyContent: "center",
    },
    tabLabel: { fontSize: 10, color: "#888888", marginTop: 3 },
    qrFabButton: {
        width: 52,
        height: 52,
        borderRadius: 26,
        justifyContent: "center",
        alignItems: "center",
        marginHorizontal: 10,
        marginBottom: 8,
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 4,
        elevation: 6,
    },
    qrFabIcon: { fontSize: 24 },
    modalOverlay: {
        flex: 1,
        backgroundColor: "rgba(0,0,0,0.6)",
        justifyContent: "center",
        alignItems: "center",
    },
    // Dietro il menu e il QR: sfocato (Android 12 e web) e un po' piu' scuro.
    blurred: { filter: "blur(8px)" },
    menuModalContent: {
        width: "85%",
        borderRadius: 20,
        padding: 20,
        borderWidth: 1,
    },
    darkCard: { backgroundColor: "#121212", borderColor: "#262626" },
    lightCard: { backgroundColor: "#FFFFFF", borderColor: "#E5E7EB" },
    menuTitle: {
        fontSize: 18,
        fontWeight: "bold",
        marginBottom: 16,
        textAlign: "center",
    },
    menuSearch: {
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        borderWidth: 1,
        borderRadius: 12,
        paddingHorizontal: 14,
        paddingVertical: 12,
        marginBottom: 8,
    },
    menuSearchText: { fontSize: 15 },
    menuItem: {
        flexDirection: "row",
        alignItems: "center",
        paddingVertical: 12,
        borderBottomWidth: 1,
    },
    menuItemIcon: { fontSize: 18, marginRight: 14 },
    menuItemText: { fontSize: 15, fontWeight: "600" },
    qrModalContent: {
        padding: 24,
        borderRadius: 24,
        alignItems: "center",
        borderWidth: 1,
        width: "92%",
        maxWidth: 360,
    },
    qrModalTitle: {
        fontSize: 18,
        fontWeight: "bold",
        marginBottom: 16,
        textAlign: "center",
    },
    textLight: { color: "#FFFFFF" },
    textDark: { color: "#111827" },
})

// Wrapper radice: fornisce gli inset di safe-area (barra di navigazione di
// sistema / notch) a tutta l'app. Così la bottom bar lascia il margine
// corretto sia con le gestures che con i tasti di navigazione.
// On web there is no TurboModuleRegistry: the web SafeAreaProvider works.
const HAS_SAFE_AREA_NATIVE =
    Platform.OS === "web" ||
    TurboModuleRegistry?.get?.(testi.app.rncsafeareacontext) != null

export default function App() {
    if (!HAS_SAFE_AREA_NATIVE) {
        // Modulo nativo assente (es. OTA su APK precedente): nessun
        // provider nativo per evitare crash. AppInner usa inset a 0.
        return (
            <ErrorBoundary theme="dark" name="app">
                <AppInner />
            </ErrorBoundary>
        )
    }
    return (
        <SafeAreaProvider initialMetrics={initialWindowMetrics}>
            <ErrorBoundary theme="dark" name="app">
                <AppInner />
            </ErrorBoundary>
        </SafeAreaProvider>
    )
}
