// @ts-nocheck
// Conteggio anonimo delle installazioni (POST /conteggio).
// Nel database (D1, binding DB) ci sono solo totali: nessuna riga per
// persona, nessuna data, IP o identificativo. Una volta a settimana i totali
// vengono scritti in un file del repo dei log.

const APPS = ["android", "android-dev", "pwa-ios", "pwa-altro"]
const ORIGINI = ["nuovo", "reset", "esistente"]
const VERSIONE = /^(web|\d{1,3}\.\d{1,3}\.\d{1,3})$/
/** La chiave dell'app non e' segreta: un limite alle righe che si creano. */
const MAX_RIGHE = 300
export const FILE = "statistiche/installazioni.md"

const CREA =
    "CREATE TABLE IF NOT EXISTS totali (chiave TEXT PRIMARY KEY, n INTEGER NOT NULL)"
const PIU =
    "INSERT INTO totali (chiave, n) SELECT ?1, 1 WHERE (SELECT COUNT(*) FROM totali) < " +
    MAX_RIGHE +
    " OR EXISTS (SELECT 1 FROM totali WHERE chiave = ?1) ON CONFLICT(chiave) DO UPDATE SET n = n + 1"
const MENO = "UPDATE totali SET n = n - 1 WHERE chiave = ?1 AND n > 0"

/**
 * Restituisce lo stato HTTP. `versioni`: Set delle versioni pubblicate, cosi'
 * nessuno puo' riempire la tabella con versioni inventate.
 */
export async function conta(dati, db, versioni) {
    const { app, versione, da, origine } = dati || {}
    if (!APPS.includes(app) || !VERSIONE.test(String(versione))) return 400
    const aggiornamento = da !== undefined
    if (aggiornamento ? !VERSIONE.test(String(da)) : !ORIGINI.includes(origine))
        return 400
    const nota = (v) => v === "web" || versioni.has(v)
    if (!nota(versione) || (aggiornamento && !nota(da))) return 400
    await db.prepare(CREA).run()
    const righe = [db.prepare(PIU).bind(`app|${app}|${versione}`)]
    if (aggiornamento) righe.push(db.prepare(MENO).bind(`app|${app}|${da}`))
    // Contatore separato, non incrociabile con app e versione.
    else if (app !== "android-dev")
        righe.push(db.prepare(PIU).bind(`origine|${origine}`))
    await db.batch(righe)
    return 204
}

export async function riepilogo(db) {
    await db.prepare(CREA).run()
    const { results } = await db
        .prepare("SELECT chiave, n FROM totali WHERE n > 0 ORDER BY chiave")
        .all()
    const app = results
        .filter((r) => r.chiave.startsWith("app|"))
        .map((r) => [...r.chiave.split("|").slice(1), r.n])
    const origine = (nome) =>
        results.find((r) => r.chiave === "origine|" + nome)?.n ?? 0
    const totale = app
        .filter(([tipo]) => tipo !== "android-dev")
        .reduce((somma, [, , n]) => somma + n, 0)
    return [
        "# Installazioni",
        "",
        `Totale (senza le build dev): **${totale}**`,
        "",
        "| App | Versione | Installazioni |",
        "|---|---|---|",
        ...app.map(([tipo, versione, n]) => `| ${tipo} | ${versione} | ${n} |`),
        "",
        "| Come sono entrati | |",
        "|---|---|",
        `| Primo accesso con la propria password | ${origine("nuovo")} |`,
        `| Primo accesso con il reset | ${origine("reset")} |`,
        `| Già dentro prima del conteggio | ${origine("esistente")} |`,
        "",
        "Solo totali anonimi. Sono installazioni, non persone: chi reinstalla o usa due dispositivi conta di nuovo, chi disinstalla resta contato.",
        "",
    ].join("\n")
}

/** Scrive i totali nel repo dei log, se sono cambiati. */
export async function salvaRiepilogo(env, headers, toBase64) {
    const url = `https://api.github.com/repos/${env.LOGS_OWNER}/${env.LOGS_REPO}/contents/${FILE}`
    const content = toBase64(await riepilogo(env.DB))
    const attuale = await fetch(url, { headers })
    if (!attuale.ok && attuale.status !== 404)
        throw new Error("riepilogo: lettura " + attuale.status)
    const file = attuale.ok ? await attuale.json() : null
    if (file && file.content.replace(/\s/g, "") === content) return
    const res = await fetch(url, {
        method: "PUT",
        headers,
        body: JSON.stringify({
            message: "Statistiche settimanali",
            content,
            ...(file ? { sha: file.sha } : {}),
        }),
    })
    if (!res.ok) throw new Error("riepilogo: scrittura " + res.status)
}
