// Prove del worker "update" senza rete: GitHub e D1 sono finti.
// npm run test:worker
import assert from "node:assert/strict"
import { DatabaseSync } from "node:sqlite"
import { beforeEach, test } from "node:test"
import worker from "../server/worker.js"

const KEY = "chiave-di-prova"
const FCM = "com.axiositalia.re.family"
const MCS = "com.axios.righi"
const release = (tag, extra = {}) => ({
    tag_name: tag,
    prerelease: /dev|preview/.test(tag),
    body: "Note",
    assets: [
        { id: 11, name: `AxiosRighi-${tag}-FCM-${FCM}.apk` },
        { id: 12, name: `AxiosRighi-${tag}-MCS-${MCS}.apk` },
    ],
    ...extra,
})

/** D1 minimo sopra node:sqlite. */
function d1() {
    const db = new DatabaseSync(":memory:")
    const statement = (sql, args = []) => ({
        bind: (...values) => statement(sql, values),
        run: async () => db.prepare(sql).run(...args),
        all: async () => ({ results: db.prepare(sql).all(...args) }),
    })
    return {
        prepare: (sql) => statement(sql),
        batch: async (list) => {
            for (const s of list) await s.run()
        },
    }
}

let env, calls, releases, files
beforeEach(() => {
    calls = []
    files = {}
    releases = [
        release("v1.0.14-dev.1"),
        release("v1.0.13", { body: "Novità\n[obbligatorio]\nAltro" }),
        release("v1.0.12"),
    ]
    env = {
        GITHUB_PAT: "x",
        GITHUB_OWNER: "o",
        GITHUB_REPO: "r",
        LOGS_GITHUB_PAT: "y",
        LOGS_OWNER: "o",
        LOGS_REPO: "logs",
        LOG_KEY: KEY,
        ALLOWED_ORIGINS: "https://app.test",
        DB: d1(),
    }
    globalThis.fetch = async (url, init = {}) => {
        const { pathname } = new URL(url)
        calls.push({ url: String(url), init })
        const reply = (body, status = 200) =>
            new Response(JSON.stringify(body), { status })
        if (pathname.endsWith("/releases")) return reply(releases)
        if (pathname.includes("/releases/assets/")) return new Response("apk")
        if (pathname.includes("/contents/")) {
            if (init.method !== "PUT") return reply({}, 404)
            files[pathname] = Buffer.from(
                JSON.parse(init.body).content,
                "base64",
            ).toString()
            return reply({}, 201)
        }
        if (pathname.endsWith("/issues")) return reply({ number: 7 }, 201)
        throw new Error("fetch inattesa: " + url)
    }
})

const call = (path, { method = "GET", body, key = KEY } = {}) =>
    worker.fetch(
        new Request("https://worker.test" + path, {
            method,
            headers: key ? { "X-Log-Key": key } : {},
            body:
                body === undefined || typeof body === "string"
                    ? body
                    : JSON.stringify(body),
        }),
        env,
    )
const post = (path, body, extra) =>
    call(path, { method: "POST", body, ...extra })

test("aggiornamenti: ogni app riceve il suo APK e il suo canale", async () => {
    const get = async (query) => (await call("/api/latest-apk?" + query)).json()
    const fcm = await get("package=" + FCM)
    assert.equal(fcm.version, "1.0.13")
    assert.match(fcm.apkUrl, /assetId=11$/)
    assert.equal(fcm.mandatory, true)
    assert.doesNotMatch(fcm.releaseNotes, /obbligatorio/)
    assert.match((await get("package=" + MCS)).apkUrl, /assetId=12$/)
    const dev = await get(`package=${FCM}&channel=development`)
    assert.equal(dev.version, "1.0.14-dev.1")
    assert.equal(dev.mandatory, false)
    assert.equal((await get("package=altro.pacchetto")).apkUrl, "")
    assert.equal((await call("/api/latest-apk", { key: "" })).status, 401)
})

