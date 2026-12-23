// Riconosce i due tipi di link ai file che Axios restituisce.

/**
 * File serviti dal portale: senza cookie di sessione (cioe' aperti nel
 * browser) rispondono "Si e' verificato un problema con la risorsa cercata".
 */
export const needsWebSession = (url: string): boolean =>
    /^https:\/\/registrofamiglie\.axioscloud\.it\/Handlers\//i.test(url)

/** Link firmati (allegati delle circolari): validi solo per un po'. */
export function isExpired(url: string, now = Date.now()): boolean {
    const match = /[?&]temp_url_expires=(\d+)/.exec(url)
    return !!match && Number(match[1]) * 1000 < now + 60 * 1000
}

const decode = (text: string) => {
    try {
        return decodeURIComponent(text.replace(/\+/g, " "))
    } catch {
        return text
    }
}

export interface FileAttributes {
    dataRoot: string
    dataFolder: string
    dataFilename: string
    dataSourceFilename: string
}

/**
 * Dal link firmato ricava i dati per chiederne uno nuovo:
 * .../axios/<scuola>/<cartella>/SD|3|987|<file>?...&filename=<nome>
 */
export function signedFileAttributes(url: string): FileAttributes | null {
    const match = /\/axios\/([^/?]+)\/([^?]+\/)([^/?]+)\?(.*)$/.exec(url)
    if (!match) return null
    const name = /(?:^|&)filename=([^&]*)/.exec(match[4])
    return {
        dataRoot: decode(match[1]),
        dataFolder: decode(match[2]),
        dataFilename: decode(match[3]).split("|").pop() as string,
        dataSourceFilename: name ? decode(name[1]) : "",
    }
}

/** Nome del file dall'intestazione Content-Disposition, adatto al disco. */
export function fileNameFrom(disposition: string | null): string {
    const match = /filename="?([^";]+)"?/i.exec(disposition ?? "")
    const clean = decode(match?.[1] ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^A-Za-z0-9._-]+/g, "_")
        .replace(/^[._]+/, "")
    return clean.slice(-100) || "documento.pdf"
}
