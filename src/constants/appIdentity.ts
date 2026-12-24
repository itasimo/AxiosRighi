// Catalogo delle icone per le scorciatoie sulla Home.
//
// L icona dell app installata non cambia mai. Dalle Impostazioni
// ("Icona e nome") l utente crea una scorciatoia sulla Home con un icona
// di questo catalogo, o con un immagine sua, e il nome che vuole.
//
// E solo codice JS + immagini: per aggiungere un icona basta un
// aggiornamento OTA (npm run ota), senza nuovo APK.
//   1. metti assets/icons/<key>.png (quadrata, almeno 432x432, a tutto
//      campo con il simbolo nel 66% centrale: i bordi possono essere
//      tagliati dalla forma dell icona del launcher)
//   2. aggiungi una riga qui sotto

import { testi } from "../testi"
export interface AppIconOption {
    key: string
    label: string
    image: number
}

export const APP_ICONS: AppIconOption[] = [
    {
        key: "righi_1",
        label: testi.appIdentity.righiChiaro,
        image: require("../../assets/icons/righi_1.png"),
    },
    {
        key: "righi_2",
        label: testi.appIdentity.righiAzzurro,
        image: require("../../assets/icons/righi_2.png"),
    },
    {
        key: "righi_3",
        label: testi.appIdentity.righiScuro,
        image: require("../../assets/icons/righi_3.png"),
    },
    {
        key: "righi_4",
        label: testi.appIdentity.righiBlu,
        image: require("../../assets/icons/righi_4.png"),
    },
]

export const DEFAULT_APP_NAME = testi.appIdentity.registroAxiosRighi
export const MAX_APP_NAME_LENGTH = 28

// null = icona originale dell app (nessuna voce del catalogo).
export const findAppIcon = (key?: string | null): AppIconOption | null =>
    APP_ICONS.find((icon) => icon.key === key) || null
