import fs from "fs"
import path from "path"
import { fileURLToPath } from "url"
import { AxiosAPI } from "../api/index.js"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const credentials = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, "../credentials.json"), "utf8"),
)

const DASHBOARD =
    "https://registrofamiglie.axioscloud.it/Pages/SD/SD_Dashboard.aspx"
const LIB_SRC = path.resolve(
    "E:/Simone/dev/RegistroElettronicoAxiosAPI/src/web/utils/getDownloadLink.js",
)
const SRC = `file:///E:/Simone/dev/RegistroElettronicoAxiosAPI/src/web/utils/getDownloadLink.js`

const attrs = {
    dataRoot: "root",
    dataFolder: "folder",
    dataFilename: "file.pdf",
    dataSourceFilename: "file.pdf",
}

let failures = 0
async function expectError(label, headers, pattern) {
    try {
        await handleFileDownload(attrs, DASHBOARD, { headers })
        console.log(`FAIL ${label}: no error thrown`)
        failures++
    } catch (e) {
        const ok = pattern.test(e.message)
        console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${e.message}`)
        if (!ok) failures++
    }
}

let handleFileDownload = null
if (fs.existsSync(LIB_SRC)) {
    ;({ default: handleFileDownload } = await import(SRC))
    await expectError("no-session", {}, /No valid web session available/)
    await expectError(
        "session-null",
        { cookie: "ASP.NET_SessionId=null", RVT: null, referer: undefined },
        /No valid web session available/,
    )
    await expectError(
        "session-missing",
        { cookie: null, RVT: null, referer: null },
        /No valid web session available/,
    )
} else {
    console.log(
        "SKIP: library source not found, session validation checks skipped",
    )
}

console.log("\n--- E2E: login -> toWEBSession -> web.get(comunicazioni) ---")
const api = new AxiosAPI()
await api.login(
    credentials.codiceFiscale,
    credentials.codiceUtente,
    credentials.password,
)
await api.web.toWEBSession()

const result = await api.web.get("comunicazioni")
const items = Array.isArray(result)
    ? result
    : result?.items || result?.comunicazioni || []
const links = items
    .flatMap((i) => (i.allegati || []).map((a) => a.downloadLink))
    .filter((l) => typeof l === "string" && l.length > 0)
console.log(
    `items: ${items.length}, attachments with downloadLink: ${links.length}`,
)
if (links.length === 0) {
    console.log("FAIL: no downloadLink produced")
    failures++
} else {
    console.log(`PASS sample downloadLink: ${links[0].slice(0, 120)}`)
}

console.log(
    failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`,
)
process.exit(failures === 0 ? 0 : 1)
