// npm run installazioni: quante installazioni ci sono adesso (totali anonimi
// dal database del worker) e quante volte e' stato scaricato ogni APK.
import { execSync } from "node:child_process"
import { riepilogo } from "../server/conteggio.js"

const results = JSON.parse(
    execSync(
        'npx wrangler d1 execute axios-righi-conteggio --remote --json --command "SELECT chiave, n FROM totali WHERE n > 0 ORDER BY chiave"',
        { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
    ),
)[0].results
// La stessa tabella che il worker scrive nel repo dei log.
const db = {
    prepare: () => ({ run: async () => {}, all: async () => ({ results }) }),
}
console.log(await riepilogo(db))

const res = await fetch(
    "https://api.github.com/repos/itasimo/AxiosRighi/releases",
)
if (res.ok) {
    console.log("APK scaricati (compresi i tuoi, e chi aggiorna):")
    for (const r of await res.json())
        if (!r.prerelease)
            console.log(
                `  ${r.tag_name}: ${r.assets.reduce((n, a) => n + a.download_count, 0)}`,
            )
}
