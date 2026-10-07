// platformEnv.ts - execution-context guard for the DUAL-TARGET architecture.
// Targets:
// Android standalone APK -> isAndroidNative
// iOS PWA (Safari) -> isIOSWeb
// Expo Go / local dev -> isExpoGo (no native update flow)
// Import-safe on every platform: reads metadata and platform flags only,
// never imports native-only modules (expo-intent-launcher / expo-file-system).
import { Platform } from "react-native";
import Constants from "expo-constants";

const ANY_CONSTANTS = Constants as any;

function resolveAppOwnership(): string | null {
 if (ANY_CONSTANTS && typeof ANY_CONSTANTS.appOwnership === "string") {
 return ANY_CONSTANTS.appOwnership;
 }
 const ee = ANY_CONSTANTS?.executionEnvironment;
 if (ee === "storeClient") return "expo";
 if (ee === "standalone" || ee === "bare") return "standalone";
 return null;
}

const appOwnership = resolveAppOwnership();

// Running inside the Expo Go client.
export const isExpoGo: boolean = appOwnership === "expo";

// Android standalone (APK) - the only target that runs the updater.
export const isAndroidNative: boolean =
 Platform.OS === "android" && !isExpoGo;

// iOS standalone native build.
export const isIOSNative: boolean = Platform.OS === "ios" && !isExpoGo;

// Web app (covers the iOS Safari PWA target).
export const isIOSWeb: boolean = Platform.OS === "web";

// Generic web flag (alias).
export const isWeb: boolean = Platform.OS === "web";

// Development flag, built from char codes to avoid markdown-mangled DEV.
const UND = String.fromCharCode(95, 95);
const DEV_KEY = UND + "DEV" + UND;
const GLOBAL_OBJ: any =
 typeof globalThis !== "undefined" ? (globalThis as any) : {};
export const isDev: boolean = !!GLOBAL_OBJ[DEV_KEY];

export const platformEnv = {
 isExpoGo,
 isAndroidNative,
 isIOSNative,
 isIOSWeb,
 isWeb,
 isDev,
 platformOS: Platform.OS,
 appOwnership,
};

export default platformEnv;
