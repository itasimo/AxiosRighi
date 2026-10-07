import React, { useEffect, useState } from "react";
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
} from "react-native";
import { AuthScreen } from "./src/screens/AuthScreen";
import { HomeScreen } from "./src/screens/HomeScreen";
import { CompitiScreen } from "./src/screens/CompitiScreen";
import { VotiScreen } from "./src/screens/VotiScreen";
import { NoteScreen } from "./src/screens/NoteScreen";
import { AnnotazioniScreen } from "./src/screens/AnnotazioniScreen";
import { ComunicazioniScreen } from "./src/screens/ComunicazioniScreen";
import { DocumentiScreen } from "./src/screens/DocumentiScreen";
import { LibriScreen } from "./src/screens/LibriScreen";
import { PagoscuolaScreen } from "./src/screens/PagoscuolaScreen";
import { SettingsScreen } from "./src/screens/SettingsScreen";
import { AssenzeScreen } from "./src/screens/AssenzeScreen";
import { OrarioScreen } from "./src/screens/OrarioScreen";
import { TabelloneScreen } from "./src/screens/TabelloneScreen";
import { PermessiScreen } from "./src/screens/PermessiScreen";
import {
  PagellaScreen,
  ArgomentiScreen,
  CurriculumScreen,
  StudenteScreen,
} from "./src/screens/Stubs";
import { ApiService } from "./src/services/apiService";
import {
  SecureAuthService,
  DEFAULT_CODICE_FISCALE,
} from "./src/services/secureAuth";
import { StorageService } from "./src/services/storage";
import { VisualQRCode } from "./src/components/VisualQRCode";
import { SECTION_META, DEFAULT_SECTION_ORDER } from "./src/constants/sections";
import { getColors, setAccentColor } from "./src/constants/colors";
import { isAndroidNative, isIOSWeb } from "./src/utils/platformEnv";
import { checkForUpdate, type UpdateInfo } from "./src/services/updateChecker";
import { AndroidUpdateModal } from "./src/components/AndroidUpdateModal";
import { IOSInstallPrompt } from "./src/components/IOSInstallPrompt";

