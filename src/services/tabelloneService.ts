// Tabellone (sostituzioni / avvisi / agenda) service.
// Talks to a Google Apps Script web-app. The old version hard-coded a token
// and session cookies taken from a browser, which expire. Now every fetch
// first loads the /exec page, reads the token that goog.script.init receives
// (it is empty for anonymous visitors, and the web-app is public), then calls
// the /callback endpoint like google.script.run does. No cookies are needed.
import { testi } from "../testi"
import { Platform } from "react-native"
import { webApiBase } from "./webProxy"

const DEPLOYMENT_BASE =
    "https://script.google.com/macros/s/AKfycbyOOHcTuJ1W5BmGXx3P4g2kBXulVFALwMehEC_TxGUdlNWXh0SD1Lck10Pwz5p4Ke0XDA"
const EXEC_URL = DEPLOYMENT_BASE + "/exec"
const CALLBACK_URL = DEPLOYMENT_BASE + "/callback"

const REQUEST_BODY =
    "request=" +
    encodeURIComponent('["getInformazioni","[true]",null,[0],null,null,1,0]')

const USER_AGENT =
    "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36"

const FETCH_TIMEOUT_MS = 20000

export type TipologiaSostituzione =
    | "uscita_anticipata"
    | "entrata_posticipata"
    | "orario_modificato"
    | "docente_sostituto"

export interface Sostituzione {
    classe: string
    orario: string
    inCorso: boolean
    tipologia: TipologiaSostituzione
    docenteSostituto: string | null
    istruzioneOriginale: string
}

export interface TabelloneData {
    sostituzioni: Sostituzione[]
    avvisi: any[]
    agenda: any[]
    colloqui: any[]
    impegniPomeridiani: any[]
}

export interface TabelloneResult {
    timestamp: string
    metadati: {
        totaleSostituzioni: number
        totaleAvvisi: number
        totaleEventiAgenda: number
    }
    dati: TabelloneData
}

function determinaTipologia(testo: string): TipologiaSostituzione {
    const value = String(testo || "")
    const eUscita = /escono|uscita/i.test(value)
    const eEntrata = /entrano|entrata|ingresso/i.test(value)

    if (eUscita && eEntrata) return "orario_modificato"
    if (eUscita) return "uscita_anticipata"
    if (eEntrata) return "entrata_posticipata"
    return "docente_sostituto"
}

function formattaSostituzione(item: any): Sostituzione {
    const tipologia = determinaTipologia(item?.sostituto)
    const eSostituzioneDocente = tipologia === "docente_sostituto"

    return {
        classe: String(item?.classe ?? ""),
        orario: String(item?.slot ?? ""),
        inCorso: !!item?.imminente,
        tipologia,
        docenteSostituto: eSostituzioneDocente
            ? (item?.sostituto ?? null)
            : null,
        istruzioneOriginale: String(item?.sostituto ?? ""),
    }
}

async function fetchWithTimeout(
    url: string,
    init: RequestInit,
): Promise<Response> {
    const controller =
        typeof AbortController !== "undefined" ? new AbortController() : null
    const timer = controller
        ? setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
        : null
    try {
        return await fetch(url, {
            ...init,
            signal: controller ? controller.signal : undefined,
        })
    } catch (error: any) {
        if (error?.name === "AbortError")
            throw new Error(
                testi.tabelloneService.ilTabelloneNonRispondeRiprova,
            )
        throw new Error(
            testi.tabelloneService.connessioneAlTabelloneNonRiuscita,
        )
    } finally {
        if (timer) clearTimeout(timer)
    }
}

// The exec page calls goog.script.init("<json config>", "<token>", ...).
// Its strings are JS-escaped (\x22 = ", \/ = /), so decode before matching.
function decodeJsEscapes(value: string): string {
    return value
        .replace(/\\x([0-9a-fA-F]{2})/g, (_, hex) =>
            String.fromCharCode(parseInt(hex, 16)),
        )
        .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) =>
            String.fromCharCode(parseInt(hex, 16)),
        )
        .split("\\/")
        .join("/")
}

