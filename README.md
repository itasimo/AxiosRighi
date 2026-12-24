# Registro Axios Righi

App **non ufficiale** per consultare il registro elettronico Axios, pensata per gli studenti dell'IIS Falcone-Righi. Funziona su **Android** (app da installare) e su **iPhone / computer** (PWA dal browser).

> Progetto indipendente: non è affiliato, approvato o supportato da Axios Italia né dall'istituto. Usa gli stessi servizi del registro a cui accedi con le tue credenziali. I marchi appartengono ai rispettivi proprietari.

## Come funziona e da dove vengono le informazioni

Axios non pubblica una documentazione delle sue API. Il funzionamento del registro (servizi usati, formato delle richieste, configurazione delle notifiche push) è stato ricavato **analizzando l'APK pubblico dell'app ufficiale**, scaricabile da chiunque, allo scopo di realizzare un'app compatibile (interoperabilità).

- Non è stato usato nessun accesso non autorizzato, nessun dato riservato e nessuna credenziale di altri.
- L'app accede solo ai dati dello studente che fa l'accesso, con le sue credenziali, come l'app ufficiale.
- La libreria per le API è open source: [RegistroElettronicoAxiosAPI](https://github.com/itasimo/RegistroElettronicoAxiosAPI).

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

Apri **https://axios-righi.ita-simo013.workers.dev/installa** dal telefono: mostra le schermate che compariranno, sceglie l'APK giusto e aiuta chi si blocca.

In alternativa scarica **uno** dei due APK dalle **[Releases](https://github.com/itasimo/AxiosRighi/releases/latest)** (vedi la tabella sotto per scegliere) e consenti l'installazione da questa fonte quando Android lo chiede.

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
- **Feedback**: se l'app nota qualcosa di strano senza un errore (per esempio voti che spariscono) te lo dice subito e ti chiede se segnalarlo, al massimo una volta a settimana. Parte solo se lo tocchi, con il tuo messaggio (se lo scrivi) e il log oscurato. Puoi scrivere anche dalle Impostazioni. Si spegne dal riquadro stesso o dalle Impostazioni.
- **Conteggio delle installazioni**: al primo accesso, e quando cambia la versione, l'app invia solo il tipo (Android, PWA su iOS, altra PWA), la versione e se è stato usato il reset della password. Il server aumenta dei totali: non salva righe per persona, date, indirizzi IP, identificativi né dati del telefono o dell'account. Non si può disattivare.
- **Nessuna pubblicità e nessun tracciamento.**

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

| Comando                           | Cosa fa                                                                           |
| --------------------------------- | --------------------------------------------------------------------------------- |
| `npm start`                       | Avvia Metro per lo sviluppo                                                       |
| `npm run android`                 | Compila e installa la build di sviluppo su telefono/emulatore                     |
| `npm run web`                     | Avvia la PWA in locale                                                            |
| `npm run typecheck`               | Controllo TypeScript                                                              |
| `npm run format` / `format:check` | Formatta / controlla la formattazione con Prettier                                |
| `npm run test:worker`             | Prove del worker "update" senza rete (GitHub e database finti)                    |
| `npm run ota:check`               | Dice se il codice attuale può andare in OTA o serve un nuovo APK                  |
| `npm run apk:all`                 | Compila entrambe le varianti in `apk/`, già con i nomi giusti per la release      |
| `npm run test-api`                | Prova l'API del registro (serve `credentials.json`, ignorato da git)              |
| `npm run apk`                     | Build APK release in locale (trova da solo JDK 17 e Android SDK)                  |
| `npm run apk:check`               | Controlla solo che JDK e SDK ci siano                                             |
| `npm run ota:preview`             | Aggiornamento OTA (solo JS/asset) sul canale **preview** (test)                   |
| `npm run ota:dev`                 | Aggiornamento OTA sul canale **development** (build di sviluppo con log completi) |
| `npm run ota`                     | Aggiornamento OTA sul canale **production** (tutti gli utenti)                    |
| `npm run web:deploy`              | Esporta e pubblica la PWA e il suo worker su Cloudflare                           |
| `npm run worker:deploy`           | Pubblica il worker "update"                                                       |
| `npm run release -- "msg"`        | Controlli + commit + OTA production + PWA (vedi `scripts/release.js`)             |

### Varianti di build

`npm run apk` accetta due proprietà Gradle:

```
npm run apk -- -PpushTransport=fcm            # variante FCM (default: mcs)
npm run apk -- -PupdatesChannel=preview       # build di test (default: production)
```

- `pushTransport`: `mcs` → package `com.axios.righi`; `fcm` → package `com.axiositalia.re.family` (con Firebase Messaging).
- `updatesChannel`: canale EAS Update impresso nell'APK (meta-data `UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY` del manifest). Senza canale il server EAS rifiuta il controllo degli aggiornamenti.

L'APK finisce in `android/app/build/outputs/apk/release/app-release.apk`.

### Firma delle release

Gli APK di release sono firmati con una chiave privata che **non è nel repo**. La build release si ferma se la chiave manca (niente firma con la debug keystore di React Native, che è pubblica: chiunque potrebbe "aggiornare" l'app degli utenti).

1. Crea la chiave **una volta**, fuori dal repo, e salvala con la password nel password manager: se la perdi, nessuno potrà più aggiornare l'app senza reinstallarla.
    ```
    keytool -genkeypair -v -keystore <cartella fuori dal repo>/axiosrighi-release.jks -alias axiosrighi -keyalg RSA -keysize 4096 -validity 36500
    ```
2. Crea `android/keystore.properties` (ignorato da git):
    ```
    storeFile=<percorso>/axiosrighi-release.jks
    storePassword=...
    keyAlias=axiosrighi
    keyPassword=...
    ```

Per una prova locale usa e getta si può firmare con la chiave debug: `-PallowDebugSigning=true` (APK da non distribuire). Le build su EAS (`apk:eas`) userebbero le credenziali di EAS e andrebbero adattate.

### Test e rilasci

**Ogni test va sul canale `preview`, mai su `production`**: production è l'app che usano tutti gli studenti.

**Build development** (`-PupdatesChannel=development`, versione `x.y.z-dev`): per chi sviluppa e per chi ha dato il consenso esplicito alla raccolta completa dei dati. Registra tutto (payload interi delle notifiche anche ad app chiusa, richieste e risposte del registro, token, logcat del processo), tranne le password, e lo invia da solo al worker: i file finiscono in `logs-dev/` nel repo privato dei log, senza aprire issue. Gli OTA si pubblicano con `npm run ota:dev`; le release GitHub hanno `dev` nel tag e sono _pre-release_, e il worker le propone solo alle build development.

- **Test di codice JS**: build di test installata sul proprio telefono (`-PupdatesChannel=preview`, `adb install -r …`), poi `npm run ota:preview`.
- **Rilascio di codice JS** a tutti: `npm run ota` (oppure `npm run release -- "msg"`, che pubblica anche la PWA).
- **Rilascio nativo** (file in `android/`, nuovi pacchetti nativi, permessi):
    1. aumenta `version` in `app.json` e `versionName`/`versionCode` in `android/app/build.gradle`. `runtimeVersion` resta uguale finché il JS resta compatibile con le build già installate;
    2. compila entrambe le varianti con `npm run apk:all`;
    3. crea una release GitHub con i due APK, **con il nome del package nel nome del file** (es. `AxiosRighi-1.0.11-com.axios.righi.apk`): il worker sceglie l'APK giusto per ogni app in base al package. Le release di test sono _pre-release_ con `preview` nel tag.

- Una riga `[obbligatorio]` nelle note della release rende l'aggiornamento non rimandabile nell'app (la riga non viene mostrata).
- Prima di annunciare una release, installa una volta i due APK con Play Protect attivo e tocca «Analizza l'app»: dopo la prima analisi Google conosce il file e l'avviso di norma non compare più.

**OTA e APK vecchi.** Un OTA arriva solo alle build con la stessa `runtimeVersion`. Prima di ogni pubblicazione `scripts/native-compat.js` confronta la parte nativa con quella registrata in `ota-compat.json`: se il codice ha bisogno di un nuovo APK, la pubblicazione si ferma. In quel caso va aumentata `runtimeVersion` e distribuito prima l'APK.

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

## Licenza

[GNU Affero General Public License v3.0](LICENSE), come la libreria [RegistroElettronicoAxiosAPI](https://github.com/itasimo/RegistroElettronicoAxiosAPI). Puoi usare, modificare e ridistribuire il codice, ma le versioni modificate (anche se offerte solo online, come una PWA) devono restare open source con la stessa licenza.
