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
import { ApiService } from "./apiService"
import { TabelloneService } from "./tabelloneService"
import {
    AndroidContentWidget,
    type AndroidWidgetCardModel,
} from "../widgets/AndroidContentWidget"
import type { UniversalCardData } from "../components/UniversalCard"
import {
    createWidgetModel,
    readWidgetModel,
    WIDGET_LAST_PINNED_KEY,
    WIDGET_NAME,
    WIDGET_PENDING_PRESET_KEY,
    writeWidgetModel,
    type StoredAndroidWidgetModel,
} from "../widgets/widgetTaskHandler"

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

function itemToText(value: unknown): string {
    if (value === null || value === undefined) return ""
    if (typeof value !== "object") return String(value)
    if (Array.isArray(value)) {
        return value.map(itemToText).filter(Boolean).join(" · ")
    }
    const record = value as Record<string, unknown>
    const preferredKeys = [
        "materia",
        "titolo",
        "title",
        "nome",
        "descrizione",
        "description",
        "compito",
        "argomento",
        "nota",
        "data",
        "perGiorno",
        "voto",
        "stato",
    ]
    const preferred = preferredKeys
        .filter((key) => record[key] !== undefined && record[key] !== null)
        .map((key) => itemToText(record[key]))
    if (preferred.length) return [...new Set(preferred)].join(" · ")
    return Object.entries(record)
        .filter(([, field]) => typeof field !== "object" && field != null)
        .map(([key, field]) => `${key}: ${String(field)}`)
        .join(" · ")
}

async function loadSectionItems(sectionKey: string): Promise<unknown> {
    switch (sectionKey) {
        case "Compiti":
            return ApiService.getCompiti()
        case "Verifiche":
            return ApiService.getVerifiche()
        case "Voti":
            return ApiService.getVoti()
        case "Comunicazioni":
            return ApiService.getComunicazioniMobile()
        case "Assenze":
            return ApiService.getAssenze()
        case "Note":
            return ApiService.getNote()
        case "Annotazioni":
            return ApiService.getAnnotazioni()
        case "Argomenti":
            return ApiService.getInstance().get("argomenti")
        case "Curriculum":
            return ApiService.getInstance().get("curriculum")
        case "Pagella":
            return ApiService.getInstance().get("pagella")
        case "Studente":
            return ApiService.getInstance().get("studente")
        case "Orario":
            return ApiService.getOrario()
        case "Permessi":
            return ApiService.getPermessi()
        case "Documenti":
            return ApiService.getDocumenti()
        case "Libri":
            return ApiService.getLibri()
        case "Pagoscuola":
            return ApiService.getPagoscuola()
        case "Tabellone":
            return TabelloneService.fetchTabellone()
        case "Home":
            return ApiService.getTimelineForDates([new Date()])
        default:
            return ApiService.getInstance().get(sectionKey.toLowerCase())
    }
}

function fieldText(record: Record<string, unknown>, ...keys: string[]): string {
    for (const key of keys) {
        const value = record[key]
        if (
            value === null ||
            value === undefined ||
            typeof value === "object"
        ) {
            continue
        }
        const text = String(value).trim()
        if (text) return text
    }
    return ""
}

function sectionAccent(
    sectionKey: string,
): AndroidWidgetCardModel["accentColor"] {
    switch (sectionKey) {
        case "Compiti":
        case "Verifiche":
            return "#38BDF8"
        case "Voti":
            return "#10B981"
        case "Comunicazioni":
            return "#A78BFA"
        case "Assenze":
            return "#F59E0B"
        case "Note":
            return "#EF4444"
        case "Annotazioni":
            return "#F97316"
        default:
            return "#38BDF8"
    }
}