export function extractSessionToken(html: string): string {
    const raw = String(html || "")
    const initAt = raw.indexOf("goog.script.init(")
    if (initAt < 0) return ""
    // Skip the first (JSON config) argument: it is a double-quoted string
    // whose inner quotes are escaped as \x22, so the first bare `", "` after
    // the call opens the token argument.
    const tail = raw.slice(initAt)
    const match = tail.match(
        /^goog\.script\.init\("(?:[^"\\]|\\.)*"\s*,\s*"((?:[^"\\]|\\.)*)"/,
    )
    if (!match) return ""
    return decodeJsEscapes(match[1]).trim()
}

async function fetchSessionToken(): Promise<string> {
    const response = await fetchWithTimeout(EXEC_URL + "?_=" + Date.now(), {
        method: "GET",
        headers: {
            accept: "text/html,application/xhtml+xml",
            "cache-control": "no-cache",
            "user-agent": USER_AGENT,
        },
    })
    if (!response.ok)
        throw new Error(testi.tabelloneService.ilTabelloneDellaScuolaNon)
    const html = await response.text()
    if (html.indexOf("goog.script.init(") < 0)
        throw new Error(
            testi.tabelloneService.paginaDelTabelloneNonRiconosciuta,
        )
    return extractSessionToken(html)
}

function parseCallbackResponse(rawText: string): any {
    // Response looks like: )]}'\n\n[["op.exec",[0,"<json string>"]],["di",123]]
    const body = String(rawText || "").replace(/^\)\]\}'\s*/, "")
    const lines = body
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
    const execLine = lines.find((line) => line.indexOf("op.exec") >= 0)
    if (!execLine)
        throw new Error(testi.tabelloneService.rispostaDelTabelloneNonValida)

    const parsed = JSON.parse(execLine)
    const execEntry = Array.isArray(parsed)
        ? parsed.find(
              (entry: any) => Array.isArray(entry) && entry[0] === "op.exec",
          )
        : null
    const payload = execEntry ? execEntry[1] : null
    if (!Array.isArray(payload))
        throw new Error(testi.tabelloneService.rispostaDelTabelloneNonValida)
    // payload[0] is the status: 0 = ok, anything else is a script error.
    if (payload[0] !== 0)
        throw new Error(testi.tabelloneService.ilTabelloneHaRestituitoUn)

    let data: any = payload[1]
    // The script returns JSON.stringify(...) which google.script.run wraps
    // again as a JSON string: unwrap as many layers as needed.
    for (let i = 0; i < 3 && typeof data === "string"; i++)
        data = JSON.parse(data)
    if (!data || typeof data !== "object")
        throw new Error(testi.tabelloneService.datiDelTabelloneNonValidi)
    return data
}

async function callGetInformazioni(token: string): Promise<any> {
    const url =
        CALLBACK_URL +
        "?nocache_id=" +
        Date.now() +
        (token ? "&token=" + encodeURIComponent(token) : "")
    const response = await fetchWithTimeout(url, {
        method: "POST",
        headers: {
            accept: "*/*",
            "cache-control": "no-cache",
            "content-type": "application/x-www-form-urlencoded;charset=UTF-8",
            origin: "https://script.google.com",
            referer: EXEC_URL,
            "user-agent": USER_AGENT,
            "x-same-domain": "1",
        },
        body: REQUEST_BODY,
    })
    if (!response.ok)
        throw new Error(testi.tabelloneService.ilTabelloneDellaScuolaNon)
    return parseCallbackResponse(await response.text())
}

async function loadRawDataNative(): Promise<any> {
    // Fresh token every time; if the exec page cannot be read we still
    // try the callback without a token (the web-app is public).
    let token = ""
    try {
        token = await fetchSessionToken()
    } catch (error) {
        console.warn("Tabellone: token non disponibile:", error)
    }
    return callGetInformazioni(token)
}

// PWA: the worker loads the tabellone (token + callback) and shares it
// between every student, so it costs 1 worker request instead of 4. The
// copy is also kept here for a couple of minutes: switching screens does
// not ask again.
const WEB_TTL_MS = 2 * 60 * 1000
let webMemo: { data: any; at: number } | null = null

async function loadRawDataWeb(): Promise<any> {
    if (webMemo && Date.now() - webMemo.at < WEB_TTL_MS) return webMemo.data
    const response = await fetchWithTimeout(webApiBase() + "/api/tabellone", {
        method: "GET",
        cache: "no-store",
    } as RequestInit)
    if (!response.ok)
        throw new Error(testi.tabelloneService.ilTabelloneDellaScuolaNon)
    const data = parseCallbackResponse(await response.text())
    webMemo = { data, at: Date.now() }
    return data
}

const asArray = (value: any): any[] => (Array.isArray(value) ? value : [])

export const TabelloneService = {
    async fetchTabellone(): Promise<TabelloneResult> {
        const rawData =
            Platform.OS === "web"
                ? await loadRawDataWeb()
                : await loadRawDataNative()

        const sostituzioni: Sostituzione[] = asArray(rawData.sostituzioni).map(
            formattaSostituzione,
        )
        const avvisi = asArray(rawData.avvisi)
        const agenda = asArray(rawData.agenda)

        return {
            timestamp: new Date().toISOString(),
            metadati: {
                totaleSostituzioni: sostituzioni.length,
                totaleAvvisi: avvisi.length,
                totaleEventiAgenda: agenda.length,
            },
            dati: {
                sostituzioni,
                avvisi,
                agenda,
                colloqui: asArray(rawData.colloqui),
                impegniPomeridiani: asArray(rawData.impegniPomeridiani),
            },
        }
    },
}
