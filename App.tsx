import { PushService } from "./src/push/pushService"
import { tabForNotification } from "./src/push/route"
import React, { useEffect, useRef, useState } from "react"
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
} from "react-native"
import * as Updates from "expo-updates"
import { AuthScreen } from "./src/screens/AuthScreen"
import { countInstall } from "./src/services/installCount"
import { DialogHost, showDialog } from "./src/components/Dialog"
import { HomeScreen } from "./src/screens/HomeScreen"
import { CompitiScreen } from "./src/screens/CompitiScreen"
import { VotiScreen } from "./src/screens/VotiScreen"
import { NoteScreen } from "./src/screens/NoteScreen"
import { AnnotazioniScreen } from "./src/screens/AnnotazioniScreen"
import { ComunicazioniScreen } from "./src/screens/ComunicazioniScreen"
import { DocumentiScreen } from "./src/screens/DocumentiScreen"
import { LibriScreen } from "./src/screens/LibriScreen"
import { PagoscuolaScreen } from "./src/screens/PagoscuolaScreen"
import { SettingsScreen } from "./src/screens/SettingsScreen"
import { AssenzeScreen } from "./src/screens/AssenzeScreen"
import { OrarioScreen } from "./src/screens/OrarioScreen"
import { TabelloneScreen } from "./src/screens/TabelloneScreen"
import { PermessiScreen } from "./src/screens/PermessiScreen"
import { CurriculumScreen } from "./src/screens/CurriculumScreen"
import { StudenteScreen } from "./src/screens/StudenteScreen"
import { ArgomentiScreen } from "./src/screens/ArgomentiScreen"
import { SearchScreen } from "./src/screens/SearchScreen"
import { PagellaScreen } from "./src/screens/PagellaScreen"
import { ApiService, isAxiosError } from "./src/services/apiService"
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
import { isAndroidNative, isExpoGo, isIOSWeb } from "./src/utils/platformEnv"
import { WebAppBanner } from "./src/components/WebAppBanner"
import { BuildUpdateModal } from "./src/components/BuildUpdateModal"
import {
    BuildUpdateService,
    type BuildUpdateInfo,
} from "./src/services/buildUpdate"
import {
    SafeAreaProvider,
    SafeAreaInsetsContext,
    initialWindowMetrics,
} from "react-native-safe-area-context"

