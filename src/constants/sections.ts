export interface AppSection {
    key: string
    label: string
    icon: string
}

export const ALL_SECTIONS: AppSection[] = [
    { key: "Home", label: "Home", icon: "home" },
    { key: "Compiti", label: "Compiti", icon: "pencil" },
    { key: "Voti", label: "Voti", icon: "bar-chart" },
    { key: "Comunicazioni", label: "Comunicazioni", icon: "bullhorn" },
    { key: "Assenze", label: "Assenze", icon: "user" },
    { key: "Argomenti", label: "Argomenti", icon: "book" },
    { key: "Curriculum", label: "Curriculum", icon: "file-text-o" },
    { key: "Note", label: "Note Disciplinari", icon: "exclamation-triangle" },
    { key: "Annotazioni", label: "Annotazioni", icon: "thumb-tack" },
    { key: "Orario", label: "Orario", icon: "clock-o" },
    { key: "Tabellone", label: "Tabellone", icon: "clipboard" },
    { key: "Pagella", label: "Pagella", icon: "trophy" },
    { key: "Permessi", label: "Permessi", icon: "sign-out" },
    { key: "Studente", label: "Studente", icon: "graduation-cap" },
    { key: "Documenti", label: "Documenti", icon: "folder-open" },
    { key: "Libri", label: "Libri di Testo", icon: "book" },
    { key: "Pagoscuola", label: "PagoScuola", icon: "credit-card" },
    { key: "Settings", label: "Impostazioni", icon: "cog" },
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
    { key: "oggi", label: "Oggi in breve", icon: "sun-o" },
    { key: "timeline", label: "Timeline del giorno", icon: "calendar" },
    { key: "verifiche", label: "Prossime Verifiche", icon: "flask" },
    { key: "compiti", label: "Compiti da fare", icon: "pencil" },
    { key: "voti", label: "Ultimi Voti & Media", icon: "bar-chart" },
    { key: "comunicazioni", label: "Circolari non lette", icon: "bullhorn" },
    { key: "assenze", label: "Assenze & Giustificazioni", icon: "user" },
    { key: "orario", label: "Orario", icon: "clock-o" },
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
