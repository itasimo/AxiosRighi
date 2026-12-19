# Registro Axios Righi

App **non ufficiale** per consultare il registro elettronico Axios, pensata per gli studenti dell'IIS Falcone-Righi. Funziona su **Android** (app da installare) e su **iPhone / computer** (PWA dal browser).

> Progetto indipendente: non è affiliato, approvato o supportato da Axios Italia né dall'istituto. Usa gli stessi servizi del registro a cui accedi con le tue credenziali. I marchi appartengono ai rispettivi proprietari.

## Cosa fa

- **Home** con la giornata di oggi, timeline delle lezioni e verifiche in arrivo
- **Voti** con medie e simulatore della media
- **Compiti e verifiche** in vista calendario o lista, con sincronizzazione nel calendario del telefono
- **Comunicazioni**, **assenze** (con giustificazione), **note**, **annotazioni**, **argomenti delle lezioni**
- **Orario** della classe e **tabellone** delle sostituzioni
- **Documenti** (pagelle), **Pagoscuola**, **libri**, **curriculum**, profilo e QR code
- **Notifiche push** delle comunicazioni (solo app Android)
- Widget Android, temi e colori, scorciatoie sulla Home con icona e nome a scelta
- Funziona anche offline con gli ultimi dati scaricati

## Installazione

### iPhone (e computer): PWA

1. Apri **https://axios-righi.ita-simo013.workers.dev** con **Safari** (su computer va bene qualsiasi browser).
2. Tocca **Condividi** → **Aggiungi alla schermata Home**.
3. Apri l'app dalla Home ed effettua l'accesso.

La PWA si aggiorna da sola. Non riceve notifiche push.

### Android: app