type Tab = string;

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [userSettings, setUserSettings] = useState<any>({
    showTabLabels: true,
  });
  const [currentTab, setCurrentTab] = useState<Tab>("Home");
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [showQrModal, setShowQrModal] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<UpdateInfo | null>(
    null,
  );
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [qrValue, setQrValue] = useState<string>(
    "AXIOS-SECURE-STUDENT-PASS-2026",
  );

  const refreshSettings = async () => {
    const settings = await StorageService.getUserSettings();
    setUserSettings(settings);
    applySettings(settings);
  };

  const applySettings = (settings: any) => {
    setAccentColor(settings?.accentColor ?? null);
    if (settings?.activeTheme === "dark" || settings?.activeTheme === "light") {
      setTheme(settings.activeTheme);
    }
  };

  useEffect(() => {
    (async () => {
      try {
        const settings = await StorageService.getUserSettings();
        setUserSettings(settings);
        applySettings(settings);
        if (settings.defaultLandingTab)
          setCurrentTab(settings.defaultLandingTab as Tab);

        const creds = await SecureAuthService.getCredentials();
        if (creds.username && creds.password) {
          await ApiService.login(
            DEFAULT_CODICE_FISCALE,
            creds.username,
            creds.password,
          );
          if (ApiService.isLoggedIn()) {
            setIsAuthenticated(true);
            const realQr = ApiService.getQRCode();
            if (realQr) setQrValue(realQr);
          }
        }
      } catch (e) {
        console.warn("Auto-login check failed:", e);
      } finally {
        setIsCheckingAuth(false);
      }
    })();
  }, []);

  // Android standalone auto-update check. Fully bypassed on Expo Go & Web.
  useEffect(() => {
    if (!isAndroidNative) return;
    let cancelled = false;
    (async () => {
      try {
        const info = await checkForUpdate();
        if (!cancelled && info?.hasUpdate) setAvailableUpdate(info);
      } catch (e) {
        console.warn("Update check failed:", e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleTheme = async () => {
    const newTheme = theme === "dark" ? "light" : "dark";
    setTheme(newTheme);
    await StorageService.saveUserSettings({ activeTheme: newTheme });
  };

  if (isCheckingAuth) return null;

  if (!isAuthenticated) {
    return (
      <SafeAreaView
        style={[
          styles.safeArea,
          theme === "light" ? styles.lightBg : styles.darkBg,
        ]}
      >
        <StatusBar
          barStyle={theme === "light" ? "dark-content" : "light-content"}
          backgroundColor={theme === "light" ? "#FFFFFF" : "#000000"}
        />
        <AuthScreen
          onLoginSuccess={async () => {
            setIsAuthenticated(true);
            const realQr = ApiService.getQRCode();
            if (realQr) setQrValue(realQr);
          }}
          theme={theme}
        />
      </SafeAreaView>
    );
  }

  const isDark = theme === "dark";
  const colors = getColors(theme);

  const isSectionVisible = (key: string) =>
    userSettings?.visibleModules?.[key] !== false;

  const navigateTo = (tab: Tab) => {
    if (isSectionVisible(tab)) setCurrentTab(tab);
  };

  const renderScreen = () => {
    switch (currentTab) {
      case "Home":
        return <HomeScreen theme={theme} onNavigate={navigateTo} />;
      case "Compiti":
        return <CompitiScreen theme={theme} />;
      case "Voti":
        return <VotiScreen theme={theme} />;
      case "Note":
        return <NoteScreen theme={theme} />;
      case "Annotazioni":
        return <AnnotazioniScreen theme={theme} />;
      case "Comunicazioni":
        return <ComunicazioniScreen theme={theme} />;
      case "Documenti":
        return <DocumentiScreen theme={theme} />;
      case "Libri":
        return <LibriScreen theme={theme} />;
      case "Pagoscuola":
        return <PagoscuolaScreen theme={theme} />;
      case "Settings":
        return (
          <SettingsScreen
            theme={theme}
            onToggleTheme={toggleTheme}
            onLogout={() => setIsAuthenticated(false)}
            onUpdateSettings={refreshSettings}
          />
        );
      case "Assenze":
        return <AssenzeScreen theme={theme} />;
      case "Orario":
        return <OrarioScreen theme={theme} />;
      case "Tabellone":
        return <TabelloneScreen theme={theme} />;

      case "Pagella":
        return <PagellaScreen />;
      case "Argomenti":
        return <ArgomentiScreen />;
      case "Curriculum":
        return <CurriculumScreen />;
      case "Permessi":
        return <PermessiScreen />;
      case "Studente":
        return <StudenteScreen />;
      default:
        return <HomeScreen theme={theme} onNavigate={navigateTo} />;
    }
  };

  const visibleSectionOrder = (
    userSettings?.sectionOrder || DEFAULT_SECTION_ORDER
  ).filter(isSectionVisible);
  const qrFabVisible = userSettings?.showQrFab !== false;
  const barSlots = qrFabVisible ? 3 : 4;
  const bottomBarTabs = visibleSectionOrder.slice(0, barSlots);
  const altroTabs = visibleSectionOrder.slice(barSlots);
  const leftBarTabs = qrFabVisible
    ? bottomBarTabs.slice(0, 2)
    : bottomBarTabs.slice(0, 3);
  const rightBarTabs = qrFabVisible
    ? bottomBarTabs.slice(2)
    : bottomBarTabs.slice(3);

  const renderTabButton = (tabKey: string) => {
    const meta = SECTION_META[tabKey] || { icon: "📌", label: tabKey };
    const isActive = currentTab === tabKey;
    return (
      <TouchableOpacity
        key={tabKey}
        style={styles.tabItem}
        onPress={() => setCurrentTab(tabKey)}
      >
        <Text style={styles.tabIcon}>{meta.icon}</Text>
        {userSettings?.showTabLabels !== false && (
          <Text
            style={[
              styles.tabLabel,
              isActive && { color: colors.tabActive, fontWeight: "bold" },
            ]}
            numberOfLines={1}
          >
            {meta.label}
          </Text>
        )}
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, isDark ? styles.darkBg : styles.lightBg]}
    >
      <StatusBar
        barStyle={isDark ? "light-content" : "dark-content"}
        backgroundColor={isDark ? "#000000" : "#FFFFFF"}
      />

      <View style={styles.contentView}>{renderScreen()}</View>

      {/* Bottom Bar with Center QR FAB */}
      <View
        style={[
          styles.tabBar,
          {
            backgroundColor: colors.tabBar,
            borderTopColor: colors.tabBarBorder,
          },
        ]}
      >
        {leftBarTabs.map(renderTabButton)}

        {qrFabVisible && (
          <TouchableOpacity
            style={[styles.qrFabButton, { backgroundColor: colors.accent }]}
            onPress={() => setShowQrModal(true)}
          >
            <Text style={styles.qrFabIcon}>🪪</Text>
          </TouchableOpacity>
        )}

        {rightBarTabs.map(renderTabButton)}

        <TouchableOpacity
          style={styles.tabItem}
          onPress={() => setShowMoreMenu(true)}
        >
          <Text style={styles.tabIcon}>📂</Text>
          {userSettings?.showTabLabels !== false && (
            <Text style={styles.tabLabel}>Altro</Text>
          )}
        </TouchableOpacity>
      </View>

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
                  icon: "📌",
                  label: tabKey,
                };
                const isActive = currentTab === tabKey;
                return (
                  <TouchableOpacity
                    key={tabKey}
                    style={[
                      styles.menuItem,
                      { borderBottomColor: isDark ? "#222" : "#E5E7EB" },
                    ]}
                    onPress={() => {
                      setCurrentTab(tabKey);
                      setShowMoreMenu(false);
                    }}
                  >
                    <Text style={styles.menuItemIcon}>{meta.icon}</Text>
                    <Text
                      style={[
                        styles.menuItemText,
                        isDark ? styles.textLight : styles.textDark,
                        isActive && { color: colors.tint },
                      ]}
                    >
                      {meta.label}
                    </Text>
                  </TouchableOpacity>
                );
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

      {/* Android standalone auto-updater (no-op on Expo Go / iOS / Web) /}
 <AndroidUpdateModal
 visible={!!availableUpdate}
 update={availableUpdate}
 theme={theme}
 onDismiss={() => setAvailableUpdate(null)}
 />

 {/ iOS Safari "Add to Home Screen" hint (renders only on iOS Web) */}
      {isIOSWeb && <IOSInstallPrompt />}
    </SafeAreaView>
  );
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
  tabIcon: { fontSize: 20 },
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
});
