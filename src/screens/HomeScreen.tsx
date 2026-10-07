import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  ActivityIndicator,
} from "react-native";
import { ApiService } from "../services/apiService";
import { StorageService, UserSettings } from "../services/storage";
import { UniversalCard } from "../components/UniversalCard";
import { WidgetSyncService } from "../services/widgetSync";
import { getColors } from "../constants/colors";
import { getSchoolYearRange, clampToSchoolYear } from "../utils/schoolYear";
import { calcoloIndicator } from "../utils/flags";
import {
  HOME_WIDGET_META,
  WIDGET_LINKED_SECTION,
  HOME_WIDGET_COUNTS,
} from "../constants/sections";

const TIMELINE_TAB: { [key: string]: string } = {
  Verifica: "Compiti",
  Compito: "Compiti",
  Voto: "Voti",
  Annotazione: "Annotazioni",
  Nota: "Note",
  Assenza: "Assenze",
  Ritardo: "Assenze",
  "Uscita anticipata": "Assenze",
  Argomento: "Argomenti",
};

const startOfDay = (value: Date): Date => {
  const date = new Date(value);
  date.setHours(12, 0, 0, 0);
  return date;
};

const shiftDay = (value: Date, delta: number): Date => {
  const date = startOfDay(value);
  date.setDate(date.getDate() + delta);
  return date;
};

const isSameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

const capitalize = (value: string) =>
  value ? value.charAt(0).toUpperCase() + value.slice(1) : "";

const timelineContent = (event: any): string => {
  if (event?.descrizione) return event.descrizione;
  const ora = Array.isArray(event?.ora) ? event.ora : [];
  if (ora[1]) return `${ora[1]}${ora[0] ? ` (ora ${ora[0]})` : ""}`;
  return "Nessun dettaglio disponibile.";
};

const parseDateMs = (value?: string): number => {
  if (!value) return 0;
  const parts = value.split("/");
  if (parts.length === 3) {
    return new Date(
      parseInt(parts[2]),
      parseInt(parts[1]) - 1,
      parseInt(parts[0]),
    ).getTime();
  }
  const parsed = new Date(value).getTime();
  return isNaN(parsed) ? 0 : parsed;
};

const parseScore = (value: string): { score: number; valid: boolean } => {
  if (!value) return { score: 0, valid: false };
  const clean = value.trim().replace(",", ".");
  const num = parseFloat(clean);
  if (!isNaN(num) && /^[0-9]+(\.[0-9]+)?$/.test(clean)) {
    return { score: num, valid: true };
  }
  if (clean.endsWith("+")) {
    const base = parseFloat(clean.substring(0, clean.length - 1));
    if (!isNaN(base)) return { score: base + 0.25, valid: true };
  }
  if (clean.endsWith("-")) {
    const base = parseFloat(clean.substring(0, clean.length - 1));
    if (!isNaN(base)) return { score: base - 0.75, valid: true };
  }
  return { score: 0, valid: false };
};

const isMediaEligible = (v: any): boolean => {
  if (
    v?.incide === "N" ||
    v?.incide === false ||
    v?.valido === "N" ||
    v?.valido === false ||
    v?.nonContribuisce === true ||
    v?.peso === "0"
  ) {
    return false;
  }
  return parseScore(v?.voto || "").valid;
};

