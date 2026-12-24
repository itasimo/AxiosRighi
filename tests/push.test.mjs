// Regole delle notifiche: stessi casi in TypeScript e in Kotlin.
//   npm run test:push                  prova rules.ts e prepara i casi
//   gradlew :app:testReleaseUnitTest   (in android/) prova PushRules.kt
// Testi inventati, nel formato visto nelle notifiche vere.
import assert from "node:assert/strict"
import { mkdirSync, writeFileSync } from "node:fs"
import { test } from "node:test"
import { registerHooks } from "node:module"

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
const { DEFAULT_PREFERENCES, decide, pushRules } =
    await import("../src/push/rules.ts")

const n = (title, body = "", data = {}) => ({ title, body, data })
const actions = (a) => ({
    appActions: JSON.stringify({
        appId: "FAM_APP",
        actions: [{ appAction: a }],
    }),
})
const COMPITO =
    "É stato inserito il seguente compito nella classe 1AXXX LICEO DI PROVA N.T. - STORIA"

// notifica, tipo, si mostra?, titolo, testo (assenti = quelli di Axios)
const CASES = [
    [
        n("RE - Compiti 1AXXX - STORIA", COMPITO),
        "compiti",
        true,
        "Nuovo compito di Storia",
        "Tocca per vedere cosa c'è da fare.",
    ],
    [
        n("RE - Compiti 1AXXX - STORIA"),
        "compiti",
        true,
        "Nuovo compito di Storia",
        "Tocca per vedere cosa c'è da fare.",
    ],
    [
        n("RE - Compiti 1AXXX - LINGUA E CULTURA - INGLESE", COMPITO),
        "compiti",
        true,
        "Nuovo compito di Lingua e cultura - inglese",
        "Tocca per vedere cosa c'è da fare.",
    ],
    [
        n("RE - Compiti 1AXXX - ATTIVITÀ MOTORIA"),
        "compiti",
        true,
        "Nuovo compito di Attività motoria",
        "Tocca per vedere cosa c'è da fare.",
    ],
    [
        n("RE - Compiti 1AXXX - Fisica"),
        "compiti",
        true,
        "Nuovo compito di Fisica",
        "Tocca per vedere cosa c'è da fare.",
    ],
    [
        n("Compiti"),
        "compiti",
        true,
        "Nuovo compito",
        "Tocca per vedere cosa c'è da fare.",
    ],
    [
        n("Avviso", COMPITO),
        "compiti",
        true,
        "Nuovo compito",
        "Tocca per vedere cosa c'è da fare.",
    ],
    [
        n(
            "RE - Argomento 1AXXX - FISICA",
            "É stato inserito il seguente argomento nella 1AXXX",
        ),
        "argomenti",
        false,
        "Nuovo argomento di Fisica",
        "Tocca per vedere cosa avete fatto a lezione.",
    ],
    // L'azione di Axios vale piu' delle parole.
    [n("Compiti e voti", "", { appAction: "ApriVoti" }), "voti", true],
    [n("Avviso", "x", actions("ApriComunicazioni")), "comunicazioni", true],
    [n("Avviso", "x", actions("ApriNote")), "note", true],
    [n("Avviso", "x", actions("ApriAssenze")), "assenze", true],
    [n("Avviso", "x", actions("ApriAutorizzazioni")), "permessi", true],
    [n("Avviso", "x", actions("ApriPagella")), "pagella", true],
    [n("Avviso", "x", actions("ApriColloqui")), "altro", true],
    // Il titolo vale piu' del testo.
    [n("Circolare 12", "Compiti delle vacanze e voti"), "comunicazioni", true],
    [n("Nuovo voto", "x"), "voti", true],
    [n("Nota disciplinare", "x"), "note", true],
    [n("Nuova annotazione", "x"), "note", true],
    [n("Assenza da giustificare", "x"), "assenze", true],
    // Sconosciute: com'erano.
    [n("Buone feste", "$1 {materia} testo libero"), "altro", true],
    [n("", ""), "altro", true],
    [n("Avviso", "x", { appAction: "ApriNuovaSezione" }), "altro", true],
]

const off = (type) => ({
    ...DEFAULT_PREFERENCES,
    types: { ...DEFAULT_PREFERENCES.types, [type]: false },
})
const TABLES = {
    predefinite: DEFAULT_PREFERENCES,
    "senza compiti": off("compiti"),
    "senza altro": off("altro"),
    "tutto spento": { ...DEFAULT_PREFERENCES, all: false },
}

test("tipo, testo e scelta", () => {
    const table = pushRules(DEFAULT_PREFERENCES)
    for (const [input, type, show, title, body] of CASES)
        assert.deepEqual(
            decide(table, input),
            {
                type,
                show,
                title: title ?? input.title,
                body: body ?? input.body,
            },
            input.title,
        )
})

test("interruttori", () => {
    const [compito] = CASES[0]
    const voto = n("Nuovo voto")
    const ignota = n("Buone feste")
    const shown = (prefs) =>
        [compito, voto, ignota].map((x) => decide(pushRules(prefs), x).show)
    assert.deepEqual(shown(TABLES["senza compiti"]), [false, true, true])
    assert.deepEqual(shown(TABLES["senza altro"]), [true, true, false])
    assert.deepEqual(shown(TABLES["tutto spento"]), [false, false, false])
})

test("casi per Kotlin", () => {
    const dir = new URL("../android/app/build/", import.meta.url)
    mkdirSync(dir, { recursive: true })
    const out = Object.entries(TABLES).map(([name, prefs]) => {
        const rules = pushRules(prefs)
        return {
            name,
            rules,
            cases: CASES.map(([input]) => ({
                input,
                expected: decide(rules, input),
            })),
        }
    })
    writeFileSync(new URL("push-cases.json", dir), JSON.stringify(out))
})
