import AsyncStorage from "@react-native-async-storage/async-storage"
import React from "react"
import type { WidgetTaskHandlerProps } from "react-native-android-widget"
import { ALL_SECTIONS } from "../constants/sections"
import { ApiService } from "../services/apiService"
import {
    SecureAuthService,
    DEFAULT_CODICE_FISCALE,
} from "../services/secureAuth"
import {
    AndroidContentWidget,
    type AndroidWidgetModel,
    type AndroidWidgetCardModel,
} from "./AndroidContentWidget"
import {
    loadSectionItems,
    sectionAccent,
    sectionCards,
} from "./widgetData"

export const WIDGET_NAME = "AxiosContent"
export const WIDGET_MODELS_KEY = "axios_widget_models"
export const WIDGET_PENDING_PRESET_KEY = "axios_widget_pending_preset"
export const WIDGET_LAST_PINNED_KEY = "axios_widget_last_pinned"

export interface AndroidWidgetPreset {
    sectionKey: string
    title: string
    content: string
    url: string
    intervalMinutes: number
}

export interface StoredAndroidWidgetModel extends AndroidWidgetModel {
    url: string
    intervalMinutes: number
}


function sectionStyle(sectionKey: string): AndroidWidgetModel["style"] {
    switch (sectionKey) {
        case "Compiti":
        case "Verifiche":
            return "assignments"
        case "Voti":
            return "grades"
        case "Comunicazioni":
            return "announcements"
        default:
            return "default"
    }
}

export function createWidgetModel(
    preset: AndroidWidgetPreset,
    cards?: AndroidWidgetCardModel[],
): StoredAndroidWidgetModel {
    const section = ALL_SECTIONS.find(({ key }) => key === preset.sectionKey)
    const accentColor = sectionAccent(preset.sectionKey)
    const model: StoredAndroidWidgetModel = {
        sectionKey: preset.sectionKey,
        title: preset.title || section?.label || preset.sectionKey,
        icon: section?.icon || "",


        style: sectionStyle(preset.sectionKey),
        accentColor,
        backgroundColor: "#121A29",
        textColor: "#F8FAFC",
        secondaryTextColor: "#94A3B8",
        borderColor: "#334155",
        cards: cards ?? [],
        updatedAt: Date.now(),
        url: preset.url,
        intervalMinutes: preset.intervalMinutes,
    }
    if (model.cards.length === 0) {
        model.cards.push({
            subject: model.title,
            date: "",
            content: "Caricamento contenuti...",
            accentColor,
            backgroundColor: model.backgroundColor,
            textColor: model.textColor,
            secondaryTextColor: model.secondaryTextColor,
            borderColor: model.borderColor,
        })
    }
    return model
}

async function readWidgetModels(): Promise<
    Record<string, StoredAndroidWidgetModel>