function mapSectionCard(
    sectionKey: string,
    value: unknown,
): AndroidWidgetCardModel {
    const record =
        typeof value === "object" && value !== null && !Array.isArray(value)
            ? (value as Record<string, unknown>)
            : {}
    const accentColor = sectionAccent(sectionKey)
    const common: Pick<UniversalCardData, "subject" | "date" | "content"> = {
        subject:
            fieldText(record, "materia", "subject", "mittente", "nome") ||
            ALL_SECTIONS.find((section) => section.key === sectionKey)?.label ||
            sectionKey,
        date: fieldText(
            record,
            "perGiorno",
            "data",
            "date",
            "dataPubblicazione",
        ),
        content: itemToText(value),
    }

    switch (sectionKey) {
        case "Compiti":
        case "Verifiche": {
            const verifica = fieldText(record, "verifica")
            return {
                ...common,
                title: verifica ? "VERIFICA: " + verifica : undefined,

                content:
                    fieldText(
                        record,
                        "compito",
                        "descrizione",
                        "note",
                        "argomento",
                    ) || common.content,
                ...(verifica
                    ? {
                          badgeText: "VERIFICA",
                          badgeColor: "#7F1D1D",
                          badgeTextColor: "#FCA5A5",
                      }
                    : {}),
                accentColor,
                backgroundColor: "#121A29",
                textColor: "#F8FAFC",
                secondaryTextColor: "#94A3B8",
                borderColor: "#334155",
            }
        }
        case "Voti": {
            const voto = fieldText(record, "voto")
            const numericVote = Number(voto.replace(",", "."))
            const badgeColor =
                Number.isFinite(numericVote) && numericVote < 6
                    ? "#7F1D1D"
                    : "#064E3B"
            return {
                ...common,
                title: voto
                    ? `${fieldText(record, "tipo") || "Voto"}: ${voto}`
                    : fieldText(record, "titolo", "title"),
                content:
                    fieldText(record, "argomento", "descrizione", "commento") ||
                    common.content,
                ...(voto
                    ? {
                          badgeText: voto,
                          badgeColor,
                          badgeTextColor: "#FFFFFF",
                      }
                    : {}),
                accentColor,
                backgroundColor: "#121A29",
                textColor: "#F8FAFC",
                secondaryTextColor: "#94A3B8",
                borderColor: "#334155",
            }
        }
        case "Comunicazioni":
            return {
                ...common,
                subject:
                    fieldText(record, "mittente", "destinatario", "tipo") ||
                    "Comunicazione",
                title:
                    fieldText(record, "oggetto", "titolo", "title") ||
                    common.subject,
                content:
                    fieldText(record, "testo", "descrizione", "messaggio") ||
                    common.content,
                accentColor,
                backgroundColor: "#121A29",
                textColor: "#F8FAFC",
                secondaryTextColor: "#94A3B8",
                borderColor: "#334155",
            }
        default:
            return {
                ...common,
                title: fieldText(record, "titolo", "title", "argomento"),
                accentColor,
                backgroundColor: "#121A29",
                textColor: "#F8FAFC",
                secondaryTextColor: "#94A3B8",
                borderColor: "#334155",
            }
    }
}

function sectionCards(
    sectionKey: string,
    value: unknown,
): AndroidWidgetCardModel[] {
    const rawItems = Array.isArray(value)
        ? value
        : typeof value === "object" && value !== null
          ? [value]
          : [value]
    return rawItems
        .map((item) => mapSectionCard(sectionKey, item))
        .filter((card) => card.content || card.title || card.badgeText)
        .slice(0, 30)
}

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

    async syncWidgetData(qrCodeData: string): Promise<void> {
        if (!this.isAvailable()) return
        const qrCode = QRCode.create(
            qrCodeData || "AXIOS-SECURE-STUDENT-PASS-2026",
            { errorCorrectionLevel: "L" },
        )
        const qrCodeMatrix = {
            size: qrCode.modules.size,
            data: Array.from(qrCode.modules.data),
        }
        await nativeWidgetBridge.setWidgetPayload(
            JSON.stringify({
                qrCodeData,
                qrCodeMatrix,
                lastUpdated: Date.now(),
            }),
        )

        const widgets = await getWidgetInfo(WIDGET_NAME)
        const models = new Map<number, StoredAndroidWidgetModel>()
        const widgetsBySection = new Map<string, typeof widgets>()
        for (const widget of widgets) {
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
                        const cards = sectionCards(sectionKey, data)
                        await Promise.all(
                            sectionWidgets.map(async (widget) => {
                                const model = models.get(widget.widgetId)
                                if (!model) return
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
                        createWidgetModel({
                            sectionKey: "Compiti",
                            title: "Compiti",
                            content: "",
                            url: "",
                            intervalMinutes: 30,
                        })
                    return React.createElement(AndroidContentWidget, { model })
                },
            })
        }
    },
}
