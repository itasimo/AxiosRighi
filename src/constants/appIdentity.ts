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

export interface AppIconOption {
    key: string
    label: string
    image: number
}

export const APP_ICONS: AppIconOption[] = [
    {
        key: "school",
        label: "Scuola",
        image: require("../../assets/icons/school.png"),
    },
    {
        key: "book",
        label: "Libro",
        image: require("../../assets/icons/book.png"),
    },
    {
        key: "pencil",
        label: "Matita",
        image: require("../../assets/icons/pencil.png"),
    },
    {
        key: "chart",
        label: "Grafici",
        image: require("../../assets/icons/chart.png"),
    },
    {
        key: "calendar",
        label: "Calendario",
        image: require("../../assets/icons/calendar.png"),
    },
    {
        key: "graduation",
        label: "Laurea",
        image: require("../../assets/icons/graduation.png"),
    },
    {
        key: "star",
        label: "Stella",
        image: require("../../assets/icons/star.png"),
    },
    {
        key: "rocket",
        label: "Razzo",
        image: require("../../assets/icons/rocket.png"),
    },
    {
        key: "laptop",
        label: "Computer",
        image: require("../../assets/icons/laptop.png"),
    },
    {
        key: "bulb",
        label: "Idea",
        image: require("../../assets/icons/bulb.png"),
    },
]

export const DEFAULT_APP_NAME = "Registro Axios Righi"
export const MAX_APP_NAME_LENGTH = 28

// null = icona originale dell app (nessuna voce del catalogo).
export const findAppIcon = (key?: string | null): AppIconOption | null =>
    APP_ICONS.find((icon) => icon.key === key) || null
