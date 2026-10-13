import fs from "fs"
import path from "path"
import { fileURLToPath } from "url"
import { AxiosAPI } from "../api/index.js"
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const c = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, "../credentials.json"), "utf8"),
)
const api = new AxiosAPI()
await api.login(c.codiceFiscale, c.codiceUtente, c.password)
await api.web.toWEBSession(api.codiceFiscale, api.usersession)
const s = api.web.getSessionProps
const url =
    "https://registrofamiglie.axioscloud.it/Pages/COMMON_PAGOSCUOLA/COMMON_PAGOSCUOLA_Ajax_Get.aspx?action=PAGAMENTI"
for (const v of [
    "",
    "SI",
    "NO",
    "S",
    "N",
    "PAGATO",
    "NON PAGATO",
    "1",
    "0",
    "TUTTI",
]) {
    const res = await fetch(url, {
        method: "POST",
        headers: {
            accept: "application/json, text/javascript, */*; q=0.01",
            "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
            cookie: `ASP.NET_SessionId=${s.sessionID}`,
            referer: s.redirectUrl,
            RVT: s.axToken,
            "x-requested-with": "XMLHttpRequest",
        },
        body: new URLSearchParams({ fsStatoPag: v }).toString(),
    })
    const obj = JSON.parse(await res.text())
    const html = String(obj.json || "")
    const table = /id=.pagoscuola-pagamenti[\s\S]*?<\/table>/.exec(html)
    const rows = table ? (table[0].match(/<tr/gi) || []).length - 1 : 0
    console.log(
        `fsStatoPag=${JSON.stringify(v).padEnd(13)} errorcode=${obj.errorcode} tableRows=${rows} htmlLen=${html.length}`,
    )
}
