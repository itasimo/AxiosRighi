const fs = require("fs")
const path = require("path")
const { AxiosAPI } = require("../api/index.js")

async function testAPI() {
    console.log("=== PHASE 1: API VERIFICATION & INTEGRATION TEST ===\n")

    // 1. Read credentials securely from credentials.json
    const credsPath = path.resolve(__dirname, "../credentials.json")
    if (!fs.existsSync(credsPath)) {
        console.error("ERROR: credentials.json not found at", credsPath)
        process.exit(1)
    }

    const credentials = JSON.parse(fs.readFileSync(credsPath, "utf8"))
    const { codiceFiscale, codiceUtente, password } = credentials

    console.log(
        `Authenticating with school code: ${codiceFiscale}, user: ${codiceUtente}...`,
    )

    // 2. Instantiate and authenticate against ./api/index.js
    const api = new AxiosAPI()

    try {
        const loginRes = await api.login(codiceFiscale, codiceUtente, password)
        console.log("Login successful!")
        console.log("Session Info:", {
            isLoggedIn: api.isLoggedIn,
            codiceFiscale: api.codiceFiscale,
            studentInfo: api.studentInfo
                ? {
                      nome: api.studentInfo.nome,
                      cognome: api.studentInfo.cognome,
                      classe: api.studentInfo.classe,
                  }
                : null,
            usersessionPreview: api.usersession
                ? `${api.usersession.substring(0, 10)}...`
                : null,
        })

        // 3. Helper wrappers matching Master Implementation Directive
        const client = {
            getCompiti: () => api.get("compiti"),
            getVerifiche: () => api.get("verifiche"),
            getVoti: () => api.get("voti"),
            getNote: async () => {
                const raw = await api.get("note")
                // Extract official disciplinary notes (tipo !== 'Annotazione' or disciplinary)
                const allNotes = []
                if (Array.isArray(raw)) {
                    for (const q of raw) {
                        if (q.note && Array.isArray(q.note)) {
                            allNotes.push(
                                ...q.note.map((n) => ({
                                    ...n,
                                    quadrimestre: q.quadrimestre,
                                })),
                            )
                        } else if (q.nota) {
                            allNotes.push(q)
                        }
                    }
                }
                return allNotes.filter(
                    (n) =>
                        (n.tipoNota || "")
                            .toLowerCase()
                            .includes("disciplinar") ||
                        n.tipo === "Disciplinare" ||
                        (n.tipoNota &&
                            !n.tipoNota.toLowerCase().includes("annotazione")),
                )
            },
            getAnnotazioni: async () => {
                const raw = await api.get("note")
                const allNotes = []
                if (Array.isArray(raw)) {
                    for (const q of raw) {
                        if (q.note && Array.isArray(q.note)) {
                            allNotes.push(
                                ...q.note.map((n) => ({
                                    ...n,
                                    quadrimestre: q.quadrimestre,
                                })),
                            )
                        } else if (q.nota) {
                            allNotes.push(q)
                        }
                    }
                }
                return allNotes.filter(
                    (n) =>
                        (n.tipoNota || "")
                            .toLowerCase()
                            .includes("annotazione") ||
                        (n.tipo || "").toLowerCase().includes("annotazione"),
                )
            },
            getComunicazioniMobile: () => api.get("comunicazioni"),
            getComunicazioniWebArchive: async (page = 1) => {
                await api.web.toWEBSession()
                return api.web.get("comunicazioni", { page })
            },
            getDocumenti: async () => {
                await api.web.toWEBSession()
                return api.web.get("documenti")
            },
            getPagoscuola: async () => {
                await api.web.toWEBSession()
                return api.web.get("pagoscuola")
            },
            getLibri: async () => {
                await api.web.toWEBSession()
                return api.web.get("libri")
            },
            getOrario: () => api.get("orario"),
        }

        console.log("\n--- Testing Directive Named Helper Functions ---")
        const compiti = await client.getCompiti()
        console.log(`getCompiti(): returned ${compiti.length} items`)

        const voti = await client.getVoti()
        console.log(`getVoti(): returned ${voti.length} items`)

        const note = await client.getNote()
        console.log(
            `getNote() (Official disciplinary notes): returned ${note.length} items`,
        )

        const annotazioni = await client.getAnnotazioni()
        console.log(
            `getAnnotazioni() (Classroom log entries): returned ${annotazioni.length} items`,
        )

        const comunicazioniMobile = await client.getComunicazioniMobile()
        console.log(
            `getComunicazioniMobile(): returned ${comunicazioniMobile.length} items`,
        )

        const comunicazioniWeb = await client.getComunicazioniWebArchive(1)
        console.log(
            `getComunicazioniWebArchive(1): returned ${comunicazioniWeb.length} items`,
        )

        const documenti = await client.getDocumenti()
        console.log(`getDocumenti(): returned ${documenti.length} items`)

        const pagoscuola = await client.getPagoscuola()
        console.log(
            `getPagoscuola(): returned ${Object.keys(pagoscuola).length} keys`,
        )

        const libri = await client.getLibri()
        console.log(`getLibri(): returned ${libri.length} items`)

        console.log("\n=== API VERIFICATION COMPLETED SUCCESSFULLY ===")
    } catch (e) {
        console.error("Fatal Login / API Error:", e)
        process.exit(1)
    }
}

testAPI()
