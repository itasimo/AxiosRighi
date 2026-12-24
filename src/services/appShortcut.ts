import { testi } from "../testi"
import { NativeModules, Platform } from "react-native"
import { DEFAULT_APP_NAME, findAppIcon } from "../constants/appIdentity"

// Scorciatoie sulla Home con nome e icona scelti dall utente.
// L icona e il nome dell app installata restano fissi (Android non
// permette di cambiarli a runtime); la scorciatoia apre la stessa app.
// Native side: android/app/src/main/java/com/axios/righi/appicon/AppIconModule.kt

export const CUSTOM_ICON_KEY = "custom"

interface AppIconNative {
    canPinShortcut(): Promise<boolean>
    pinShortcut(
        id: string,
        label: string,
        imagePath: string,
        fullBleed: boolean,
    ): Promise<boolean>
    repair(): Promise<void>
}

const native: AppIconNative | null =
    Platform.OS === "android" ? (NativeModules.AxiosAppIcon ?? null) : null

const hash = (value: string) => {
    let h = 0
    for (const ch of value) h = (h * 31 + ch.charCodeAt(0)) | 0
    return (h >>> 0).toString(36)
}

async function bundledImagePath(module: number): Promise<string> {
    const { Asset } = await import("expo-asset")
    const asset = Asset.fromModule(module)
    await asset.downloadAsync()
    const uri = asset.localUri || asset.uri
    if (!uri) throw new Error(testi.appShortcut.immagineNonDisponibile)
    return uri
}

export const AppShortcutService = {
    isAvailable(): boolean {
        return native !== null
    },

    displayName(name?: string | null): string {
        const trimmed = String(name ?? "").trim()
        return trimmed || DEFAULT_APP_NAME
    },

    /**
     * Lets the user pick an image from the gallery (square crop) and
     * copies it into the app's documents, so the choice survives restarts.
     * Returns the saved file uri, or null if the user cancelled.
     */
    async pickCustomImage(): Promise<string | null> {
        const ImagePicker = await import("expo-image-picker")
        const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ["images"],
            allowsEditing: true,
            aspect: [1, 1],
            quality: 0.9,
        })
        if (result.canceled || !result.assets?.[0]?.uri) return null
        const FileSystem = await import("expo-file-system/legacy")
        const target =
            FileSystem.documentDirectory +
            "shortcut-icon-" +
            Date.now() +
            ".jpg"
        await FileSystem.copyAsync({ from: result.assets[0].uri, to: target })
        return target
    },

    /**
     * Asks the launcher to add a shortcut. iconKey: a catalog key,
     * CUSTOM_ICON_KEY (uses customUri) or null (original app icon).
     * Each icon+name pair is a separate shortcut.
     */
    async pin(
        iconKey: string | null,
        name: string,
        customUri?: string | null,
    ): Promise<boolean> {
        if (!native)
            throw new Error(testi.appShortcut.disponibileSoloNellAppAndroid)
        if (!(await native.canPinShortcut()))
            throw new Error(testi.appShortcut.questoTelefonoNonPermetteDi)

        const label = this.displayName(name)
        let path: string
        let fullBleed = true
        if (iconKey === CUSTOM_ICON_KEY) {
            if (!customUri)
                throw new Error(testi.appShortcut.caricaPrimaUnImmagine)
            path = customUri
            fullBleed = false // foto: rimpicciolita per non essere tagliata
        } else {
            const option = findAppIcon(iconKey)
            path = await bundledImagePath(
                option ? option.image : require("../../assets/icon.png"),
            )
        }
        const id =
            "shortcut_" + (iconKey || "default") + "_" + hash(label + path)
        return native.pinShortcut(id, label, path, fullBleed)
    },

    /** Called at startup: fixes states left by older builds. */
    async repair(): Promise<void> {
        try {
            await native?.repair()
        } catch {
            // best effort
        }
    },
}
