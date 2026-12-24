// Diagnostics: an in-memory log of what the app does (navigation, settings,
// every network request with timing and a redacted preview of request and
// response) that is saved as an error report ONLY when an error happens.
//
// Reports stay on the phone for at most 7 days. If the user agrees (or has
// chosen "invia sempre") they are sent to the log Worker, which files them
// as issues in a private GitHub repo. Failed sends are retried with backoff.
import AsyncStorage from "@react-native-async-storage/async-storage"
import Constants from "expo-constants"
import {
    isAxiosError,
    isExpectedRefusal,
    isNetworkError,
} from "../utils/errors"
import { AppState, Dimensions, NativeModules, Platform } from "react-native"

// ---------------------------------------------------------------- config

const extra = ((Constants.expoConfig || {}).extra || {}) as any
const REPORT_URL = String(extra.logReportUrl || "").replace(/\/+$/, "")
const REPORT_KEY = String(extra.logReportKey || "")

const INDEX_KEY = "@axios_error_reports"
const REPORT_PREFIX = "@axios_error_report:"
const AUTOSEND_KEY = "@axios_error_autosend"

/**
 * Build development (APK con canale development, BuildConfig.VERBOSE_LOG):
 * logging completo, senza oscuramento tranne le password, e invio
 * automatico periodico. Usata solo da chi ha dato il consenso esplicito.
 */
export const VERBOSE =
    Platform.OS === "android" && NativeModules.AxiosPush?.verbose === true

const MAX_BREADCRUMBS = VERBOSE ? 5000 : 400
const MAX_ENTRY_CHARS = VERBOSE ? 60_000 : 4000
/** Estratti di richieste/risposte di rete. */
const NET_PREVIEW_CHARS = VERBOSE ? 60_000 : 1500
// Il worker gratuito ha 10 ms di calcolo per richiesta, e sul web tutta
// l'app ha circa 5 MB di spazio: log piu' grandi si perderebbero.
const MAX_REPORT_CHARS = VERBOSE ? 900_000 : 200_000
const MAX_REPORTS = Platform.OS === "web" ? 5 : 20
const KEEP_MS = 7 * 24 * 60 * 60 * 1000
/** Same error again within this window: log it, but don't ask twice. */
const PROMPT_DEDUPE_MS = 10 * 60 * 1000
const RETRY_STEPS_MS = [
    30_000,
    2 * 60_000,
    10 * 60_000,
    30 * 60_000,
    60 * 60_000,
]

// --------------------------------------------------------------- redaction

const SECRET_KEY =
    /pass(word)?|pwd|psw|session|guid|token|pin$|^pin|codice.?fiscale|^cf$|cookie|authori[sz]ation|secret|vendor|usersession|jsonrequest|qrcode|^qr$|nascita|indirizzo|residenza|telefono|cellulare|e-?mail|idalunno/i
const CODICE_FISCALE = /\b[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]\b/gi
const REDACTED = "[redatto]"

const PASSWORD_KEY = /pass(word)?|pwd|psw/i
// La chiave con cui Axios cifra i dati e' pubblica: da questi indirizzi si
// ricaverebbero password, codice utente ed email.
const CREDENTIAL_URL = /(\/webservice\/.*\/(?:Login2?|resetPassword))\?.*/i

