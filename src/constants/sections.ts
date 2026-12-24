import { testi } from "../testi"
export interface AppSection {
    key: string
    label: string
    icon: string
}

export const ALL_SECTIONS: AppSection[] = [
    { key: "Home", label: testi.sections.home, icon: "home" },
    { key: "Compiti", label: testi.comuni.compiti, icon: "pencil" },
    { key: "Voti", label: testi.comuni.voti, icon: "bar-chart" },
    {
        key: "Comunicazioni",
        label: testi.comuni.comunicazioni,
        icon: "bullhorn",
    },
    { key: "Assenze", label: testi.comuni.assenze, icon: "user" },
    { key: "Argomenti", label: testi.comuni.argomenti, icon: "book" },
    { key: "Curriculum", label: testi.comuni.curriculum, icon: "file-text-o" },
    {
        key: "Note",
        label: testi.comuni.noteDisciplinari,
        icon: "exclamation-triangle",
    },
    { key: "Annotazioni", label: testi.comuni.annotazioni, icon: "thumb-tack" },
    { key: "Orario", label: testi.comuni.orario, icon: "clock-o" },
    { key: "Tabellone", label: testi.comuni.tabellone, icon: "clipboard" },
    { key: "Pagella", label: testi.comuni.pagella, icon: "trophy" },
    { key: "Permessi", label: testi.comuni.permessi, icon: "sign-out" },
    { key: "Studente", label: testi.comuni.studente, icon: "graduation-cap" },
    { key: "Documenti", label: testi.comuni.documenti, icon: "folder-open" },
    { key: "Libri", label: testi.comuni.libriDiTesto, icon: "book" },
    { key: "Pagoscuola", label: testi.comuni.pagoscuola, icon: "credit-card" },
    { key: "Settings", label: testi.comuni.impostazioni, icon: "cog" },
]

export const DEFAULT_SECTION_ORDER = [
    "Home",
    "Compiti",
    "Voti", // Top 3 in Bottom Bar
    "Comunicazioni",
    "Assenze",
    "Argomenti",
    "Curriculum",
    "Note",
    "Annotazioni",
    "Orario",
    "Tabellone",

    "Pagella",
    "Permessi",
    "Studente",
    "Documenti",
    "Libri",
    "Pagoscuola",
    "Settings", // Altro menu
]

export const SECTION_META: { [key: string]: { icon: string; label: string } } =
    ALL_SECTIONS.reduce(
        (acc, s) => {
            acc[s.key] = { icon: s.icon, label: s.label }
            return acc
        },
        {} as { [key: string]: { icon: string; label: string } },
    )

export const ALWAYS_VISIBLE_SECTIONS = ["Home", "Settings"]
export const HOME_WIDGETS: AppSection[] = [
    { key: "oggi", label: testi.sections.oggiInBreve, icon: "sun-o" },
    { key: "timeline", label: testi.sections.laGiornata, icon: "calendar" },
    {
        key: "verifiche",
        label: testi.sections.prossimeVerifiche,
        icon: "flask",
    },
    { key: "compiti", label: testi.sections.compitiDaFare, icon: "pencil" },
    { key: "voti", label: testi.sections.ultimiVoti, icon: "bar-chart" },
    {
        key: "comunicazioni",
        label: testi.sections.circolariNonLette,
        icon: "bullhorn",
    },
    {
        key: "assenze",
        label: testi.comuni.assenze,
        icon: "user",
    },
    { key: "orario", label: testi.comuni.orario, icon: "clock-o" },
]

export const HOME_WIDGET_META: {
    [key: string]: { icon: string; label: string }
} = HOME_WIDGETS.reduce(
    (acc, w) => {
        acc[w.key] = { icon: w.icon, label: w.label }
        return acc
    },
    {} as { [key: string]: { icon: string; label: string } },
)

export const DEFAULT_HOME_SECTIONS = ["oggi", "timeline", "verifiche"]

export const WIDGET_LINKED_SECTION: { [key: string]: string } = {
    compiti: "Compiti",
    verifiche: "Compiti",
    voti: "Voti",
    comunicazioni: "Comunicazioni",
    assenze: "Assenze",
    orario: "Orario",
}

export const HOME_WIDGET_COUNTS = [2, 3, 5]
