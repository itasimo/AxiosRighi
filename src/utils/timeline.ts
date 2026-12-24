// La timeline "mobile" ha gli stessi eventi di quella del portale ma con una
// richiesta sola, invece di aprire una sessione web. Qui prende la forma che
// usa la Home.

import testi from "../testi/it.json"

const t = testi.timeline
const text = (value: unknown): string =>
    String(value ?? "")
        .replace(/<[^>]+>/g, " ")
        .replace(/&nbsp;/g, " ")
        .replace(/[ \t]+/g, " ")
        .trim()

export function timelineEvent(e: any): any {
    const titolo = text(e?.titolo)
    const sotto = text(e?.sottoTitolo)
    const descrizione = text(e?.descrizione) || null
    const base = { data: e?.data, tipo: e?.tipo, ora: [null, null] }
    switch (e?.tipo) {
        case "Argomento":
            return {
                ...base,
                titolo: t.argomento.replace("{materia}", sotto),
                descrizione,
            }
        case "Compito": {
            const verifica = e.subTipo === "Verifica"
            return {
                ...base,
                tipo: verifica ? "Verifica" : "Compito",
                titolo: (verifica ? t.verifica : t.compito).replace(
                    "{materia}",
                    sotto,
                ),
                descrizione,
            }
        }
        case "Voto":
            return {
                ...base,
                titolo: t.voto.replace("{materia}", titolo),
                descrizione:
                    [sotto, descrizione].filter(Boolean).join(" - ") || null,
            }
        case "Nota": {
            const tipo = /^annotazione/i.test(titolo) ? "Annotazione" : "Nota"
            return {
                ...base,
                tipo,
                titolo: descrizione
                    ? t.nota
                          .replace("{titolo}", titolo || tipo)
                          .replace("{docente}", descrizione)
                    : titolo || tipo,
                descrizione: sotto || null,
            }
        }
        case "Assenza": {
            if (!e.subTipo || e.subTipo === "Assenza" || e.subTipo === "Tutte")
                return { ...base, titolo: t.assente, descrizione }
            return {
                ...base,
                tipo: e.subTipo,
                ora: [
                    e?.ora?.[0] || null,
                    String(e?.ora?.[1] ?? "").slice(0, 5) || null,
                ],
                titolo: null,
                descrizione,
            }
        }
        default:
            return { ...base, titolo: titolo || sotto || null, descrizione }
    }
}
