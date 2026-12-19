# Registro Axios Righi

App React Native (Expo, workflow "bare": la cartella `android/` è nel repo ed è la fonte di verità per la parte nativa) per Android e web.

## Comandi

| Comando                   | Cosa fa                                                                  |
| ------------------------- | ------------------------------------------------------------------------ |
| `npm start`               | Avvia Metro per lo sviluppo                                              |
| `npm run android`         | Compila e installa la build di sviluppo su telefono/emulatore            |
| `npm run web`             | Avvia la versione web in locale                                          |
| `npm run typecheck`       | Controllo TypeScript                                                     |
| `npm run format`          | Formatta il codice con Prettier                                          |
| `npm run test-api`        | Prova l'API del registro (serve `credentials.json`)                      |
| `npm run apk`             | Build APK release **in locale** (trova da solo JDK 17 e Android SDK)     |
| `npm run apk:check`       | Controlla solo che JDK e SDK ci siano                                    |
| `npm run apk:eas`         | Build APK release su EAS (canale `production`)                           |
| `npm run apk:eas:preview` | Build APK di test su EAS (canale `preview`)                              |
| `npm run apk:publish`     | Registra il nuovo APK (link + note) per l'avviso dentro l'app            |
| `npm run ota`             | Aggiornamento OTA (solo JS/asset) alle app con la stessa runtime version |
| `npm run ota:preview`     | Come sopra, canale `preview`                                             |
| `npm run ota:to`          | OTA a build con runtime vecchia (es. avviso nuovo APK alla 1.0.6)        |
| `npm run web:build`       | Esporta la versione web in `dist/`                                       |
| `npm run web:deploy`      | Esporta e pubblica su Cloudflare Pages                                   |

## Rilasciare un aggiornamento

**Solo codice JS o immagini** (schermate, correzioni, nuove icone):

```
npm run ota
```

**Modifiche native** (file in `android/`, nuovi pacchetti con codice nativo, permessi):

1. Aumenta la versione in `app.json` (`version`, `runtimeVersion`, `android.versionCode`) **e** in `android/app/build.gradle` (`versionName`, `versionCode`) e `android/app/src/main/res/values/strings.xml` (`expo_runtime_version`). Fai commit.
2. `npm run apk:eas`: build su EAS, canale `production`. Alla fine stampa il link dell'APK.
3. Metti l'APK in un posto con link **permanente** (i link `expo.dev/artifacts` scadono dopo qualche settimana), es. una release di un repo GitHub pubblico.
4. `npm run apk:publish -- --apk-url <link> --notes "Novità..."` (aggiungi `--mandatory` se non si può saltare). Aggiorna `src/constants/latestApk.json`.
5. Manda l'avviso alle versioni vecchie con un OTA sulla **loro** runtime e sul **loro** canale, es. `npm run ota:to -- --runtime 1.0.7 --channel production`. Alla prossima apertura l'app si aggiorna e mostra "Nuova versione disponibile".

Le build fino alla 1.0.6 sono sul canale `preview` (`npm run ota:to -- --runtime 1.0.6 --channel preview`) e non possono installare APK da sole: il pulsante apre il download nel browser.

In alternativa all'OTA, se `expo.extra.updateManifestUrl` in `app.json` punta a `public/app-update.json` pubblicato online (`npm run web:deploy`), le app leggono l'avviso direttamente da lì.

## Icona e nome

L'icona e il nome dell'app installata sono fissi (Android non permette di cambiarli a runtime). In **Impostazioni → Icona e nome** l'utente sceglie un'icona dal catalogo, oppure carica un'immagine sua, e un nome: con **Salva** viene creata sulla Home una scorciatoia che apre l'app.

Per aggiungere icone al catalogo basta un aggiornamento OTA (`npm run ota`):

1. metti `assets/icons/<chiave>.png` (quadrata, almeno 432×432, a tutto campo con il simbolo nel 66% centrale);
2. aggiungi la voce in `APP_ICONS` (`src/constants/appIdentity.ts`).

## Notifiche push (FCM / MCS)

Modulo nativo `AxiosPush` con due trasporti scelti a build time
(`android/app/build.gradle`, proprieta' `pushTransport`):

- `-PpushTransport=mcs` (default): connessione MCS diretta (`mtalk.google.com:5228`),
  foreground service, package `com.axios.righi`, nessun Play Services.
- `-PpushTransport=fcm`: Firebase Messaging via Play Services, package
  `com.axiositalia.re.family` (non convive con l'app Axios ufficiale).

Dopo il login `src/push/pushService.ts` ottiene il token, si iscrive al topic
`<codiceFiscale>_SCUOLA` e invia `PUSH_REGID_INSERT`; al logout invia
`PUSH_REGID_DELETE`. Per la build FCM: `./gradlew :app:assembleRelease -PpushTransport=fcm`.