/** Build development: solo le password vengono tolte. */
function redactPasswords(value: any, depth = 0): any {
    if (value === null || value === undefined) return value
    if (typeof value === "string")
        return value.replace(/(pass(?:word)?|pwd)=[^&\s"]*/gi, "$1=[redatto]")
    if (typeof value !== "object" || depth > 12) return value
    if (Array.isArray(value))
        return value.map((v) => redactPasswords(v, depth + 1))
    const out: Record<string, any> = {}
    for (const [k, v] of Object.entries(value)) {
        out[k] = PASSWORD_KEY.test(k) ? REDACTED : redactPasswords(v, depth + 1)
    }
    return out
}

/** Deep copy with secrets removed (passwords, session ids, tokens, PIN, CF). */
export function redact(value: any, depth = 0): any {
    if (VERBOSE) return redactPasswords(value, depth)
    if (value === null || value === undefined) return value
    if (typeof value === "string")
        return value.replace(CODICE_FISCALE, REDACTED)
    if (typeof value !== "object") return value
    if (depth > 8) return "[…]"
    if (Array.isArray(value)) {
        const list = value.slice(0, 50).map((v) => redact(v, depth + 1))
        if (value.length > 50) list.push(`[… altri ${value.length - 50}]`)
        return list
    }
    const out: Record<string, any> = {}
    for (const [k, v] of Object.entries(value)) {
        out[k] = SECRET_KEY.test(k) ? REDACTED : redact(v, depth + 1)
    }
    return out
}

function redactUrl(raw: string): string {
    if (CREDENTIAL_URL.test(raw))
        return raw.replace(CREDENTIAL_URL, "$1?" + REDACTED)
    if (VERBOSE) return redactPasswords(String(raw))
    try {
        const url = new URL(raw)
        url.searchParams.forEach((_, key) => {
            if (SECRET_KEY.test(key) || /^(json|s)$/.test(key)) {
                url.searchParams.set(key, REDACTED)
            }
        })
        return url.toString().replace(CODICE_FISCALE, REDACTED)
    } catch {
        return String(raw).split("?")[0]
    }
}

function clip(value: any, max = MAX_ENTRY_CHARS): any {
    if (value === undefined) return undefined
    const text = typeof value === "string" ? value : safeStringify(value)
    return text.length > max
        ? text.slice(0, max) + `… [+${text.length - max}]`
        : value
}

function safeStringify(value: any): string {
    try {
        return JSON.stringify(value)
    } catch {
        return String(value)
    }
}

// ------------------------------------------------------------- breadcrumbs

export type Category =
    | "nav"
    | "action"
    | "settings"
    | "net"
    | "api"
    | "axios"
    | "app"
    | "console"
    | "error"

export interface Breadcrumb {
    /** Progressivo: serve all'invio incrementale delle build development. */
    n?: number
    t: number
    cat: Category
    msg: string
    data?: any
}

const breadcrumbs: Breadcrumb[] = []
let breadcrumbSeq = 0
const startedAt = Date.now()

export const Logger = {
    /** Records an event. `data` is redacted and clipped. */
    log(cat: Category, msg: string, data?: any) {
        breadcrumbs.push({
            n: ++breadcrumbSeq,
            t: Date.now(),
            cat,
            msg: String(msg).slice(0, 300),
            data: data === undefined ? undefined : clip(redact(data)),
        })
        if (breadcrumbs.length > MAX_BREADCRUMBS) breadcrumbs.shift()
    },
    snapshot(): Breadcrumb[] {
        return breadcrumbs.slice()
    },
}

// -------------------------------------------------------- network logging

const isAxiosWs = (url: string) => /axioscloud\.it\/webservice/i.test(url)

/** Request payload for the log. Axios web-service payloads are encrypted:
 *  their readable content is logged by instrumentAxiosClient instead. */
function describeRequest(url: string, init?: any): any {
    try {
        if (isAxiosWs(url)) return "[cifrata, vedi evento axios]"
        if (typeof init?.body === "string")
            return init.body.slice(0, NET_PREVIEW_CHARS)
        if (init?.body)
            return "[" + (init.body?.constructor?.name || "body") + "]"
    } catch {}
    return undefined
}

/**
 * Wraps the methods of the library's AxiosClient (get/post/login) to log
 * the readable request and the decoded response, with timing. Done from
 * the app so the library itself stays untouched.
 */
export function instrumentAxiosClient(ClientClass: any) {
    const proto = ClientClass?.prototype
    if (!proto || proto.__diagnostics) return
    proto.__diagnostics = true
    const wrap = (
        name: string,
        describe: (args: any[]) => { label: string; request?: any },
    ) => {
        const original = proto[name]
        if (typeof original !== "function") return
        proto[name] = async function (this: any, ...args: any[]) {
            const { label, request } = describe(args)
            const t0 = Date.now()
            try {
                const response = await original.apply(this, args)
                Logger.log("axios", label + " ok " + (Date.now() - t0) + "ms", {
                    request,
                    response,
                })
                return response
            } catch (error: any) {
                Logger.log(
                    "axios",
                    label + " errore " + (Date.now() - t0) + "ms",
                    {
                        request,
                        error: String(error?.message ?? error),
                    },
                )
                throw error
            }
        }
    }
    wrap("get", (a) => ({
        label: "get " + a[0],
        request: { action: a[0], application: a[2], data: a[3] },
    }))
    // Commands (giustifica, permesso…): the body is already encrypted here;
    // the operation and its arguments are logged by ApiService.
    wrap("post", () => ({ label: "comando" }))
    wrap("login", () => ({ label: "login" }))
    wrap("resetPassword", () => ({ label: "reset password" }))
}

let netSeq = 0
let networkInstalled = false

/** Wraps global fetch to log every request with timing. */
function installNetworkLogging() {
    if (networkInstalled || typeof globalThis.fetch !== "function") return
    networkInstalled = true
    const original = globalThis.fetch.bind(globalThis)
    globalThis.fetch = (async (input: any, init?: any) => {
        const url = typeof input === "string" ? input : String(input?.url ?? "")
        // Uploads of the log itself are not logged.
        if (REPORT_URL && url.startsWith(REPORT_URL))
            return original(input, init)
        const id = ++netSeq
        const method = String(
            init?.method || input?.method || "GET",
        ).toUpperCase()
        const t0 = Date.now()
        const request = redact(describeRequest(url, init))
        try {
            const res: Response = await original(input, init)
            const ms = Date.now() - t0
            // Read a copy of the body without delaying the caller.
            const entry: any = {
                id,
                method,
                url: redactUrl(url),
                status: res.status,
                ms,
                request,
            }
            try {
                res.clone()
                    .text()
                    .then((text) => {
                        entry.size = text.length
                        if (isAxiosWs(url)) {
                            entry.response = "[cifrata, vedi evento axios]"
                        } else if (!VERBOSE && /<html|<!doctype/i.test(text)) {
                            // Pagine del portale: anagrafica, voti, contatti.
                            entry.response = "[pagina HTML]"
                        } else {
                            entry.response = text
                                .replace(/<script[\s\S]*?<\/script>/gi, "")
                                .replace(/<style[\s\S]*?<\/style>/gi, "")
                                .replace(/\s+/g, " ")
                                .slice(0, NET_PREVIEW_CHARS)
                        }
                        Logger.log(
                            "net",
                            `${method} ${res.status} ${ms}ms #${id}`,
                            entry,
                        )
                    })
                    .catch(() =>
                        Logger.log(
                            "net",
                            `${method} ${res.status} ${ms}ms #${id}`,
                            entry,
                        ),
                    )
            } catch {
                Logger.log(
                    "net",
                    `${method} ${res.status} ${ms}ms #${id}`,
                    entry,
                )
            }
            return res
        } catch (error: any) {
            Logger.log("net", `${method} FAILED ${Date.now() - t0}ms #${id}`, {
                id,
                method,
                url: redactUrl(url),
                ms: Date.now() - t0,
                request,
                error: String(error?.message ?? error),
            })
            throw error
        }
    }) as typeof fetch
}

// --------------------------------------------------------- console + app

let globalsInstalled = false

function installGlobalHandlers() {
    if (globalsInstalled) return
    globalsInstalled = true

    const levels = VERBOSE
        ? (["log", "info", "debug", "warn", "error"] as const)
        : (["warn", "error"] as const)
    for (const level of levels) {
        const original = console[level]
        console[level] = (...args: any[]) => {
            try {
                Logger.log(
                    "console",
                    level +
                        ": " +
                        args
                            .map((a) =>
                                a instanceof Error
                                    ? a.message
                                    : typeof a === "string"
                                      ? a
                                      : safeStringify(a),
                            )
                            .join(" ")
                            .slice(0, VERBOSE ? 20_000 : 300),
                    args.find((a) => a instanceof Error)?.stack,
                )
            } catch {}
            original(...args)
        }
    }

    const EU = (globalThis as any).ErrorUtils
    if (EU?.getGlobalHandler) {
        const previous = EU.getGlobalHandler()
        EU.setGlobalHandler((error: any, isFatal?: boolean) => {
            // Fatal errors close the app: save first (best effort), ask on
            // the next start.
            const saved = ErrorReporter.report(error, {
                context: isFatal ? "crash" : "errore JS",
                prompt: !isFatal,
            })
            if (isFatal) {
                Promise.race([
                    saved,
                    new Promise((r) => setTimeout(r, 400)),
                ]).finally(() => previous?.(error, isFatal))
            } else {
                previous?.(error, isFatal)
            }
        })
    }

    const hermes = (globalThis as any).HermesInternal
    hermes?.enablePromiseRejectionTracker?.({
        allRejections: true,
        onUnhandled: (_id: number, error: any) =>
            Logger.log(
                "error",
                "promise non gestita: " + String(error?.message ?? error),
                error?.stack,
            ),
        onHandled: () => {},
    })

    Logger.log("app", "avvio", { at: new Date(startedAt).toISOString() })
    AppState.addEventListener("change", (state) => {
        Logger.log("app", "stato: " + state)
        if (state === "active") ErrorReporter.flush()
    })
}

// ----------------------------------------------------------------- context

function appContext(): Record<string, any> {
    const ctx: Record<string, any> = {}
    try {
        const Application = require("expo-application")
        ctx.app = {
            version: Application.nativeApplicationVersion,
            build: Application.nativeBuildVersion,
            id: Application.applicationId,
        }
    } catch {}
    try {
        const Updates = require("expo-updates")
        ctx.update = {
            id: Updates.updateId ?? null,
            channel: Updates.channel ?? null,
            runtime: Updates.runtimeVersion ?? null,
            createdAt: Updates.createdAt
                ? new Date(Updates.createdAt).toISOString()
                : null,
            embedded: Updates.isEmbeddedLaunch ?? null,
        }
    } catch {}
    const pc: any = (Platform as any).constants || {}
    const win = Dimensions.get("window")
    ctx.device = {
        os: Platform.OS,
        osVersion: Platform.Version,
        release: pc.Release,
        brand: pc.Brand,
        manufacturer: pc.Manufacturer,
        model: pc.Model,
        screen: `${Math.round(win.width)}x${Math.round(win.height)}@${win.scale}`,
        fontScale: win.fontScale,
        locale: Intl.DateTimeFormat().resolvedOptions().locale,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        hermes: !!(globalThis as any).HermesInternal,
    }
    if (Platform.OS === "web") {
        ctx.platform = "web"
        ctx.web = webContext()
        // expo-updates / expo-application mean nothing in a browser.
        delete ctx.update
        try {
            const Constants = require("expo-constants").default
            ctx.app = { version: Constants.expoConfig?.version ?? null }
        } catch {}
    } else {
        ctx.platform = Platform.OS
    }
    ctx.session = { uptimeSec: Math.round((Date.now() - startedAt) / 1000) }
    return ctx
}

/** Browser, OS and PWA state, for logs sent by the web version. */
function webContext(): Record<string, any> {
    try {
        const ua = navigator.userAgent
        const os = /iPhone|iPad|iPod/.test(ua)
            ? "iOS " +
              ((ua.match(/OS (\d+[_\d]*)/) || [])[1] || "").replace(/_/g, ".")
            : /Android/.test(ua)
              ? "Android " + ((ua.match(/Android ([\d.]+)/) || [])[1] || "")
              : /Windows/.test(ua)
                ? "Windows"
                : /Mac OS X/.test(ua)
                  ? "macOS"
                  : /Linux/.test(ua)
                    ? "Linux"
                    : "?"
        const browser = /EdgA?\/([\d.]+)/.test(ua)
            ? "Edge " + RegExp.$1
            : /SamsungBrowser\/([\d.]+)/.test(ua)
              ? "Samsung Internet " + RegExp.$1
              : /CriOS\/([\d.]+)/.test(ua)
                ? "Chrome iOS " + RegExp.$1
                : /FxiOS\/([\d.]+)|Firefox\/([\d.]+)/.test(ua)
                  ? "Firefox"
                  : /Chrome\/([\d.]+)/.test(ua)
                    ? "Chrome " + RegExp.$1
                    : /Version\/([\d.]+).*Safari/.test(ua)
                      ? "Safari " + RegExp.$1
                      : "?"
        return {
            build:
                document
                    .querySelector('meta[name="app-build"]')
                    ?.getAttribute("content") ?? null,
            standalone:
                window.matchMedia?.("(display-mode: standalone)")?.matches ||
                (navigator as any).standalone === true,
            os,
            browser,
            userAgent: ua,
            url: location.origin + location.pathname,
            serviceWorker: !!navigator.serviceWorker?.controller,
        }
    } catch {
        return {}
    }
}

/** Extra context providers (settings, cache, login state…) set by the app. */
const providers: Record<string, () => any | Promise<any>> = {}

// ----------------------------------------------------------------- reports

export interface ErrorReport {
    id: string
    createdAt: number
    title: string
    message: string
    stack?: string
    context: string
    environment: Record<string, any>
    breadcrumbs: Breadcrumb[]
}

export interface ReportMeta {
    id: string
    createdAt: number
    title: string
    message: string
    status: "local" | "queued" | "sent"
    attempts: number
    nextAttemptAt: number
}

function newId(): string {
    const rnd = Math.random().toString(36).slice(2, 10)
    return Date.now().toString(36) + "-" + rnd
}

type Listener = (prompt: ReportMeta | null) => void
const listeners = new Set<Listener>()
let currentPrompt: ReportMeta | null = null
const lastPromptAt = new Map<string, number>()

async function readIndex(): Promise<ReportMeta[]> {
    try {
        const raw = await AsyncStorage.getItem(INDEX_KEY)
        const list = raw ? JSON.parse(raw) : []
        return Array.isArray(list) ? list : []
    } catch {
        return []
    }
}

async function writeIndex(list: ReportMeta[]) {
    await AsyncStorage.setItem(INDEX_KEY, JSON.stringify(list))
}

let indexLock: Promise<any> = Promise.resolve()
/** Serialises index updates so concurrent reports don't overwrite each other. */
function withIndex<T>(
    fn: (list: ReportMeta[]) => Promise<{ list: ReportMeta[]; result: T }>,
): Promise<T> {
    const run = indexLock.then(async () => {
        const { list, result } = await fn(await readIndex())
        await writeIndex(list)
        return result
    })
    indexLock = run.catch(() => {})
    return run
}

function emit() {
    listeners.forEach((l) => l(currentPrompt))
}

let retryTimer: ReturnType<typeof setTimeout> | null = null
let flushing = false

export const ErrorReporter = {
    /** Adds data to every report (e.g. settings, cache status). */
    setContextProvider(name: string, fn: () => any | Promise<any>) {
        providers[name] = fn
    },

    /**
     * Saves an error report. Network/offline errors are only logged, never
     * reported. With prompt=true the user is asked to send it (or it is
     * sent at once when "invia sempre" is on).
     */
    /** La finestra di una segnalazione e' aperta. */
    isPrompting: () => !!currentPrompt,

    async report(
        error: unknown,
        opts: {
            context?: string
            title?: string
            prompt?: boolean
            /** Build development: solo questi eventi, invio immediato. */
            breadcrumbs?: Breadcrumb[]
            extra?: Record<string, any>
            /** Messaggio scritto dall'utente: si invia subito. */
            feedback?: string
            /** Cosa ha notato l'app (vedi services/feedback). */
            anomaly?: Record<string, any> | null
            /** Eventi fino al problema, al posto di quelli attuali. */
            events?: Breadcrumb[]
        } = {},
    ): Promise<ReportMeta | null> {
        const message = String(
            (error as any)?.message ?? error ?? "Errore sconosciuto",
        )
        const isFeedback = opts.feedback !== undefined
        if (!opts.breadcrumbs && !isFeedback)
            Logger.log(
                "error",
                (opts.context ? opts.context + ": " : "") + message,
            )
        if (!isFeedback && (isNetworkError(error) || isExpectedRefusal(error)))
            return null
        try {
            const environment = appContext()
            for (const [name, fn] of Object.entries(providers)) {
                try {
                    environment[name] = redact(await fn())
                } catch (e: any) {
                    environment[name] = "errore: " + String(e?.message ?? e)
                }
            }
            const report: ErrorReport = {
                id: newId(),
                createdAt: Date.now(),
                title: opts.title || opts.context || "Errore",
                message: message.slice(0, 1000),
                stack:
                    String((error as any)?.stack ?? "").slice(0, 6000) ||
                    undefined,
                context: opts.context || "",
                environment,
                breadcrumbs:
                    opts.breadcrumbs ?? opts.events ?? Logger.snapshot(),
            }
            if (isFeedback) (report as any).feedback = opts.feedback
            if (opts.anomaly) (report as any).anomaly = redact(opts.anomaly)
            if (opts.breadcrumbs) {
                ;(report as any).dev = true
                Object.assign(report, opts.extra ?? {})
            }
            // Keep the report within the storage/upload limit.
            let body = safeStringify(report)
            while (
                body.length > MAX_REPORT_CHARS &&
                report.breadcrumbs.length > 20
            ) {
                report.breadcrumbs.splice(
                    0,
                    Math.ceil(report.breadcrumbs.length / 4),
                )
                body = safeStringify(report)
            }
            await AsyncStorage.setItem(REPORT_PREFIX + report.id, body)

            const auto =
                !!opts.breadcrumbs ||
                isFeedback ||
                (await ErrorReporter.getAutoSend())
            const meta: ReportMeta = {
                id: report.id,
                createdAt: report.createdAt,
                title: report.title,
                message: report.message,
                status: auto ? "queued" : "local",
                attempts: 0,
                nextAttemptAt: 0,
            }
            await withIndex(async (list) => {
                const next = [...list, meta]
                const dropped = next.splice(
                    0,
                    Math.max(0, next.length - MAX_REPORTS),
                )
                await Promise.all(
                    dropped.map((m) =>
                        AsyncStorage.removeItem(REPORT_PREFIX + m.id),
                    ),
                )
                return { list: next, result: null }
            })

            if (auto) {
                ErrorReporter.flush()
            } else if (opts.prompt !== false && !isAxiosError(error)) {
                // Una risposta negativa di Axios resta nelle segnalazioni
                // salvate, ma non e' un guasto dell'app da far notare.
                const key = report.title + "|" + report.message
                const last = lastPromptAt.get(key) ?? 0
                if (!currentPrompt && Date.now() - last > PROMPT_DEDUPE_MS) {
                    lastPromptAt.set(key, Date.now())
                    currentPrompt = meta
                    emit()
                }
            }
            return meta
        } catch (e) {
            // Never let diagnostics break the app.
            return null
        }
    },

    /** The dialog subscribes here; receives the report to ask about. */
    subscribe(listener: Listener): () => void {
        listeners.add(listener)
        listener(currentPrompt)
        return () => listeners.delete(listener)
    },

    dismissPrompt() {
        currentPrompt = null
        emit()
    },

    async getAutoSend(): Promise<boolean> {
        try {
            return (await AsyncStorage.getItem(AUTOSEND_KEY)) === "1"
        } catch {
            return false
        }
    },

    async setAutoSend(value: boolean) {
        await AsyncStorage.setItem(AUTOSEND_KEY, value ? "1" : "0")
        Logger.log("settings", "invio automatico log: " + value)
        if (value) await ErrorReporter.queueAll()
    },

    /** Marks reports for sending and starts the upload. */
    async queue(ids: string[]) {
        await withIndex(async (list) => ({
            list: list.map((m) =>
                ids.includes(m.id) && m.status === "local"
                    ? { ...m, status: "queued" as const, nextAttemptAt: 0 }
                    : m,
            ),
            result: null,
        }))
        await ErrorReporter.flush()
    },

    async queueAll() {
        const list = await readIndex()
        await ErrorReporter.queue(
            list.filter((m) => m.status === "local").map((m) => m.id),
        )
    },

    /** Saved reports, newest first (sent ones are deleted). */
    async list(): Promise<ReportMeta[]> {
        return (await readIndex()).sort((a, b) => b.createdAt - a.createdAt)
    },

    /** Full report as sent, for the "Mostra log" view. */
    async read(id: string): Promise<string | null> {
        return AsyncStorage.getItem(REPORT_PREFIX + id)
    },

    async deleteAll() {
        const list = await readIndex()
        await Promise.all(
            list.map((m) => AsyncStorage.removeItem(REPORT_PREFIX + m.id)),
        )
        await writeIndex([])
    },

    /** Deletes reports older than 7 days and orphaned report bodies. */
    async prune() {
        const now = Date.now()
        await withIndex(async (list) => {
            const keep = list.filter((m) => now - m.createdAt < KEEP_MS)
            const drop = list.filter((m) => now - m.createdAt >= KEEP_MS)
            await Promise.all(
                drop.map((m) => AsyncStorage.removeItem(REPORT_PREFIX + m.id)),
            )
            try {
                const keys = await AsyncStorage.getAllKeys()
                const known = new Set(keep.map((m) => REPORT_PREFIX + m.id))
                const orphans = keys.filter(
                    (k) => k.startsWith(REPORT_PREFIX) && !known.has(k),
                )
                if (orphans.length) await AsyncStorage.multiRemove(orphans)
            } catch {}
            return { list: keep, result: null }
        })
    },

    /**
     * Sends every queued report whose retry time has come. Failures are
     * retried with backoff (30s, 2m, 10m, 30m, then hourly) while the app
     * runs, and again at every start/resume, until the report expires.
     */
    async flush() {
        if (flushing) return
        flushing = true
        try {
            if (!REPORT_URL) {
                Logger.log(
                    "app",
                    "invio log non configurato (extra.logReportUrl)",
                )
                return
            }
            const now = Date.now()
            const due = (await readIndex()).filter(
                (m) => m.status === "queued" && m.nextAttemptAt <= now,
            )
            for (const meta of due) {
                const ok = await send(meta.id)
                await withIndex(async (list) => {
                    if (ok) {
                        await AsyncStorage.removeItem(REPORT_PREFIX + meta.id)
                        return {
                            list: list.filter((m) => m.id !== meta.id),
                            result: null,
                        }
                    }
                    return {
                        list: list.map((m) =>
                            m.id === meta.id
                                ? {
                                      ...m,
                                      attempts: m.attempts + 1,
                                      nextAttemptAt:
                                          Date.now() +
                                          RETRY_STEPS_MS[
                                              Math.min(
                                                  m.attempts,
                                                  RETRY_STEPS_MS.length - 1,
                                              )
                                          ],
                                  }
                                : m,
                        ),
                        result: null,
                    }
                })
            }
        } catch {
        } finally {
            flushing = false
            scheduleRetry()
        }
    },
}

async function send(id: string): Promise<boolean> {
    const body = await AsyncStorage.getItem(REPORT_PREFIX + id)
    if (!body) return true // nothing left to send
    try {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 30_000)
        const res = await fetch(REPORT_URL + "/logs", {
            method: "POST",
            headers: {
                "content-type": "application/json",
                "x-log-key": REPORT_KEY,
            },
            body,
            signal: controller.signal,
        })
        clearTimeout(timer)
        Logger.log("app", "invio log " + id + ": HTTP " + res.status)
        // 4xx other than 408/429 will never succeed: drop to avoid loops.
        if (res.ok) return true
        if (
            res.status >= 400 &&
            res.status < 500 &&
            res.status !== 408 &&
            res.status !== 429
        ) {
            return true
        }
        return false
    } catch (e: any) {
        Logger.log(
            "app",
            "invio log " + id + " fallito: " + String(e?.message ?? e),
        )
        return false
    }
}

async function scheduleRetry() {
    if (retryTimer) clearTimeout(retryTimer)
    retryTimer = null
    const queued = (await readIndex()).filter((m) => m.status === "queued")
    if (queued.length === 0) return
    const next = Math.min(...queued.map((m) => m.nextAttemptAt))
    retryTimer = setTimeout(
        () => ErrorReporter.flush(),
        Math.max(5_000, next - Date.now()),
    )
}

// ------------------------------------------------- build development

let devSentUpTo = 0
let devDumping = false
const devHooks: Array<() => Promise<void>> = []

/** Lavoro da fare prima di ogni invio (es. copiare il registro nativo). */
export function onBeforeDevDump(fn: () => Promise<void>) {
    devHooks.push(fn)
}

/**
 * Build development: invia gli eventi nuovi dall'ultimo invio, con il
 * logcat del processo. Ogni 5 minuti e quando l'app va in background.
 */
export async function devDump(reason: string): Promise<void> {
    if (!VERBOSE || devDumping) return
    devDumping = true
    try {
        for (const fn of devHooks) await fn().catch(() => {})
        const fresh = breadcrumbs.filter((b) => (b.n ?? 0) > devSentUpTo)
        let logcat = ""
        try {
            logcat = String(
                (await NativeModules.AxiosPush?.dumpLogcat?.()) ?? "",
            )
        } catch {}
        if (fresh.length === 0 && !logcat.trim()) return
        devSentUpTo = breadcrumbSeq
        await ErrorReporter.report(new Error("log " + reason), {
            context: "dev-log",
            title: "dev-log",
            prompt: false,
            breadcrumbs: fresh,
            extra: { logcat },
        })
    } finally {
        devDumping = false
    }
}

function installDevUpload() {
    if (!VERBOSE) return
    // I log nativi (push ad app chiusa) vanno direttamente al worker.
    NativeModules.AxiosPush?.setLogEndpoint?.(REPORT_URL, REPORT_KEY)?.catch?.(
        () => {},
    )
    setInterval(() => devDump("periodico").catch(() => {}), 5 * 60_000)
    AppState.addEventListener("change", (state) => {
        if (state === "background") devDump("background").catch(() => {})
    })
}

/** Call once, as early as possible (index.ts). */
export function installDiagnostics() {
    installNetworkLogging()
    installGlobalHandlers()
    installDevUpload()
}

/**
 * Called by the app after start: prunes old reports, resumes pending
 * uploads and, if the last session crashed, asks about that report.
 */
export async function startDiagnostics() {
    await ErrorReporter.prune()
    const list = await readIndex()
    const crash = list
        .filter((m) => m.status === "local" && m.title === "crash")
        .sort((a, b) => b.createdAt - a.createdAt)[0]
    if (
        crash &&
        Date.now() - crash.createdAt < 60 * 60 * 1000 &&
        !currentPrompt
    ) {
        currentPrompt = crash
        emit()
    }
    await ErrorReporter.flush()
}

/** What the log contains, shown in the dialog and in Settings. */
export const LOG_CONTENTS: string[] = [
    "Versione dell'app e dell'aggiornamento, modello del telefono, versione di Android, lingua e fuso orario.",
    "Le impostazioni dell'app e lo stato della cache.",
    "Le ultime azioni nell'app (schermate aperte, impostazioni cambiate, operazioni come giustificazioni o permessi) con orario.",
    "Le richieste al registro con tempi di risposta e un estratto delle risposte: possono comparire nome, classe, voti, compiti, assenze e circolari.",
    "Il messaggio d'errore e il punto del codice in cui è avvenuto.",
]

export const LOG_EXCLUDED = VERBOSE
    ? "Build di sviluppo: il log contiene tutto (payload interi, token, codici, risposte del registro), tranne le password, e viene inviato automaticamente."
    : "Mai inclusi: password, codice fiscale, PIN, data di nascita, indirizzi, telefono, email e identificativi di sessione."