type Tab = string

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
    // PWA su iPhone: la pagina passa sotto l'orologio; in basso ci pensa gia'
    // la barra delle sezioni.
    const webInsets =
        Platform.OS === "web"
            ? { paddingTop: Math.max(insets.top, 10), paddingBottom: 0 }
            : null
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
    useEffect(() => SchoolYear.subscribe(setSchoolYear), [])
    const [theme, setTheme] = useState<"dark" | "light">("dark")
    const [showQrModal, setShowQrModal] = useState(false)
    const [showMoreMenu, setShowMoreMenu] = useState(false)
    const [qrValue, setQrValue] = useState<string>(
        "AXIOS-SECURE-STUDENT-PASS-2026",
    )
    const [appName, setAppName] = useState<string>("")
    const [buildUpdate, setBuildUpdate] = useState<BuildUpdateInfo | null>(null)
    const [buildInstalling, setBuildInstalling] = useState(false)
    const [buildProgress, setBuildProgress] = useState<number | null>(null)
    const [buildError, setBuildError] = useState<string | null>(null)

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
                if (creds.username && creds.password) {
                    try {
                        await ApiService.login(
                            DEFAULT_CODICE_FISCALE,
                            creds.username,
                            creds.password,
                        )
                    } catch (e) {
                        // Senza rete: entra comunque con i dati salvati;
                        // il login verra ripetuto alla prima richiesta.
                        // Credenziali rifiutate: torna alla schermata login.
                        if (isAxiosError(e) || !ApiService.peek("profile")) {
                            throw e
                        }
                        ApiService.setCredentials(
                            DEFAULT_CODICE_FISCALE,
                            creds.username,
                            creds.password,
                        )
                        setIsAuthenticated(true)
                        const cachedQr = ApiService.getQRCode()
                        if (cachedQr) setQrValue(cachedQr)
                        return
                    }
                    if (ApiService.isLoggedIn()) {
                        setIsAuthenticated(true)
                        PushService.start()
                        countInstall("esistente")
                        const realQr = ApiService.getQRCode()
                        if (realQr) setQrValue(realQr)
                        ApiService.resolveAndStoreStudentClass().catch((e) =>
                            console.warn("student class:", e),
                        )
                    }
                }
            } catch (e) {
                console.warn("Auto-login check failed:", e)
            } finally {
                setIsCheckingAuth(false)
            }
        })()
    }, [])

    // EAS OTA updates run only in native standalone builds, never in Expo Go.
    // Checked at launch and every time the app comes back to the
    // foreground: Android often keeps the app alive in the background, so
    // "opening" it is a resume and a launch-only check would never run.
    useEffect(() => {
        if (!isAndroidNative || isExpoGo || __DEV__ || !Updates.isEnabled) {
            return
        }
        let running = false
        let lastCheck = 0
        const check = async (reason: string) => {
            // One check at a time, at most once a minute.
            if (running || Date.now() - lastCheck < 60_000) return
            running = true
            lastCheck = Date.now()
            try {
                const update = await Updates.checkForUpdateAsync()
                Logger.log("app", "ota: controllo (" + reason + ")", {
                    available: update.isAvailable,
                    current: Updates.updateId,
                })
                if (update.isAvailable) {
                    await Updates.fetchUpdateAsync()
                    Logger.log("app", "ota: scaricato, riavvio")
                    await Updates.reloadAsync()
                }
            } catch (e: any) {
                Logger.log("app", "ota: errore", String(e?.message ?? e))
                console.warn("EAS OTA update check failed:", e)
            } finally {
                running = false
            }
        }
        check("avvio")
        const sub = AppState.addEventListener("change", (state) => {
            if (state === "active") check("ritorno in app")
        })
        return () => sub.remove()
    }, [])

    // Notifica toccata: apre la sezione relativa (voti, comunicazioni...).
    const userSettingsRef = useRef(userSettings)
    userSettingsRef.current = userSettings
    useEffect(() => {
        const open = (n: Parameters<typeof tabForNotification>[0]) => {
            const tab = tabForNotification(n)
            Logger.log("app", "push: notifica aperta", { tab: tab ?? "Home" })
            if (!tab) return
            if (userSettingsRef.current?.visibleModules?.[tab] === false) return
            setCurrentTab(tab)
            // Se la sezione era gia' aperta la ricarica con i dati nuovi.
            setReloadKey((k) => k + 1)
        }
        const off = PushService.onNotificationOpened(open)
        // App aperta: Android non mostra la notifica, quindi un avviso qui.
        const offReceived = PushService.onNotification((n) => {
            const text = [n.title, n.body].filter(Boolean).join("\n")
            if (!text || AppState.currentState !== "active") return
            toast.info(
                text + (tabForNotification(n) ? "\nTocca per aprire" : ""),
                () => open(n),
            )
        })
        const offSession = ApiService.onSession((event) => {
            if (event === "ripristinata") {
                // Aperta senza rete: le notifiche partono ora.
                PushService.ensureStarted()
                return
            }
            setIsAuthenticated(false)
            showDialog(
                "Accedi di nuovo",
                "Il registro non accetta più le credenziali salvate. Se hai cambiato la password, inserisci quella nuova.",
            )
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

    // Controllo nuove build (APK) tramite il worker: mostra il modal
    // Installa / Salta. Le versioni saltate non vengono riproposte.
    useEffect(() => {
        if (!BuildUpdateService.isAvailable()) return
        let cancelled = false
        ;(async () => {
            const info = await BuildUpdateService.checkOnLaunch()
            if (!cancelled && info) setBuildUpdate(info)
        })()
        return () => {
            cancelled = true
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
                setBuildError(null)
                setBuildUpdate(info)
                return null
            }
        }
        if (isAndroidNative && !isExpoGo && !__DEV__ && Updates.isEnabled) {
            const update = await Updates.checkForUpdateAsync()
            if (update.isAvailable) {
                await Updates.fetchUpdateAsync()
                await Updates.reloadAsync()
                return null
            }
        }
        return "L app e aggiornata all ultima versione."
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
                    ApiService.getQRCode() || "AXIOS-SECURE-STUDENT-PASS-2026",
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

    if (isCheckingAuth) return null

    if (!isAuthenticated) {
        return (
            <SafeAreaView
                style={[
                    styles.safeArea,
                    theme === "light" ? styles.lightBg : styles.darkBg,
                    webInsets,
                ]}
            >
                <StatusBar
                    barStyle={
                        theme === "light" ? "dark-content" : "light-content"
                    }
                    backgroundColor={theme === "light" ? "#FFFFFF" : "#000000"}
                />
                <ErrorReportDialog theme={theme} />
                <DialogHost theme={theme} />
                <AuthScreen
                    onLoginSuccess={async (usedReset) => {
                        setIsAuthenticated(true)
                        countInstall(usedReset ? "reset" : "nuovo")
                        PushService.start()
                        const realQr = ApiService.getQRCode()
                        if (realQr) setQrValue(realQr)
                        try {
                            await ApiService.resolveAndStoreStudentClass()
                        } catch (e) {
                            console.warn("student class:", e)
                        }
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

    const navigateTo = (tab: Tab) => {
        if (isSectionVisible(tab)) setCurrentTab(tab)
    }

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
                            await PushService.stop().catch(() => {})
                            await SecureAuthService.clearCredentials()
                            await ApiService.logout()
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
    const altroTabs = visibleSectionOrder.slice(barSlots)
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
                webInsets,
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
                    {renderScreen()}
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
                        accessibilityLabel="Mostra codice QR"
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
                    accessibilityLabel="Altre sezioni"
                >
                    <View style={styles.tabPill}>
                        <AppIcon
                            name="th-large"
                            size={20}
                            color={colors.tabInactive}
                        />
                    </View>

                    {userSettings?.showTabLabels !== false && (
                        <Text style={styles.tabLabel}>Altro</Text>
                    )}
                </PressableScale>
            </View>

            <ToastHost theme={theme} bottomOffset={84} />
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
                            Menu Altro & Sezioni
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
                                Cerca nel registro…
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
                            Badge Presenze
                        </Text>
                        <VisualQRCode value={qrValue} size={280} />
                    </TouchableOpacity>
                </TouchableOpacity>
            </Modal>

            {/* iOS Safari "Add to Home Screen" hint (renders only on iOS Web) */}
            {isIOSWeb && <WebAppBanner />}

            <BuildUpdateModal
                visible={!!buildUpdate}
                info={buildUpdate}
                installing={buildInstalling}
                progress={buildProgress}
                error={buildError}
                theme={theme}
                onInstall={async () => {
                    if (!buildUpdate) return
                    setBuildError(null)
                    setBuildInstalling(true)
                    setBuildProgress(0)
                    try {
                        await BuildUpdateService.install(
                            buildUpdate,
                            setBuildProgress,
                        )
                        // Un aggiornamento obbligatorio resta visibile
                        // finche non viene installato.
                        if (!buildUpdate.mandatory) setBuildUpdate(null)
                    } catch (error: any) {
                        setBuildError(
                            String(
                                error?.message || "Installazione non riuscita.",
                            ),
                        )
                    } finally {
                        setBuildInstalling(false)
                        setBuildProgress(null)
                    }
                }}
                onSkipVersion={async () => {
                    if (!buildUpdate) return
                    await BuildUpdateService.skipVersion(
                        buildUpdate.latestVersion,
                    )
                    setBuildError(null)
                    setBuildUpdate(null)
                }}
                onLater={() => {
                    setBuildError(null)
                    if (!buildUpdate?.mandatory) setBuildUpdate(null)
                }}
            />
        </SafeAreaView>
    )
}

const styles = StyleSheet.create({
    safeArea: {
        flex: 1,
        paddingTop: Platform.OS === "android" ? StatusBar.currentHeight : 10,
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
        backgroundColor: "rgba(0,0,0,0.85)",
        justifyContent: "center",
        alignItems: "center",
    },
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
    TurboModuleRegistry?.get?.("RNCSafeAreaContext") != null

export default function App() {
    if (!HAS_SAFE_AREA_NATIVE) {
        // Modulo nativo assente (es. OTA su APK precedente): nessun
        // provider nativo per evitare crash. AppInner usa inset a 0.
        return <AppInner />
    }
    return (
        <SafeAreaProvider initialMetrics={initialWindowMetrics}>
            <AppInner />
        </SafeAreaProvider>
    )
}
