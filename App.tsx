import React, { useEffect, useState } from "react"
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
} from "react-native"
import * as Updates from "expo-updates"
import { AuthScreen } from "./src/screens/AuthScreen"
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
import { PagellaScreen } from "./src/screens/Stubs"
import { ApiService } from "./src/services/apiService"
import {
    SecureAuthService,
    DEFAULT_CODICE_FISCALE,
} from "./src/services/secureAuth"
import { StorageService } from "./src/services/storage"
import { AppShortcutService } from "./src/services/appShortcut"
import { WidgetSyncService } from "./src/services/widgetSync"
import { VisualQRCode } from "./src/components/VisualQRCode"
import { AppIcon } from "./src/components/AppIcon"
import { FadeInView, PressableScale, ToastHost } from "./src/components/ui"

import { SECTION_META, DEFAULT_SECTION_ORDER } from "./src/constants/sections"
import { getColors, setAccentColor } from "./src/constants/colors"
import { isAndroidNative, isExpoGo, isIOSWeb } from "./src/utils/platformEnv"
import { IOSInstallPrompt } from "./src/components/IOSInstallPrompt"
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

function AppInner() {
    // Legge gli inset dal provider se presente, altrimenti fallback a 0
    // (nessun crash se il modulo nativo non e compilato nell APK).
    const ctxInsets = React.useContext(SafeAreaInsetsContext)
    const insets = ctxInsets ?? { top: 0, right: 0, bottom: 0, left: 0 }
    const [isAuthenticated, setIsAuthenticated] = useState(false)
    const [isCheckingAuth, setIsCheckingAuth] = useState(true)
    const [userSettings, setUserSettings] = useState<any>({
        showTabLabels: true,
    })
    const [currentTab, setCurrentTab] = useState<Tab>("Home")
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

                const creds = await SecureAuthService.getCredentials()
                if (creds.username && creds.password) {
                    await ApiService.login(
                        DEFAULT_CODICE_FISCALE,
                        creds.username,
                        creds.password,
                    )
                    if (ApiService.isLoggedIn()) {
                        setIsAuthenticated(true)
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
    useEffect(() => {
        if (!isAndroidNative || isExpoGo || __DEV__ || !Updates.isEnabled) {
            return
        }
        let cancelled = false
        ;(async () => {
            try {
                const update = await Updates.checkForUpdateAsync()
                if (cancelled) return
                if (update.isAvailable) {
                    await Updates.fetchUpdateAsync()
                    if (cancelled) return
                    await Updates.reloadAsync()
                }
            } catch (e) {
                console.warn("EAS OTA update check failed:", e)
            }
        })()
        return () => {
            cancelled = true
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

    if (isCheckingAuth) return null

    if (!isAuthenticated) {
        return (
            <SafeAreaView
                style={[
                    styles.safeArea,
                    theme === "light" ? styles.lightBg : styles.darkBg,
                ]}
            >
                <StatusBar
                    barStyle={
                        theme === "light" ? "dark-content" : "light-content"
                    }
                    backgroundColor={theme === "light" ? "#FFFFFF" : "#000000"}
                />
                <AuthScreen
                    onLoginSuccess={async () => {
                        setIsAuthenticated(true)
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
                            await SecureAuthService.clearCredentials()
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
                return <PagellaScreen />
            case "Argomenti":
                return <ArgomentiScreen theme={theme} />
            case "Curriculum":
                return <CurriculumScreen theme={theme} />
            case "Permessi":
                return <PermessiScreen theme={theme} />
            case "Studente":
                return <StudenteScreen theme={theme} />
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
            style={[styles.safeArea, isDark ? styles.darkBg : styles.lightBg]}
        >
            <StatusBar
                barStyle={isDark ? "light-content" : "dark-content"}
                backgroundColor={isDark ? "#000000" : "#FFFFFF"}
            />

            <View style={styles.contentView}>
                {/* key: each tab change replays the entrance animation */}
                <FadeInView
                    key={currentTab}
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
            {isIOSWeb && <IOSInstallPrompt />}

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
    tabItem: { flex: 1, alignItems: "center" },
    tabPill: {
        paddingHorizontal: 14,
        paddingVertical: 4,
        borderRadius: 999,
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
const HAS_SAFE_AREA_NATIVE =
    TurboModuleRegistry.get("RNCSafeAreaContext") != null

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