test("download: solo con la chiave e solo un numero come id", async () => {
    const ok = await call("/api/download-apk?assetId=11")
    assert.equal(await ok.text(), "apk")
    calls = []
    for (const id of ["../../../user", "11/../..", "", "1a"]) {
        const res = await call(
            "/api/download-apk?assetId=" + encodeURIComponent(id),
        )
        assert.equal(res.status, 400, id)
    }
    const noKey = await call("/api/download-apk?assetId=11", { key: "" })
    assert.equal(noKey.status, 401)
    assert.equal(calls.length, 0)
})

const report = (extra) => ({
    id: "abcdef-123456",
    message: "Prova",
    createdAt: Date.UTC(2026, 11, 24),
    breadcrumbs: [
        { t: Date.UTC(2026, 11, 24), cat: "app", msg: "ciao @tizio" },
    ],
    ...extra,
})
const issue = () =>
    JSON.parse(calls.find((c) => c.url.endsWith("/issues")).init.body)

test("feedback: il testo arriva, senza avvisare altri utenti", async () => {
    const res = await post(
        "/logs",
        report({
            feedback: "Non va\n<img src=x> @tizio",
            password: "segreta",
            anomaly: {
                motivo: "voti-spariti",
                atteso: 7,
                ricevuto: "0 | @tizio",
            },
        }),
    )
    assert.equal(res.status, 201)
    assert.deepEqual(issue().labels, ["feedback", "android"])
    assert.match(issue().body, /\| atteso \| 7 \|/)
    assert.match(issue().body, /> Non va\n> &lt;img/)
    assert.doesNotMatch(issue().body, /@tizio/)
    assert.doesNotMatch(Object.values(files)[0], /segreta/)
})

test("log dev: solo file; con feedback anche la issue", async () => {
    await post("/logs", report({ dev: true }))
    assert.match(Object.keys(files)[0], /logs-dev\/2026-12-24/)
    assert.ok(!calls.some((c) => c.url.endsWith("/issues")))
    await post("/logs", report({ dev: true, feedback: "ciao" }))
    assert.equal(issue().labels[0], "feedback")
})

test("segnalazioni non valide o troppe", async () => {
    assert.equal((await post("/logs", "{")).status, 400)
    for (const extra of [{ id: "../x" }, { createdAt: 1e300 }, { message: 1 }])
        assert.equal((await post("/logs", report(extra))).status, 400)
    assert.equal((await post("/logs", report(), { key: "no" })).status, 401)
    env.LOG_LIMITER = { limit: async () => ({ success: false }) }
    assert.equal((await post("/logs", report())).status, 429)
    assert.equal(calls.length, 0)
})

test("conteggio: totali giusti e solo versioni pubblicate", async () => {
    const count = async (body) => (await post("/conteggio", body)).status
    const nuovo = { app: "android", versione: "1.0.12", origine: "nuovo" }
    assert.equal(await count(nuovo), 204)
    assert.equal(await count(nuovo), 204)
    assert.equal(
        await count({ app: "android", versione: "1.0.13", da: "1.0.12" }),
        204,
    )
    assert.equal(
        await count({ app: "pwa-ios", versione: "web", origine: "reset" }),
        204,
    )
    assert.equal(await count({ ...nuovo, versione: "9.9.9" }), 400)
    assert.equal(await count({ ...nuovo, app: "altro" }), 400)
    assert.equal(await count({ ...nuovo, origine: "x" }), 400)

    await worker.scheduled({}, env)
    const text = Object.values(files)[0]
    assert.match(text, /Totale \(senza le build dev\): \*\*3\*\*/)
    assert.match(text, /\| android \| 1\.0\.12 \| 1 \|/)
    assert.match(text, /\| android \| 1\.0\.13 \| 1 \|/)
    assert.match(text, /con il reset \| 1 \|/)
})
