// Tutti i testi dell'app stanno in it.json: nel codice non se ne scrivono
// (lo controlla tests/testi.test.mjs).
import testi from "./it.json"

export { testi }

/** Sostituisce {nome} con i valori; null, undefined e booleani: niente. */
export const riempi = (testo: string, valori: Record<string, unknown>) =>
    testo.replace(/\{(\w+)\}/g, (tutto, nome) => {
        if (!(nome in valori)) return tutto
        const v = valori[nome]
        return v == null || typeof v === "boolean" ? "" : String(v)
    })
