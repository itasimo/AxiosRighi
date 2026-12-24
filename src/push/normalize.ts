// Normalizzazione del payload push nel formato standard (specifica, par. 7).
//
// Regole:
//  - id: message id se presente, altrimenti hash stabile del payload;
//  - title/body: da notification se presente, altrimenti da data;
//  - data: solo valori stringa;
//  - appActions: parsato se JSON valido, altrimenti stringa;
//  - source: fcm o mcs.
import type { NormalizedNotification, PushSource } from "./types"
const isRecord = (v: unknown): v is Record<string, unknown> =>
    !!v && typeof v === "object" && !Array.isArray(v)
export const toStr = (v: unknown): string => {
    if (v === null || v === undefined) return ""
    if (typeof v === "string") return v
    if (typeof v === "number" || typeof v === "boolean") return String(v)
    try {
        return JSON.stringify(v)
    } catch {
        return String(v)
    }
}
const optString = (v: unknown): string | undefined => {
    if (v === null || v === undefined) return undefined
    const s = toStr(v)
    return s === "" ? undefined : s
}
/** FNV-1a 32 bit, stessa implementazione del modulo nativo. */
export function stableHash(input: string): string {
    let h = 0x811c9dc5
    for (let i = 0; i < input.length; i++) {
        h ^= input.charCodeAt(i)
        h = Math.imul(h, 0x01000193) >>> 0
    }
    return ("00000000" + (h >>> 0).toString(16)).slice(-8)
}
/** Chiavi ordinate + valori: base stabile per l'hash dell'id. */
export function payloadFingerprint(data: Record<string, string>): string {
    return Object.keys(data)
        .sort()
        .map((k) => k + "=" + data[k])
        .join("&")
}
function toStringMap(value: unknown): Record<string, string> {
    const out: Record<string, string> = {}
    if (!isRecord(value)) return out
    for (const key of Object.keys(value)) out[key] = toStr(value[key])
    return out
}

/**
Axios incapsula i dati nel campo "additionalData" (oggetto o stringa JSON).

Le sue chiavi vengono riportate in piatto dentro data.
*/
function mergeAdditional(out: Record<string, string>, value: unknown): void {
    if (value === null || value === undefined) return
    let obj: unknown = value
    if (typeof value === "string") {
        const s = value.trim()
        if (!s.startsWith("{")) return
        try {
            obj = JSON.parse(s)
        } catch {
            return
        }
    }
    if (!isRecord(obj)) return
    for (const key of Object.keys(obj)) out[key] = toStr(obj[key])
}

function collectData(root: Record<string, unknown>): Record<string, string> {
    const out: Record<string, string> = {}
    const data = isRecord(root.data) ? root.data : {}
    for (const key of Object.keys(data)) out[key] = toStr(data[key])
    mergeAdditional(out, root.additionalData)
    if (out.additionalData) mergeAdditional(out, out.additionalData)
    return out
}
function parseAppActions(value: unknown): unknown {
    if (value === null || value === undefined || value === "") return undefined
    if (typeof value !== "string") return value
    const s = value.trim()
    if (s.startsWith("{") || s.startsWith("[")) {
        try {
            return JSON.parse(s)
        } catch {
            return value
        }
    }
    return value
}

/**
Converte un payload grezzo (FCM/MCS) oppure un oggetto gia' normalizzato

dal modulo nativo nello stesso NormalizedNotification.
*/
export function normalizeNotification(
    raw: unknown,
    source: PushSource,
    receivedAt: number = Date.now(),
): NormalizedNotification {
    const root = isRecord(raw) ? raw : {}
    // Gia' normalizzata dal modulo nativo (evento AxiosPushNotification).
    if (
        typeof root.source === "string" &&
        typeof root.id === "string" &&
        typeof root.receivedAt === "number"
    ) {
        const data = toStringMap(root.data)
        return {
            id: root.id,
            title: toStr(root.title),
            body: toStr(root.body) || toStr(data.hidden_message),
            data,
            source: root.source === "mcs" ? "mcs" : "fcm",
            receivedAt: root.receivedAt,
            topic: optString(root.topic) ?? data.topic ?? undefined,
            customerId:
                optString(root.customerId) ?? data.customerId ?? undefined,
            userId: optString(root.userId) ?? data.userId ?? undefined,
            appActions: parseAppActions(
                root.appActions !== undefined
                    ? root.appActions
                    : data.appActions,
            ),
        }
    }
    const data = collectData(root)
    const notification = isRecord(root.notification) ? root.notification : {}
    const title = toStr(notification.title ?? root.title ?? data.title)
    const body =
        toStr(notification.body ?? root.body ?? data.body ?? data.message) ||
        toStr(data.hidden_message)
    const messageId =
        optString(root.messageId) ??
        optString(data["google.message_id"]) ??
        optString(data.messageId) ??
        optString(data.message_id)
    const id = messageId || stableHash(payloadFingerprint(data))
    return {
        id,
        title,
        body,
        data,
        source,
        receivedAt,
        topic: data.topic || undefined,
        customerId: data.customerId || undefined,
        userId: data.userId || undefined,
        appActions: parseAppActions(data.appActions),
        raw,
    }
}
