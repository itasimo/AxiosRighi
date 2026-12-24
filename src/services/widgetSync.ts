import { NativeModules, Platform } from "react-native"
import AsyncStorage from "@react-native-async-storage/async-storage"
import React from "react"
import QRCode from "qrcode"
import {
    getWidgetInfo,
    requestPinWidget,
    requestWidgetUpdate,
} from "react-native-android-widget"
import { ALL_SECTIONS } from "../constants/sections"
import {
    AndroidContentWidget,
    type WidgetTheme,
} from "../widgets/AndroidContentWidget"
import {
    createWidgetModel,
    readWidgetModel,
    writeWidgetTheme,
    WIDGET_LAST_PINNED_KEY,
    WIDGET_NAME,
    WIDGET_PENDING_PRESET_KEY,
    writeWidgetModel,
    type StoredAndroidWidgetModel,
} from "../widgets/widgetTaskHandler"
import {
    loadSectionItems,
    sectionCards,
    widgetPalette,
} from "../widgets/widgetData"

export interface AndroidWidgetConfiguration {
    sectionKey: string
    title: string
    content: string
    url: string
    intervalMinutes: number
}

const nativeWidgetBridge = NativeModules.AndroidWidgetBridge

export const ANDROID_WIDGET_PRESETS: AndroidWidgetConfiguration[] =
    ALL_SECTIONS.filter((section) => section.key !== "Settings").map(
        (section) => ({
            sectionKey: section.key,
            title: section.label,
            content: "",
            url: "",
            intervalMinutes: 30,
        }),
    )

export const WidgetSyncService = {
    isAvailable(): boolean {
        return (
            Platform.OS === "android" &&
            typeof nativeWidgetBridge?.getWidgetInstances === "function"
        )
    },

    async consumeLastPinnedWidget(): Promise<{
        id: number
        kind: "qr" | "content"
        sectionKey: string
        title: string
    } | null> {
        const packageWidgetResult = await AsyncStorage.getItem(
            WIDGET_LAST_PINNED_KEY,
        )
        if (packageWidgetResult) {
            await AsyncStorage.removeItem(WIDGET_LAST_PINNED_KEY)
            const parsed: unknown = JSON.parse(packageWidgetResult)
            if (
                typeof parsed !== "object" ||
                parsed === null ||
                !("id" in parsed) ||
                !("kind" in parsed) ||
                (parsed.kind !== "qr" && parsed.kind !== "content")
            ) {
                throw new Error(
                    "Android widget library returned an invalid placement result.",
                )
            }
            return parsed as {
                id: number
                kind: "qr" | "content"
                sectionKey: string
                title: string
            }
        }
        if (typeof nativeWidgetBridge?.consumeLastPinnedWidget !== "function")
            return null
        const raw = await nativeWidgetBridge.consumeLastPinnedWidget()
        if (!raw) return null
        const parsed: unknown = JSON.parse(raw)
        if (
            typeof parsed !== "object" ||
            parsed === null ||
            !("id" in parsed) ||
            !("kind" in parsed) ||
            (parsed.kind !== "qr" && parsed.kind !== "content")
        ) {
            throw new Error(
                "Android widget bridge returned an invalid placement result.",
            )
        }
        return parsed as {
            id: number
            kind: "qr" | "content"
            sectionKey: string
            title: string
        }
    },

    async requestPin(
        kind: "qr" | "content",
        configuration?: AndroidWidgetConfiguration,
    ): Promise<boolean> {
        if (!this.isAvailable()) return false
        if (kind === "content") {
            if (!configuration) {
                throw new Error("A content widget preset is required.")
            }
            await AsyncStorage.setItem(
                WIDGET_PENDING_PRESET_KEY,
                JSON.stringify({
                    preset: configuration,
                    createdAt: Date.now(),
                }),
            )
            try {
                return await requestPinWidget({ widgetName: WIDGET_NAME })
            } catch (error) {
                await AsyncStorage.removeItem(WIDGET_PENDING_PRESET_KEY)
                throw error
            }
        }
        return nativeWidgetBridge.requestWidgetPin(kind, "{}")
    },

    /** Al logout: QR e contenuti dell'account spariscono dai widget. */
    async clear(): Promise<void> {
        if (!this.isAvailable()) return
        for (const widget of await getWidgetInfo(WIDGET_NAME)) {
            const model = await readWidgetModel(widget.widgetId)
            if (!model) continue
            await writeWidgetModel(widget.widgetId, { ...model, cards: [] })
        }
        await this.syncWidgetData(null)
    },

    /** qrCodeData null: QR non disponibile, riquadro bianco. */
    async syncWidgetData(
        qrCodeData: string | null,
        theme: WidgetTheme = "dark",
    ): Promise<void> {
        if (!this.isAvailable()) return
        // Persist the theme so headless (background) widget updates created
        // or refreshed while the app is closed use the same theme.
        await writeWidgetTheme(theme)
        const modules = qrCodeData
            ? QRCode.create(qrCodeData, { errorCorrectionLevel: "L" }).modules
            : { size: 21, data: new Uint8Array(21 * 21) }
        const qrCodeMatrix = {
            size: modules.size,
            data: Array.from(modules.data),
        }
        await nativeWidgetBridge.setWidgetPayload(
            JSON.stringify({
                qrCodeData: qrCodeData ?? "",
                qrCodeMatrix,
                lastUpdated: Date.now(),
            }),
        )

        const widgets = await getWidgetInfo(WIDGET_NAME)
        const models = new Map<number, StoredAndroidWidgetModel>()
        const widgetsBySection = new Map<string, typeof widgets>()
        // Senza sessione restano com'erano (o vuoti, vedi clear).
        for (const widget of qrCodeData ? widgets : []) {
            const stored = await readWidgetModel(widget.widgetId)
            if (!stored) continue
            models.set(widget.widgetId, stored)
            const sectionWidgets = widgetsBySection.get(stored.sectionKey) ?? []
            sectionWidgets.push(widget)
            widgetsBySection.set(stored.sectionKey, sectionWidgets)
        }

        await Promise.all(
            Array.from(widgetsBySection.entries()).map(
                async ([sectionKey, sectionWidgets]) => {
                    try {
                        const data = await loadSectionItems(sectionKey)
                        const palette = widgetPalette(theme)
                        const cards = sectionCards(sectionKey, data, theme)
                        await Promise.all(
                            sectionWidgets.map(async (widget) => {
                                const model = models.get(widget.widgetId)
                                if (!model) return
                                model.theme = theme
                                model.backgroundColor = palette.background
                                model.textColor = palette.text
                                model.secondaryTextColor = palette.secondary
                                model.borderColor = palette.border
                                model.cards = cards
                                model.updatedAt = Date.now()
                                await writeWidgetModel(widget.widgetId, model)
                            }),
                        )
                    } catch (error) {
                        console.warn(
                            `Could not refresh ${sectionKey} widget data:`,
                            error,
                        )
                    }
                },
            ),
        )
        if (widgets.length) {
            await requestWidgetUpdate({
                widgetName: WIDGET_NAME,
                renderWidget: async (widgetInfo) => {
                    const model =
                        (await readWidgetModel(widgetInfo.widgetId)) ??
                        createWidgetModel(
                            {
                                sectionKey: "Compiti",
                                title: "Compiti",
                                content: "",
                                url: "",
                                intervalMinutes: 30,
                            },
                            undefined,
                            theme,
                        )
                    return React.createElement(AndroidContentWidget, { model })
                },
            })
        }
    },
}
