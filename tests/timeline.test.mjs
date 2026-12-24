import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test from "node:test"

// Metro legge i JSON da solo, Node vuole che sia dichiarato.
registerHooks({
    load: (url, context, next) =>
        next(
            url,
            url.endsWith(".json")
                ? { ...context, importAttributes: { type: "json" } }
                : context,
        ),
})
const { timelineEvent } = await import("../src/utils/timeline.ts")

const evento = (e) => {
    const { tipo, titolo, descrizione, ora } = timelineEvent(e)
    return [tipo, titolo, descrizione, ora]
}
const nessuna = [null, null]

test("gli eventi hanno la stessa forma del portale", () => {
    assert.deepEqual(
        evento({
            tipo: "Argomento",
            titolo: "",
            sottoTitolo: "STORIA",
            descrizione: "Roma",
            ora: ["2", ""],
        }),
        ["Argomento", "Argomento di STORIA", "Roma", nessuna],
    )
    assert.deepEqual(
        evento({
            tipo: "Compito",
            subTipo: "Verifica",
            sottoTitolo: "STORIA",
            descrizione: "Cap. 1",
        }),
        ["Verifica", "Verifica in classe di STORIA", "Cap. 1", nessuna],
    )
    assert.deepEqual(
        evento({
            tipo: "Compito",
            subTipo: "",
            sottoTitolo: "STORIA",
            descrizione: "Es. 1",
        }),
        ["Compito", "Compito per casa di STORIA", "Es. 1", nessuna],
    )
    assert.deepEqual(
        evento({
            tipo: "Voto",
            subTipo: "Orale",
            titolo: "STORIA",
            sottoTitolo: "7+",
            descrizione: "bene",
        }),
        ["Voto", "Valutazione di STORIA", "7+ - bene", nessuna],
    )
    assert.deepEqual(
        evento({
            tipo: "Nota",
            subTipo: "Classe",
            titolo: "Annotazione",
            sottoTitolo: "Uscita",
            descrizione: "ROSSI ANNA",
        }),
        ["Annotazione", "Annotazione di ROSSI ANNA", "Uscita", nessuna],
    )
    assert.deepEqual(
        evento({
            tipo: "Assenza",
            subTipo: "Ritardo",
            titolo: "",
            ora: ["1", "08:20:00"],
        }),
        ["Ritardo", null, null, ["1", "08:20"]],
    )
    assert.deepEqual(
        evento({
            tipo: "Assenza",
            subTipo: "Assenza",
            titolo: "",
            ora: ["", ""],
        }),
        ["Assenza", "Assente", null, nessuna],
    )
})
