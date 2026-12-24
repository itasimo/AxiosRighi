// Apertura dei file di Axios (documenti, allegati, pagelle).
//
// I file del portale richiedono il cookie di sessione, che il browser non
// ha: li scarica l'app e poi li apre. I link firmati delle circolari si
// aprono direttamente, dopo averli rinnovati se sono scaduti.
import { testi } from "../testi"
import { Linking, Platform } from "react-native"
import { ApiService } from "./apiService"
import { Feedback } from "./feedback"
import {
    friendlyError,
    isExpectedRefusal,
    isNetworkError,
} from "../utils/errors"
import { openLinkAfterWait } from "./openLink"
import { isExpired, needsWebSession } from "../utils/documentLinks"

const MIME_TYPES: Record<string, string> = {
    pdf: "application/pdf",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    bmp: "image/bmp",
    svg: "image/svg+xml",
    txt: "text/plain",
    csv: "text/csv",
    html: "text/html",
    htm: "text/html",
    xml: "text/xml",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xls: "application/vnd.ms-excel",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ppt: "application/vnd.ms-powerpoint",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    zip: "application/zip",
    mp3: "audio/mpeg",
    mp4: "video/mp4",
    m4a: "audio/mp4",
}

const FOLDER = "documenti"

const safeDecode = (value: string) => {
    try {
        return decodeURIComponent(value)
    } catch {
        return value
    }
}

function mimeFromName(...names: string[]): string | null {
    for (const name of names) {
        const ext = name.split(".").pop()?.toLowerCase() ?? ""
        if (MIME_TYPES[ext]) return MIME_TYPES[ext]
    }
    return null
}

async function view(data: string, type: string, flags?: number) {
    const IntentLauncher = await import("expo-intent-launcher")
    await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
        data,
        type,
        ...(flags ? { flags } : {}),
    })
}

/** Scarica con la sessione del portale e apre il file. */
async function downloadAndOpen(getUrl: (api: any) => Promise<string>) {
    const file = await ApiService.downloadFile(getUrl)
    const type =
        mimeFromName(file.name) ?? file.type ?? "application/octet-stream"

    if (Platform.OS === "web") {
        const href = URL.createObjectURL(new Blob([file.bytes], { type }))
        const link = document.createElement("a")
        link.href = href
        link.download = file.name
        document.body.appendChild(link)
        link.click()
        link.remove()
        setTimeout(() => URL.revokeObjectURL(href), 60 * 1000)
        return
    }

    const { Directory, File, Paths } = await import("expo-file-system")
    // Resta solo l'ultimo file aperto: sono documenti personali.
    await clearDocuments()
    const folder = new Directory(Paths.cache, FOLDER)
    folder.create({ intermediates: true, idempotent: true })
    const target = new File(folder, file.name)
    target.write(new Uint8Array(file.bytes))
    try {
        await view(target.contentUri, type, 1) // FLAG_GRANT_READ_URI_PERMISSION
    } catch (e) {
        console.warn("apertura documento:", e)
        throw new Error(testi.documents.nessunaAppInstallataPuoAprire)
    }
}

/** Cancella i documenti scaricati (anche all'uscita dall'account). */
export async function clearDocuments() {
    if (Platform.OS === "web") return
    try {
        const { Directory, Paths } = await import("expo-file-system")
        const folder = new Directory(Paths.cache, FOLDER)
        if (folder.exists) folder.delete()
    } catch (e) {
        console.warn("pulizia documenti:", e)
    }
}

/** Due fallimenti sullo stesso file, con la rete a posto: qualcosa non va. */
async function watched(subject: string, open: () => Promise<void>) {
    try {
        await open()
        Feedback.fileAperto(subject)
    } catch (e) {
        const expected =
            isNetworkError(e) ||
            isExpectedRefusal(e) ||
            /^Nessuna app/.test(String((e as any)?.message))
        if (!expected) {
            Feedback.fileFallito(subject, String((e as any)?.message ?? e))
        }
        throw e
    }
}

/** Apre un link restituito da Axios. */
export const openDocument = (link: string, name = "") =>
    watched(name || link.split("?")[0].slice(-80), () => openLink(link, name))

async function openLink(link: string, name: string) {
    let url = link
    const expired = isExpired(url)
    if (expired) url = await ApiService.renewFileLink(url)
    if (needsWebSession(url)) return downloadAndOpen(async () => url)

    const queryName = /[?&]filename=([^&]+)/i.exec(url)
    const type = mimeFromName(
        name,
        safeDecode(url).split("?")[0],
        queryName ? safeDecode(queryName[1]) : "",
    )
    if (Platform.OS === "android" && type) {
        try {
            await view(url, type)
            return
        } catch (e) {
            console.warn("Nessuna app per", type, "- apro il browser:", e)
        }
    }
    if (expired) await openLinkAfterWait(url, testi.documents.documentoPronto)
    else await Linking.openURL(url)
}

/** PDF della pagella: link di Axios se c'e', altrimenti stampa dal portale. */
export async function openPagella(periodo: string, url: string | null) {
    if (url) return openDocument(url, "pagella " + periodo + ".pdf")
    return watched("pagella " + periodo, () =>
        downloadAndOpen(async (api) => {
            const nome = (t: string) =>
                t
                    .replace(/\(.*\)/, "")
                    .trim()
                    .toUpperCase()
            const pagelle: string[] = await api.getOpzioni("pagelle")
            const i = pagelle.findIndex((p) => nome(p) === nome(periodo))
            if (i < 0)
                throw new Error(
                    testi.documents.stampaDellaPagellaNonDisponibile,
                )
            return api.web.getPagellaPdfUrl(i)
        }),
    )
}

export const documentError = (e: unknown): string =>
    friendlyError(e, testi.documents.ilDocumentoNonSiE)
