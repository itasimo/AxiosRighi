import { Linking, Platform } from "react-native"

const GMAIL_WEB = "https://mail.google.com/mail/"

/** Apre l'app di posta (Android) o Gmail nel browser. */
export async function openMail() {
    if (Platform.OS === "android") {
        try {
            const IntentLauncher = await import("expo-intent-launcher")
            // Senza await: si conclude solo quando l'utente torna nell'app.
            await Promise.race([
                IntentLauncher.startActivityAsync(
                    "android.intent.action.MAIN",
                    {
                        category: "android.intent.category.APP_EMAIL",
                        flags: 0x10000000, // FLAG_ACTIVITY_NEW_TASK
                    },
                ),
                new Promise((resolve) => setTimeout(resolve, 1500)),
            ])
            return
        } catch {
            // Nessuna app di posta: si passa dal browser.
        }
    }
    await Linking.openURL(GMAIL_WEB)
}
