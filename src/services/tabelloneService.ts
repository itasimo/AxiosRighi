// Tabellone (sostituzioni / avvisi / agenda) service.
// Talks to a Google Apps Script web-app endpoint. The token embedded in the URL
// does not expire: the endpoint is only protected by CORS, so the naive Android
// fetch used by React Native bypasses it fine.

const CALLBACK_URL =
    "https://script.google.com/macros/s/AKfycbyOOHcTuJ1W5BmGXx3P4g2kBXulVFALwMehEC_TxGUdlNWXh0SD1Lck10Pwz5p4Ke0XDA/callback?nocache_id=6&token=AEDoMFiXE8nFwen7skmh6Fyh3dUA%3A1791273355516"

const REQUEST_BODY =
    "request=" +
    encodeURIComponent('["getInformazioni","[true]",null,[0],null,null,1,0]')

const REQUEST_HEADERS: Record<string, string> = {
    authority: "script.google.com",
    accept: "*/*",
    "accept-language": "en-US,en;q=0.9,it;q=0.8,it-IT;q=0.7",
    "cache-control": "no-cache",
    "content-type": "application/x-www-form-urlencoded;charset=UTF-8",
    cookie: "SOCS=CAISHAgCEhJnd3NfMjAyNTExMDYtMF9SQzEaAmVuIAEaBgiAnM_IBg; SEARCH_SAMESITE=CgQI7qEB; AEC=Aaa9EJpKZ3gcduFYSVp2CtrnD8NNmYBNTzPkhpaRVWt8Msj9YV3W01SEy2E; SID=g.a000Cwmcj_HHE2R2-zuZ2iGBX5fZ4Z5j_5QbH_VoodfeJBUfge6D-mkSdUl4IdbUzJi8Y1CTUwACgYKAcQSARUSFQHGX2Mi5J18v2ZiRhFL5DZ7njv4ixoVAUF8yKqwNupZIRlNiLEx7BFrMypF0076; Secure-1PSID=g.a000Cwmcj_HHE2R2-zuZ2iGBX5fZ4Z5j_5QbH_VoodfeJBUfge6Du80Z8vK2zlXGVF-wx_DhwAACgYKAc8SARUSFQHGX2MiLN-VGz6eyBKr5rmygonaqRoVAUF8yKosVWloH_g9xCDfDe-CJg2S0076; Secure-3PSID=g.a000Cwmcj_HHE2R2-zuZ2iGBX5fZ4Z5j_5QbH_VoodfeJBUfge6D82ADwbG0qjVSB2DhXNYxggACgYKAbQSARUSFQHGX2Mi9Xgvf_XWNdRC32ZaNPwWjRoVAUF8yKqMghl5ca5BuEDO7MLfmi3Y0076; HSID=A_i57NSM5JIVTj8lD; SSID=A5oZOjOYkVEmlAx7k; APISID=WGnur1dsA5IaGpO_/A1SL7_JZo_YqPYqLx; SAPISID=FuyWJGTCs2D0_9Rr/AhBSCcgkJTcSXH7-H; Secure-1PAPISID=FuyWJGTCs2D0_9Rr/AhBSCcgkJTcSXH7-H; Secure-3PAPISID=FuyWJGTCs2D0_9Rr/AhBSCcgkJTcSXH7-H; NID=CsIDCAES9AIBOxGDSMVgkrjjBqVmbizpA6Lxh_x5dcHNaDbOCyU3u67iSKRZDVY60qpsjVqov9kN46zshHahaa0UmqPX0J8H7cMMRD0vSjcpkOYGMB4GHTNiweWVECXQ4fOWlEYk6rId2DVWnHjVph5LFsDD4TxkXl_hqBTrHjZOBpoUI2i5V-AqixsjSgOt78-ZlqdDWyuH4gZNIFgijxP5AFsn1iKd9kc0MymlUM_SutsxyqtdAR0oJnfxpmMZtLmjvxwKkKBw6qjHhh4hOh9rkWMlWXcRBiVAwLjCDiiI7Zher7BjjIoMdkb1rA2xvi7u1_o6Oj6l93uwXRIaGeJ43k2jEUHYnl9zKCuTnSuVE5WbzVABqEPY6wCVuEReF_VQerJXX-5FNXBI3rXpp-XERRph32reFk1Ci-9CfFbjTBIAGjTKENz1M2cLgwoHsT1MvmjODI8Ui4LypE4LRRImv_paeELLn0E_AIuAM9KqL7hTvs96UXVvR7ooATJFAdKsB88mcem0YuX2DHYypbNYuowj_NPcSwrPP8YE7D4nYx9u41UAr3xDzE9T25UYEyae7p34rpCGGVWJueBEWZgiBpAB; SIDCC=AKEyXzVqhGbyzog51BQ7CQJyqtuVIKOWWxDpfCMYiqneLSfowiJE0Y30PKwN-iwrlR_Vy6yn; Secure-1PSIDCC=AKEyXzX0NYN4rwr_e0Z_pZlPYolmDbf-ZcEPrY7pmfdxduo0Hf-awIGyNuzudD9Xw4w6y_oT; Secure-3PSIDCC=AKEyXzUNj5mpYU7g8H0DO9qDNNxRkrysS6qcC5MeFiIIUbecC_zpuvUbFpSyQUaYwMK7e1rNMQ",
    origin: "https://script.google.com",
    pragma: "no-cache",
    referer:
        "https://script.google.com/macros/s/AKfycbyOOHcTuJ1W5BmGXx3P4g2kBXulVFALwMehEC_TxGUdlNWXh0SD1Lck10Pwz5p4Ke0XDA/exec",
    "sec-ch-ua": '"Chromium";v="137", "Not/A)Brand";v="24"',
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": '"Android"',
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "same-origin",
    "user-agent":
        "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36",
    "x-client-data": "CIKSywE=",
    "x-same-domain": "1",
}

