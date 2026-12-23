// Configurazione push Axios.
//
// Nessun valore qui e' inventato: viene dal google-services.json del progetto
// axios-notification-center e dal certificato dell'APK ufficiale
// (specifica, paragrafi 2 e 15). API key e SHA-1 sono pubblici perche'
// estratti dall'APK, ma possono essere ristretti lato Google.
import type { PushModuleConfig } from "./types"
/**
Progetto Firebase dell'app ufficiale Axios.

I push dell'app arrivano SOLO a token emessi per questo progetto

(sender id 945501740016): un progetto Firebase proprio non riceve nulla.
*/
export const AXIOS_FIREBASE = {
    projectId: "axios-notification-center",
    messagingSenderId: "945501740016",
    appId: "1:945501740016:android:4099b51a43166a90",
    apiKey: "AIzaSyCBEzDkL8qvX9-NnEmJyYYstuEbBwPGjx0",
    storageBucket: "axios-notification-center.appspot.com",
    databaseUrl: "https://axios-notification-center.firebaseio.com",
    oauthWebClientId:
        "945501740016-2jfnu7u318sp8q4qtrjkhs79dar7tcde.apps.googleusercontent.com",
} as const

/**
Identita' dell'app ufficiale. Il modulo MCS la presenta al register

(X-Android-Package / X-Android-Cert): Google confronta stringhe e non

verifica il possesso della chiave di firma.
*/
export const AXIOS_APP_IDENTITY = {
    packageName: "com.axiositalia.re.family",
    certSha1: "C254B2BEE6A34A8AAF3E5336B3CFCEB178B9F0CE",
    certSha256:
        "27C6DF3B172FE5522DD63F04A3BF2EBBB5CBD1635639E5C5ECDD2A7BFF3072A4",
} as const

/** Canale di notifica Android (creato dal modulo nativo). */
export const PUSH_NOTIFICATION_CHANNEL_ID = "axios_push"
/** Topic di scuola dell'app ufficiale: <customerId>_SCUOLA_<piattaforma>. */
export const PUSH_TOPIC_SUFFIX = "_SCUOLA_AND"
/** Nome usato dalle versioni precedenti: va annullato. */
export const PUSH_OLD_TOPIC_SUFFIX = "_SCUOLA"
/**
fsPlatform nel PUSH_REGID_INSERT: AND = Android/GMS, HUA = Huawei HMS.

Il client proprio non usa HMS, quindi resta AND anche su Huawei.
*/
export const PUSH_FS_PLATFORM: "AND" | "HUA" = "AND"

/** fsApplicationId nel PUSH_REGID_INSERT. */
export const PUSH_FS_APPLICATION_ID = "ALU_APP"
export const PUSH_CONFIG: PushModuleConfig = {
    projectId: AXIOS_FIREBASE.projectId,
    appId: AXIOS_FIREBASE.appId,
    apiKey: AXIOS_FIREBASE.apiKey,
    messagingSenderId: AXIOS_FIREBASE.messagingSenderId,
    androidPackageName: AXIOS_APP_IDENTITY.packageName,
    androidPackageCertSha1: AXIOS_APP_IDENTITY.certSha1,
    notificationChannelId: PUSH_NOTIFICATION_CHANNEL_ID,
}
