export interface AppSection {
  key: string;
  label: string;
  icon: string;
}

export const ALL_SECTIONS: AppSection[] = [
  { key: "Home", label: "Home", icon: "🏠" },
  { key: "Compiti", label: "Compiti", icon: "📝" },
  { key: "Voti", label: "Voti", icon: "📊" },
  { key: "Comunicazioni", label: "Comunicazioni", icon: "📢" },
  { key: "Assenze", label: "Assenze", icon: "👤" },
  { key: "Argomenti", label: "Argomenti", icon: "📖" },
  { key: "Curriculum", label: "Curriculum", icon: "📜" },
  { key: "Note", label: "Note Disciplinari", icon: "⚠️" },
  { key: "Annotazioni", label: "Annotazioni", icon: "📌" },
  { key: "Orario", label: "Orario", icon: "⏰" },
  { key: "Tabellone", label: "Tabellone", icon: "📋" },
  { key: "Pagella", label: "Pagella", icon: "🏅" },
  { key: "Permessi", label: "Permessi", icon: "🚪" },
  { key: "Studente", label: "Studente", icon: "🎓" },
  { key: "Documenti", label: "Documenti", icon: "📁" },
  { key: "Libri", label: "Libri di Testo", icon: "📚" },
  { key: "Pagoscuola", label: "PagoScuola", icon: "💳" },
  { key: "Settings", label: "Impostazioni", icon: "⚙️" },
];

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
];

export const SECTION_META: { [key: string]: { icon: string; label: string } } =
  ALL_SECTIONS.reduce(
    (acc, s) => {
      acc[s.key] = { icon: s.icon, label: s.label };
      return acc;
    },
    {} as { [key: string]: { icon: string; label: string } },
  );

export const ALWAYS_VISIBLE_SECTIONS = ["Home", "Settings"];

export const HOME_WIDGETS: AppSection[] = [
  { key: "timeline", label: "Timeline del giorno", icon: "🗓️" },
  { key: "verifiche", label: "Prossime Verifiche", icon: "🧪" },
  { key: "compiti", label: "Compiti da fare", icon: "📝" },
  { key: "voti", label: "Ultimi Voti & Media", icon: "📊" },
  { key: "comunicazioni", label: "Circolari non lette", icon: "📢" },
  { key: "assenze", label: "Assenze & Giustificazioni", icon: "👤" },
  { key: "orario", label: "Orario di oggi", icon: "⏰" },
];

export const HOME_WIDGET_META: {
  [key: string]: { icon: string; label: string };
} = HOME_WIDGETS.reduce(
  (acc, w) => {
    acc[w.key] = { icon: w.icon, label: w.label };
    return acc;
  },
  {} as { [key: string]: { icon: string; label: string } },
);

export const DEFAULT_HOME_SECTIONS = ["timeline", "verifiche"];

export const WIDGET_LINKED_SECTION: { [key: string]: string } = {
  compiti: "Compiti",
  verifiche: "Compiti",
  voti: "Voti",
  comunicazioni: "Comunicazioni",
  assenze: "Assenze",
  orario: "Orario",
};

export const HOME_WIDGET_COUNTS = [2, 3, 5];