export type TipologiaSostituzione =
    | "uscita_anticipata"
    | "entrata_posticipata"
    | "orario_modificato"
    | "docente_sostituto"

export interface Sostituzione {
    classe: string
    orario: string
    inCorso: boolean
    tipologia: TipologiaSostituzione
    docenteSostituto: string | null
    istruzioneOriginale: string
}

export interface TabelloneData {
    sostituzioni: Sostituzione[]
    avvisi: any[]
    agenda: any[]
    colloqui: any[]
    impegniPomeridiani: any[]
}

export interface TabelloneResult {
    timestamp: string
    metadati: {
        totaleSostituzioni: number
        totaleAvvisi: number
        totaleEventiAgenda: number
    }
    dati: TabelloneData
}

function determinaTipologia(testo: string): TipologiaSostituzione {
    const value = String(testo || "")
    const eUscita = /escono|uscita/i.test(value)
    const eEntrata = /entrano|entrata|ingresso/i.test(value)

    if (eUscita && eEntrata) return "orario_modificato"
    if (eUscita) return "uscita_anticipata"
    if (eEntrata) return "entrata_posticipata"
    return "docente_sostituto"
}

function formattaSostituzione(item: any): Sostituzione {
    const tipologia = determinaTipologia(item?.sostituto)
    const eSostituzioneDocente = tipologia === "docente_sostituto"

    return {
        classe: item?.classe ?? "",
        orario: item?.slot ?? "",
        inCorso: !!item?.imminente,
        tipologia,
        docenteSostituto: eSostituzioneDocente
            ? (item?.sostituto ?? null)
            : null,
        istruzioneOriginale: item?.sostituto ?? "",
    }
}

export const TabelloneService = {
    async fetchTabellone(): Promise<TabelloneResult> {
        const response = await fetch(CALLBACK_URL, {
            method: "POST",
            headers: REQUEST_HEADERS,
            body: REQUEST_BODY,
        })

        const rawText = await response.text()

        const lines = rawText
            .split("\n")
            .map((l) => l.trim())
            .filter(Boolean)
        const execLine = lines.find((line) => line.includes("op.exec"))
        if (!execLine)
            throw new Error(
                "Impossibile trovare la riga op.exec nella risposta",
            )

        const parsedExecLine = JSON.parse(execLine)
        const escapedJsonString = parsedExecLine[0][1][1]
        const rawData = JSON.parse(JSON.parse(escapedJsonString))

        const sostituzioni: Sostituzione[] = (rawData.sostituzioni || []).map(
            formattaSostituzione,
        )

        return {
            timestamp: new Date().toISOString(),
            metadati: {
                totaleSostituzioni: sostituzioni.length,
                totaleAvvisi: rawData.avvisi ? rawData.avvisi.length : 0,
                totaleEventiAgenda: rawData.agenda ? rawData.agenda.length : 0,
            },
            dati: {
                sostituzioni,
                avvisi: rawData.avvisi || [],
                agenda: rawData.agenda || [],
                colloqui: rawData.colloqui || [],
                impegniPomeridiani: rawData.impegniPomeridiani || [],
            },
        }
    },
}
