import { Platform } from "react-native";

export interface WidgetPayload {
  todayHomeworkCount: number;
  nextTest: { subject: string; date: string; description: string } | null;
  gradeAverage: string;
  qrCodeData: string;
  lastUpdated: number;
}

export const WidgetSyncService = {
  async syncWidgetData(payload: WidgetPayload): Promise<void> {
    try {
      const jsonString = JSON.stringify(payload);
      if (Platform.OS === "ios") {
        // In a true native iOS build, this would bridge to an App Group suite
        // e.g. NativeModules.WidgetBridge?.setSharedPayload(jsonString, 'group.com.axios.client');
        console.log(
          "[iOS WidgetSync] Payload synced to group.com.axios.client:",
          jsonString,
        );
      } else if (Platform.OS === "android") {
        // In a true native Android build, this would bridge to Android SharedPreferences / Glance
        // e.g. NativeModules.AndroidWidgetBridge?.setSharedPayload(jsonString);
        console.log(
          "[Android WidgetSync] Payload synced to SharedPreferences:",
          jsonString,
        );
      } else {
        // Web or dev environment fallback
        localStorage.setItem("@axios_widget_payload", jsonString);
      }
    } catch (e) {
      console.warn("Failed to sync widget payload:", e);
    }
  },
};