1. Vai su **[Releases → ultima versione](https://github.com/itasimo/AxiosRighi/releases/latest)**.
2. Scarica **uno** dei due APK (vedi la tabella sotto per scegliere).
3. Aprilo e consenti l'installazione da questa fonte quando Android lo chiede.

Dopo la prima installazione l'app **si aggiorna da sola**: le correzioni arrivano in automatico all'apertura, e quando serve un nuovo APK l'app lo propone e lo installa.

## Quale APK scegliere: FCM o MCS

Le due versioni sono **identiche in tutto tranne che nel modo in cui ricevono le notifiche push** del registro. Installane **una sola** (con entrambe riceveresti ogni notifica due volte).

|                                      | **FCM** — `…-com.axiositalia.re.family.apk`                      | **MCS** — `…-com.axios.righi.apk`                                     |
| ------------------------------------ | ---------------------------------------------------------------- | --------------------------------------------------------------------- |
| Come arrivano le notifiche           | Tramite i servizi Google del telefono (Firebase Cloud Messaging) | Connessione diretta ai server di notifica Google, gestita dall'app    |
| Serve Google Play Services           | **Sì**                                                           | No                                                                    |
| Notifica fissa "in ascolto"          | No                                                               | Sì (servizio in primo piano, richiesto da Android per restare attivo) |
| Batteria                             | Minimo consumo                                                   | Un po' di più                                                         |
| Convive con l'app **Axios Studenti** | ✅ Sì                                                            | ✅ Sì                                                                 |
| Convive con l'app **Axios Famiglia** | ❌ No (stesso nome di pacchetto)                                 | ✅ Sì                                                                 |

**In breve:**

- **FCM** è la scelta consigliata per quasi tutti i telefoni Android con Google Play: notifiche affidabili e nessun consumo extra. Può stare sullo stesso telefono insieme all'app ufficiale **Axios Studenti**.
- **MCS** è per i telefoni **senza Google Play Services** (es. alcuni Huawei) oppure se sullo stesso telefono è installata l'app ufficiale **Axios Famiglia** (ad esempio quella di un genitore), con cui FCM non può convivere.

Le notifiche si attivano da sole dopo l'accesso e si disattivano al logout.

## Privacy e sicurezza

- **Credenziali**: restano sul dispositivo. Su Android sono nello SecureStore (cifrate con l'Android Keystore); nella PWA sono cifrate (AES-GCM) nel browser. Vengono inviate solo per l'accesso al registro Axios.
- **Dati del registro**: l'app li chiede direttamente ai server Axios. Nella PWA alcune richieste (portale web, orario della scuola, tabellone) passano da un piccolo proxy su Cloudflare, necessario perché il browser non permette di contattare quei server direttamente; lo stesso proxy viene usato come riserva se il collegamento diretto ad Axios non funziona. Il proxy inoltra la richiesta e **non salva nulla**.
- **Log degli errori**: vengono salvati solo sul dispositivo e inviati allo sviluppatore **solo se lo scegli tu** (o se attivi l'invio automatico nelle Impostazioni). Codici fiscali, password e token vengono oscurati prima dell'invio.
- **Nessuna pubblicità, nessun tracciamento, nessuna analytics.**

## Problemi e suggerimenti

Apri una [issue](https://github.com/itasimo/AxiosRighi/issues) descrivendo cosa succede, il dispositivo e la versione (Impostazioni → Aggiornamenti). **Non incollare mai credenziali, codici fiscali o screenshot con dati personali.**

---

## Sviluppo

App React Native con **Expo SDK 57** in workflow **bare**: la cartella `android/` è nel repo ed è la fonte di verità per la parte nativa (le modifiche native vanno fatte lì, non in `app.json`). La libreria per le API del registro è compilata in `api/index.js`.

### Struttura

| Percorso              | Contenuto                                                                                           |
| --------------------- | --------------------------------------------------------------------------------------------------- |
| `src/`                | App (schermate, servizi, widget, notifiche push lato JS)                                            |
| `android/`            | Progetto Android nativo, moduli `AxiosPush` (notifiche), scorciatoie, widget                        |
| `server/worker.js`    | Worker Cloudflare "update": manifest e download degli APK, ricezione dei log, proxy per lo sviluppo |
| `server/web.js`       | Worker della PWA: file statici + proxy sullo stesso dominio e tabellone condiviso                   |
| `server/proxyCore.js` | Codice del proxy e del tabellone condiviso dai due worker                                           |
| `scripts/`            | Build APK, release, OTA, post-build della PWA                                                       |

### Comandi

| Comando                           | Cosa fa                                                               |
| --------------------------------- | --------------------------------------------------------------------- |
| `npm start`                       | Avvia Metro per lo sviluppo                                           |
| `npm run android`                 | Compila e installa la build di sviluppo su telefono/emulatore         |
| `npm run web`                     | Avvia la PWA in locale                                                |
| `npm run typecheck`               | Controllo TypeScript                                                  |
| `npm run format` / `format:check` | Formatta / controlla la formattazione con Prettier                    |
| `npm run test-api`                | Prova l'API del registro (serve `credentials.json`, ignorato da git)  |
| `npm run apk`                     | Build APK release in locale (trova da solo JDK 17 e Android SDK)      |
| `npm run apk:check`               | Controlla solo che JDK e SDK ci siano                                 |
| `npm run ota:preview`             | Aggiornamento OTA (solo JS/asset) sul canale **preview** (test)       |
| `npm run ota`                     | Aggiornamento OTA sul canale **production** (tutti gli utenti)        |
| `npm run web:deploy`              | Esporta e pubblica la PWA e il suo worker su Cloudflare               |
| `npm run worker:deploy`           | Pubblica il worker "update"                                           |
| `npm run release -- "msg"`        | Controlli + commit + OTA production + PWA (vedi `scripts/release.js`) |

### Varianti di build

`npm run apk` accetta due proprietà Gradle:

```
npm run apk -- -PpushTransport=fcm            # variante FCM (default: mcs)
npm run apk -- -PupdatesChannel=preview       # build di test (default: production)
```

- `pushTransport`: `mcs` → package `com.axios.righi`; `fcm` → package `com.axiositalia.re.family` (con Firebase Messaging).
- `updatesChannel`: canale EAS Update impresso nell'APK (meta-data `UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY` del manifest). Senza canale il server EAS rifiuta il controllo degli aggiornamenti.

L'APK finisce in `android/app/build/outputs/apk/release/app-release.apk`.

### Test e rilasci

**Ogni test va sul canale `preview`, mai su `production`**: production è l'app che usano tutti gli studenti.

- **Test di codice JS**: build di test installata sul proprio telefono (`-PupdatesChannel=preview`, `adb install -r …`), poi `npm run ota:preview`.
- **Rilascio di codice JS** a tutti: `npm run ota` (oppure `npm run release -- "msg"`, che pubblica anche la PWA).
- **Rilascio nativo** (file in `android/`, nuovi pacchetti nativi, permessi):
    1. aumenta `version` in `app.json` e `versionName`/`versionCode` in `android/app/build.gradle`. `runtimeVersion` resta uguale finché il JS resta compatibile con le build già installate;
    2. compila entrambe le varianti (`-PpushTransport=mcs` e `-PpushTransport=fcm`);
    3. crea una release GitHub con i due APK, **con il nome del package nel nome del file** (es. `AxiosRighi-1.0.11-com.axios.righi.apk`): il worker sceglie l'APK giusto per ogni app in base al package. Le release di test sono _pre-release_ con `preview` nel tag.

Le app installate trovano la nuova versione tramite `GET /api/latest-apk` del worker "update" e la scaricano da `/api/download-apk`.

### Worker Cloudflare

Il worker "update" (`wrangler.toml`) usa questi secret (`npx wrangler secret put NOME`):

| Secret            | A cosa serve                                                            |
| ----------------- | ----------------------------------------------------------------------- |
| `GITHUB_PAT`      | Lettura delle release (Contents: read sul repo dell'app)                |
| `LOGS_GITHUB_PAT` | Salvataggio dei log nel repo privato dei log (Contents + Issues: write) |
| `LOG_KEY`         | Chiave che l'app invia con i log e per scaricare gli APK                |
| `APP_SECRET`      | Autenticazione delle build vecchie per il download degli APK            |

Il worker della PWA (`wrangler.web.toml`) esegue lo script solo per `/proxy` e `/api/tabellone`: i file statici sono serviti gratis e non contano nel limite giornaliero del piano Free.