export const HomeScreen: React.FC<{
  theme?: "dark" | "light";
  onNavigate?: (tab: string) => void;
}> = ({ theme = "dark", onNavigate }) => {
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [verifiche, setVerifiche] = useState<any[]>([]);
  const [compiti, setCompiti] = useState<any[]>([]);
  const [doneIds, setDoneIds] = useState<string[]>([]);
  const [voti, setVoti] = useState<any[]>([]);
  const [comunicazioni, setComunicazioni] = useState<any[]>([]);
  const [assenze, setAssenze] = useState<any[]>([]);
  const [orario, setOrario] = useState<any[]>([]);
  const [selectedDay, setSelectedDay] = useState<Date>(() =>
    clampToSchoolYear(new Date()),
  );
  const [timeline, setTimeline] = useState<any[]>([]);
  const [timelineLoading, setTimelineLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const colors = getColors(theme);

  const studentInfo = ApiService.getStudentInfo() || {
    nome: "",
    cognome: "",
    classe: "",
  };

  const homeSections = settings?.homeSections ?? ["timeline", "verifiche"];
  const widgetCount = HOME_WIDGET_COUNTS.includes(settings?.homeWidgetCount || 0)
    ? (settings?.homeWidgetCount as number)
    : 3;
  const enabled = new Set(homeSections);

  const loadData = async () => {
    try {
      const loaded =
        settings || (await StorageService.getUserSettings());
      if (!settings) setSettings(loaded);
      const active = new Set(loaded?.homeSections || []);

      const [hData, vData, vtData, dIds] = await Promise.all([
        ApiService.getCompiti(),
        ApiService.getVerifiche(),
        ApiService.getVoti(),
        StorageService.getCompitiDone(),
      ]);
      setCompiti(hData);
      setVerifiche(vData);
      setVoti(vtData);
      setDoneIds(dIds);

      const extras: Promise<void>[] = [];
      if (active.has("comunicazioni")) {
        extras.push(
          ApiService.getComunicazioniMobile()
            .then((data: any[]) => setComunicazioni(data))
            .catch((e: any) => console.warn("comunicazioni:", e)),
        );
      }
      if (active.has("assenze")) {
        extras.push(
          ApiService.getAssenze()
            .then((data: any[]) => setAssenze(data))
            .catch((e: any) => console.warn("assenze:", e)),
        );
      }
      if (active.has("orario")) {
        extras.push(
          ApiService.getOrario()
            .then((data: any[]) => setOrario(data))
            .catch((e: any) => console.warn("orario:", e)),
        );
      }
      await Promise.all(extras);

      await WidgetSyncService.syncWidgetData({
        todayHomeworkCount: hData.filter((h: any) => !dIds.includes(h.id))
          .length,
        nextTest:
          vData.length > 0
            ? {
                subject: vData[0].materia,
                date: vData[0].perGiorno,
                description: vData[0].verifica,
              }
            : null,
        gradeAverage: vtData.length > 0 ? `${vtData.length} Voti` : "N/D",
        qrCodeData: "AXIOS-SECURE-PASS",
        lastUpdated: Date.now(),
      });
    } catch (e) {
      console.warn("Error loading home data:", e);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!settings || !enabled.has("timeline")) return;
    let cancelled = false;
    (async () => {
      setTimelineLoading(true);
      const events = await ApiService.getTimelineForDates([selectedDay]);
      if (cancelled) return;
      setTimeline(events);
      setTimelineLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedDay, reloadTick, settings]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setReloadTick((tick) => tick + 1);
    setRefreshing(false);
  };

  const header = (widgetKey: string, right?: React.ReactNode) => {
    const meta = HOME_WIDGET_META[widgetKey];
    if (!meta) return null;
    const link = WIDGET_LINKED_SECTION[widgetKey];
    const content = (
      <View style={styles.headerRow}>
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
          {meta.icon} {meta.label}
        </Text>
        {right}
      </View>
    );
    if (!link || !onNavigate) return content;
    return (
      <TouchableOpacity
        style={styles.sectionHeader}
        activeOpacity={0.7}
        onPress={() => onNavigate(link)}
      >
        {content}
      </TouchableOpacity>
    );
  };

  const emptyText = (message: string) => (
    <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
      {message}
    </Text>
  );

  const renderTimeline = () => {
    const schoolYear = getSchoolYearRange();
    const today = clampToSchoolYear(new Date(), schoolYear);
    const prevDay = clampToSchoolYear(shiftDay(selectedDay, -1), schoolYear);
    const nextDay = clampToSchoolYear(shiftDay(selectedDay, 1), schoolYear);
    const canGoPrev = !isSameDay(prevDay, selectedDay);
    const canGoNext = !isSameDay(nextDay, selectedDay);
    const weekdayLabel = capitalize(
      selectedDay.toLocaleDateString("it-IT", { weekday: "long" }),
    );
    const dateLabel = selectedDay.toLocaleDateString("it-IT", {
      day: "2-digit",
      month: "long",
    });

    return (
      <React.Fragment key="timeline">
        {header("timeline")}
        <View
          style={[
            styles.dayNav,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <TouchableOpacity
            style={[styles.navArrow, !canGoPrev && styles.navArrowDisabled]}
            disabled={!canGoPrev}
            onPress={() => setSelectedDay(prevDay)}
            activeOpacity={0.6}
          >
            <Text style={[styles.arrowText, { color: colors.textPrimary }]}>
              ◀
            </Text>
          </TouchableOpacity>

          <View style={styles.dayLabelBox}>
            <Text style={[styles.weekdayText, { color: colors.textSecondary }]}>
              {weekdayLabel}
            </Text>
            <Text style={[styles.bigDateText, { color: colors.textPrimary }]}>
              {dateLabel}
            </Text>
          </View>

          <TouchableOpacity
            style={[styles.navArrow, !canGoNext && styles.navArrowDisabled]}
            disabled={!canGoNext}
            onPress={() => setSelectedDay(nextDay)}
            activeOpacity={0.6}
          >
            <Text style={[styles.arrowText, { color: colors.textPrimary }]}>
              ▶
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.todayRow}>
          <TouchableOpacity
            style={[
              styles.todayBtn,
              {
                backgroundColor: isSameDay(selectedDay, today)
                  ? colors.accent
                  : colors.tint,
              },
              isSameDay(selectedDay, today) && styles.todayBtnActive,
            ]}
            onPress={() => {
              if (!isSameDay(selectedDay, today)) setSelectedDay(today);
            }}
            activeOpacity={0.8}
          >
            <Text style={styles.todayBtnText}>📍 Vai a oggi</Text>
          </TouchableOpacity>
        </View>

        {timelineLoading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={colors.tint} size="small" />
          </View>
        ) : timeline.length > 0 ? (
          timeline.map((event: any, idx: number) => {
            const tab = TIMELINE_TAB[event?.tipo || ""] || null;
            return (
              <UniversalCard
                key={`${event?.data || "event"}-${idx}`}
                subject={event?.tipo || "Evento"}
                date={event?.data || ""}
                title={event?.titolo || undefined}
                content={timelineContent(event)}
                type={event?.tipo || "Evento"}
                badgeText={(event?.tipo || "Evento").toUpperCase()}
                theme={theme}
                onPress={tab && onNavigate ? () => onNavigate(tab) : undefined}
              />
            );
          })
        ) : (
          emptyText("Nessun evento in questo giorno.")
        )}
      </React.Fragment>
    );
  };

  const renderVerifiche = () => (
    <React.Fragment key="verifiche">
      {header("verifiche")}
      {verifiche.slice(0, widgetCount).map((v: any, idx: number) => (
        <UniversalCard
          key={idx}
          subject={v.materia}
          date={v.perGiorno}
          content={v.verifica || v.descrizione || ""}
          badgeText="VERIFICA"
          badgeColor="#EF4444"
          theme={theme}
        />
      ))}
      {verifiche.length === 0 &&
        emptyText("Nessuna verifica in programma.")}
    </React.Fragment>
  );

  const renderCompiti = () => {
    const todo = compiti
      .filter((c: any) => !doneIds.includes(c.id))
      .sort(
        (a: any, b: any) => parseDateMs(a.perGiorno) - parseDateMs(b.perGiorno),
      );
    return (
      <React.Fragment key="compiti">
        {header("compiti")}
        {todo.slice(0, widgetCount).map((c: any, idx: number) => (
          <UniversalCard
            key={c.id || idx}
            subject={c.materia}
            date={c.perGiorno}
            title={c.compito}
            content={c.materia ? `Materia: ${c.materia}` : ""}
            badgeText="COMPITO"
            theme={theme}
          />
        ))}
        {todo.length === 0 && emptyText("Nessun compito da fare. 🎉")}
      </React.Fragment>
    );
  };

  const renderVoti = () => {
    const valid = voti.filter(isMediaEligible);
    const media =
      valid.length > 0
        ? valid.reduce((sum: number, v: any) => sum + parseScore(v.voto).score, 0) /
          valid.length
        : null;
    return (
      <React.Fragment key="voti">
        {header(
          "voti",
          media !== null ? (
            <Text style={[styles.headerAside, { color: colors.tint }]}>
              Media {media.toFixed(1).replace(".", ",")}
            </Text>
          ) : undefined,
        )}
        {voti.slice(0, widgetCount).map((v: any, idx: number) => (
          <UniversalCard
            key={idx}
            subject={v.materia}
            date={v.data}
            title={`${v.tipo || "Voto"}: ${v.voto}`}
            content={v.argomento || v.descrizione || ""}
            theme={theme}
          />
        ))}
        {voti.length === 0 && emptyText("Nessun voto registrato.")}
      </React.Fragment>
    );
  };

  const renderComunicazioni = () => {
    const unread = comunicazioni.filter((c: any) => c?.letta !== true);
    return (
      <React.Fragment key="comunicazioni">
        {header(
          "comunicazioni",
          unread.length > 0 ? (
            <Text style={[styles.headerAside, { color: colors.warning }]}>
              {unread.length} da leggere
            </Text>
          ) : undefined,
        )}
        {unread.slice(0, widgetCount).map((c: any, idx: number) => (
          <UniversalCard
            key={c.intId ?? c.id ?? idx}
            subject={c.autore || "Circolare"}
            date={c.data}
            title={c.titolo}
            content={c.testo || "Tocca per aprire il dettaglio."}
            type={c.tipo || "Circolare"}
            badgeText={c.tipo || "Circolare"}
            unread
            theme={theme}
          />
        ))}
        {unread.length === 0 && emptyText("Nessuna circolare da leggere.")}
      </React.Fragment>
    );
  };

  const renderAssenze = () => {
    const sorted = [...assenze].sort(
      (a: any, b: any) => parseDateMs(b?.data) - parseDateMs(a?.data),
    );
    return (
      <React.Fragment key="assenze">
        {header("assenze")}
        {sorted.slice(0, widgetCount).map((item: any, idx: number) => {
          const justified = item?.giustificata === true;
          const lines: string[] = [];
          if (item?.orario) {
            lines.push(`Ora: ${item.orario}`);
          }
          lines.push(item?.motivo || "Nessun motivo specificato");
          return (
            <UniversalCard
              key={item?.id || idx}
              subject={item?.tipo || "Assenza"}
              date={item?.data}
              content={lines.join("\n")}
              badgeText={justified ? "GIUSTIFICATA" : "DA GIUSTIFICARE"}
              badgeColor={justified ? "#10B981" : "#EF4444"}
              indicator={calcoloIndicator(item?.calcolata, theme)}
              theme={theme}
            />
          );
        })}
        {sorted.length === 0 && emptyText("Nessuna assenza registrata.")}
      </React.Fragment>
    );
  };

  const renderOrario = () => {
    const today = new Date()
      .toLocaleDateString("it-IT", { weekday: "long" })
      .toLowerCase();
    const lessons = orario.filter(
      (o: any) => String(o?.giorno || "").toLowerCase() === today,
    );
    return (
      <React.Fragment key="orario">
        {header("orario")}
        {lessons.slice(0, widgetCount).map((item: any, idx: number) => (
          <UniversalCard
            key={idx}
            subject={item.materia || item.ora}
            date={item.giorno}
            content={`Docente: ${item.docente || "N/D"} | Aula: ${item.aula || "N/D"}`}
            badgeText={`Ora ${item.ora || idx + 1}`}
            badgeColor="#38BDF8"
            theme={theme}
          />
        ))}
        {lessons.length === 0 && emptyText("Nessuna lezione oggi.")}
      </React.Fragment>
    );
  };

  const renderers: { [key: string]: () => React.ReactNode } = {
    timeline: renderTimeline,
    verifiche: renderVerifiche,
    compiti: renderCompiti,
    voti: renderVoti,
    comunicazioni: renderComunicazioni,
    assenze: renderAssenze,
    orario: renderOrario,
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={colors.textPrimary}
        />
      }
    >
      {settings?.homeShowHeader !== false && (
        <View style={styles.header}>
          <View>
            <Text style={[styles.welcomeText, { color: colors.textSecondary }]}>
              Benvenutə,
            </Text>
            <Text style={[styles.studentName, { color: colors.textPrimary }]}>
              {studentInfo.nome
                ? `${studentInfo.nome} ${studentInfo.cognome}`
                : "Studente"}
            </Text>
            {studentInfo.classe ? (
              <Text style={[styles.studentClass, { color: colors.tint }]}>
                Classe {studentInfo.classe}
              </Text>
            ) : null}
          </View>
        </View>
      )}

      {settings && homeSections.length === 0
        ? emptyText(
            "Nessuna sezione attiva nella Home. Attivala da Impostazioni → Home page.",
          )
        : settings &&
          homeSections.map((key: string) =>
            renderers[key] ? renderers[key]() : null,
          )}

      {!settings && (
        <View style={styles.loadingBox}>
          <ActivityIndicator color={colors.tint} size="small" />
        </View>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    padding: 20,
    alignItems: "center",
  },
  welcomeText: { fontSize: 12 },
  studentName: { fontSize: 22, fontWeight: "bold" },
  studentClass: { fontSize: 12, fontWeight: "600", marginTop: 4 },
  sectionHeader: { marginTop: 14, marginBottom: 5 },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    marginTop: 14,
    marginBottom: 5,
  },
  sectionTitle: { fontSize: 16, fontWeight: "600" },
  headerAside: { fontSize: 12, fontWeight: "700" },
  dayNav: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginHorizontal: 16,
    marginTop: 4,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 14,
    borderWidth: 1,
  },
  navArrow: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  navArrowDisabled: { opacity: 0.25 },
  arrowText: { fontSize: 16, fontWeight: "600" },
  dayLabelBox: { flex: 1, alignItems: "center" },
  weekdayText: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  bigDateText: { fontSize: 26, fontWeight: "bold", marginTop: 2 },
  todayRow: { alignItems: "center", marginTop: 10, marginBottom: 6 },
  todayBtn: {
    paddingVertical: 9,
    paddingHorizontal: 20,
    borderRadius: 20,
  },
  todayBtnActive: { opacity: 0.55 },
  todayBtnText: { color: "#FFFFFF", fontWeight: "bold", fontSize: 13 },
  loadingBox: { paddingVertical: 26, alignItems: "center" },
  emptyText: {
    textAlign: "center",
    marginTop: 12,
    marginBottom: 16,
    fontStyle: "italic",
    fontSize: 13,
    paddingHorizontal: 20,
  },
});