> {
    const raw = await AsyncStorage.getItem(WIDGET_MODELS_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (
        typeof parsed !== "object" ||
        parsed === null ||
        Array.isArray(parsed)
    ) {
        return {}
    }

    const stored = parsed as Record<string, unknown>
    const models: Record<string, StoredAndroidWidgetModel> = {}
    for (const [id, value] of Object.entries(stored)) {
        if (
            typeof value !== "object" ||
            value === null ||
            Array.isArray(value)
        ) {
            continue
        }
        const legacy = value as Record<string, unknown>
        const sectionKey =
            typeof legacy.sectionKey === "string"
                ? legacy.sectionKey
                : "Compiti"
        const title =
            typeof legacy.title === "string" ? legacy.title : sectionKey
        const preset: AndroidWidgetPreset = {
            sectionKey,
            title,
            content: "",
            url: typeof legacy.url === "string" ? legacy.url : "",
            intervalMinutes:
                typeof legacy.intervalMinutes === "number"
                    ? legacy.intervalMinutes
                    : 30,
        }
        const storedCards = Array.isArray(legacy.cards)
            ? legacy.cards.filter(
                  (card): card is AndroidWidgetCardModel =>
                      typeof card === "object" &&
                      card !== null &&
                      typeof (card as Record<string, unknown>).content ===
                          "string",
              )
            : []
        const cards: AndroidWidgetCardModel[] =
            storedCards.length > 0
                ? storedCards
                : Array.isArray(legacy.items)
                  ? legacy.items
                        .filter(
                            (item): item is string => typeof item === "string",
                        )
                        .map((content) => ({
                            subject: title,
                            date: "",
                            content,
                            accentColor: sectionAccent(sectionKey),
                            backgroundColor: "#121A29",
                            textColor: "#F8FAFC",
                            secondaryTextColor: "#94A3B8",
                            borderColor: "#334155",
                        }))
                  : []
        const model = createWidgetModel(preset, cards)
        if (typeof legacy.updatedAt === "number")
            model.updatedAt = legacy.updatedAt
        models[id] = model
    }
    return models
}

export async function readWidgetModel(
    widgetId: number,
): Promise<StoredAndroidWidgetModel | null> {
    const models = await readWidgetModels()
    return models[String(widgetId)] ?? null
}

export async function writeWidgetModel(
    widgetId: number,
    model: StoredAndroidWidgetModel,
): Promise<void> {
    const models = await readWidgetModels()
    models[String(widgetId)] = model
    await AsyncStorage.setItem(WIDGET_MODELS_KEY, JSON.stringify(models))
}

let widgetLoginAttempted = false

// Ensures the shared ApiService instance is authenticated, restoring the
// session from stored credentials when the app process is not running
// (headless widget update).
async function ensureWidgetLoggedIn(): Promise<boolean> {
    if (ApiService.isLoggedIn()) return true
    if (widgetLoginAttempted) return ApiService.isLoggedIn()
    widgetLoginAttempted = true
    try {
        const creds = await SecureAuthService.getCredentials()
        if (creds.username && creds.password) {
            await ApiService.login(
                DEFAULT_CODICE_FISCALE,
                creds.username,
                creds.password,
            )
        }
    } catch (error) {
        console.warn("Widget auto-login failed:", error)
    }
    return ApiService.isLoggedIn()
}

// Fetch fresh data for a widget section and update its stored model.
async function refreshWidgetData(
    model: StoredAndroidWidgetModel,
): Promise<StoredAndroidWidgetModel> {
    try {
        const loggedIn = await ensureWidgetLoggedIn()
        if (!loggedIn) return model
        const data = await loadSectionItems(model.sectionKey)
        const cards = sectionCards(model.sectionKey, data)
        if (cards.length > 0) {
            model.cards = cards
            model.updatedAt = Date.now()
        }
    } catch (error) {
        console.warn(
            "Widget data refresh failed for " + model.sectionKey + ":",
            error,
        )
    }
    return model
}
export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
    const { widgetId, widgetName } = props.widgetInfo
    if (widgetName !== WIDGET_NAME) return

    const models = await readWidgetModels()
    if (props.widgetAction === "WIDGET_DELETED") {
        delete models[String(widgetId)]
        await AsyncStorage.setItem(WIDGET_MODELS_KEY, JSON.stringify(models))
        return
    }

    let model = models[String(widgetId)]
    if (props.widgetAction === "WIDGET_ADDED") {
        const pendingRaw = await AsyncStorage.getItem(WIDGET_PENDING_PRESET_KEY)
        const pending = pendingRaw ? JSON.parse(pendingRaw) : null
        const preset: AndroidWidgetPreset =
            pending &&
            typeof pending.createdAt === "number" &&
            Date.now() - pending.createdAt < 24 * 60 * 60 * 1000
                ? pending.preset
                : {
                      sectionKey: "Compiti",
                      title: "Compiti",
                      content: "",
                      url: "",
                      intervalMinutes: 30,
                  }
        model = createWidgetModel(preset)
        models[String(widgetId)] = model
        await AsyncStorage.setItem(WIDGET_MODELS_KEY, JSON.stringify(models))
        if (pending) await AsyncStorage.removeItem(WIDGET_PENDING_PRESET_KEY)
        await AsyncStorage.setItem(
            WIDGET_LAST_PINNED_KEY,
            JSON.stringify({
                id: widgetId,
                kind: "content",
                sectionKey: model.sectionKey,
                title: model.title,
            }),
        )
    }

    if (!model) {
        model = createWidgetModel({
            sectionKey: "Compiti",
            title: "Compiti",
            content: "",
            url: "",
            intervalMinutes: 30,
        })
    }

    // Refresh contents from the network so the widget stays up to date even
    // when the app is not opened (periodic update / manual refresh).
    const action = props.widgetAction
    if (
        action === "WIDGET_ADDED" ||
        action === "WIDGET_UPDATE" ||
        action === "WIDGET_RESIZED"
    ) {
        model = await refreshWidgetData(model)
        models[String(widgetId)] = model
        await AsyncStorage.setItem(WIDGET_MODELS_KEY, JSON.stringify(models))
    }

    props.renderWidget(<AndroidContentWidget model={model} />)
}
