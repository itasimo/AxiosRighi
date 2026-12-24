import assert from "node:assert/strict"
import test from "node:test"
import {
    isMaintenance,
    reopensAt,
    watchMaintenance,
} from "../src/utils/maintenance.ts"

const AVVISO =
    "<title>Axios - Orari Chiusura</title> interventi di manutenzione"
const url = (n) => `https://ws${n}.axioscloud.it/webservice/x`
let calls = []
let reply = () => new Response("ok")
globalThis.fetch = async (u) => {
    calls.push(u)
    return reply(u)
}
watchMaintenance()
const chiuso = () =>
    new Response(AVVISO, { status: 503, headers: { "retry-after": "3600" } })

test("l'avviso diventa un errore riconoscibile, con l'ora", async () => {
    reply = chiuso
    await assert.rejects(fetch(url("a")), isMaintenance)
    assert.ok(Math.abs(reopensAt() - Date.now() - 3600_000) <= 31_000)
    // Subito dopo non si richiede di nuovo.
    calls = []
    await assert.rejects(fetch(url("a")), isMaintenance)
    assert.equal(calls.length, 0)
})

test("un altro 503, o un altro sito, passa com'e'", async () => {
    reply = () => new Response("Service Unavailable", { status: 503 })
    assert.equal((await fetch(url("b"))).status, 503)
    reply = chiuso
    assert.equal((await fetch("https://example.com/")).status, 503)
})

test("risposta normale ancora leggibile", async () => {
    reply = () => new Response("dati")
    assert.equal(await (await fetch(url("c"))).text(), "dati")
})

test("browser senza CORS: chiede l'avviso senza credenziali", async () => {
    globalThis.document = {}
    calls = []
    reply = (u) => {
        if (/Login2/.test(u)) throw new TypeError("Failed to fetch")
        return chiuso()
    }
    const login = "https://wsd.axioscloud.it/webservice/Login2?json=segreto"
    await assert.rejects(fetch(login), isMaintenance)
    assert.equal(calls.length, 2)
    assert.doesNotMatch(calls[1], /segreto/)
    // Axios raggiungibile: resta l'errore di rete.
    reply = (u) => {
        if (/Login2/.test(u)) throw new TypeError("Failed to fetch")
        return new Response("ok")
    }
    await assert.rejects(
        fetch(login.replace("wsd", "wse")),
        (e) => !isMaintenance(e),
    )
    delete globalThis.document
})
