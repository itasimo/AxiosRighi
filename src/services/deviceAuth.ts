import { Platform } from "react-native"

/** La conferma con lo sblocco del telefono esiste solo su Android. */
export const canConfirmDeviceOwner = Platform.OS === "android"

/**
 * Schermata di sistema con impronta, PIN o sequenza: l'app riceve solo l'esito.
 * Senza un blocco schermo impostato Android conferma subito.
 */
export async function confirmDeviceOwner(
    title: string,
    description: string,
): Promise<boolean> {
    const IntentLauncher = await import("expo-intent-launcher")
    const { resultCode } = await IntentLauncher.startActivityAsync(
        "android.app.action.CONFIRM_DEVICE_CREDENTIAL",
        {
            extra: {
                "android.app.extra.TITLE": title,
                "android.app.extra.DESCRIPTION": description,
            },
        },
    )
    return resultCode === IntentLauncher.ResultCode.Success
}
