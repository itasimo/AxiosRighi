import React, { useCallback, useEffect, useState } from "react";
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
import { UniversalCard } from "../components/UniversalCard";
import { getColors, ThemeMode } from "../constants/colors";
import { calcoloIndicator, calcoloLabel } from "../utils/flags";

type FilterKey = "tutte" | "daGiustificare" | "giustificate";

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: "tutte", label: "Tutte" },
  { key: "daGiustificare", label: "Da giustificare" },
  { key: "giustificate", label: "Giustificate" },
];

const parseDay = (value?: string): number => {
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

export const AssenzeScreen: React.FC<{ theme?: ThemeMode }> = ({
  theme = "dark",
}) => {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterKey>("tutte");
  const colors = getColors(theme);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      setData(await ApiService.getAssenze());
    } catch (e: any) {
      console.warn(e);
      setError("Impossibile caricare le assenze.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const totale = data.length;
  const giustificate = data.filter((a) => a?.giustificata === true).length;
  const daGiustificare = totale - giustificate;

  const filtered = data
    .filter((item) => {
      if (filter === "giustificate") return item?.giustificata === true;
      if (filter === "daGiustificare") return item?.giustificata !== true;
      return true;
    })
    .sort((a, b) => parseDay(b?.data) - parseDay(a?.data));

  const groups: { key: string; label: string; items: any[] }[] = [];
  for (const item of filtered) {
    const label = item?.quadrimestre || "Assenze";
    const existing = groups.find((g) => g.label === label);
    if (existing) existing.items.push(item);
    else groups.push({ key: `${label}-${groups.length}`, label, items: [item] });
  }

  const renderStat = (
    label: string,
    value: number,
    color: string,
    background: string,
  ) => (
    <View
      style={[
        styles.statBox,
        { backgroundColor: background, borderColor: colors.border },
      ]}
    >
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
        {label}
      </Text>
    </View>
  );

  const cardFor = (item: any, idx: number) => {
    const justified = item?.giustificata === true;
    const lines: string[] = [];
    if (item?.orario) {
      lines.push(
        `Ora: ${item.orario}${item?.ora ? ` · ${item.ora}ª ora` : ""}`,
      );
    }
    lines.push(item?.motivo || "Nessun motivo indicato");
    const calcolo = calcoloLabel(item?.calcolata);
    if (calcolo) lines.push(calcolo);
    if (justified) {
      const who = item?.giustificataDa || "N/D";
      const when = item?.giustificataData ? ` il ${item.giustificataData}` : "";
      lines.push(`Giustificata da ${who}${when}`);
    }

    return (
      <UniversalCard
        key={`${item?.id || "assenza"}-${idx}`}
        subject={item?.tipo || "Assenza"}
        date={item?.data || ""}
        title={
          justified ? undefined : "In attesa di giustificazione"
        }
        content={lines.join("\n")}
        type={item?.tipo || "Assenza"}
        badgeText={justified ? "GIUSTIFICATA" : "DA GIUSTIFICARE"}
        badgeColor={justified ? "#10B981" : "#EF4444"}
        indicator={calcoloIndicator(item?.calcolata, theme)}
        theme={theme}
      />
    );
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
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>
          Assenze & Giustificazioni
        </Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Totale dell'anno scolastico in corso
        </Text>
      </View>

      <View style={styles.statsRow}>
        {renderStat("Totale", totale, colors.tint, colors.cardAlt)}
        {renderStat(
          "Giustificate",
          giustificate,
          colors.success,
          colors.cardAlt,
        )}
        {renderStat(
          "Da giustificare",
          daGiustificare,
          colors.danger,
          colors.cardAlt,
        )}
      </View>

      <View style={styles.filterRow}>
        {FILTERS.map((f) => {
          const active = filter === f.key;
          return (
            <TouchableOpacity
              key={f.key}
              activeOpacity={0.8}
              onPress={() => setFilter(f.key)}
              style={[
                styles.filterChip,
                {
                  backgroundColor: active ? colors.accent : colors.card,
                  borderColor: active ? colors.accent : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.filterText,
                  { color: active ? "#FFFFFF" : colors.textSecondary },
                ]}
              >
                {f.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator color={colors.tint} size="small" />
        </View>
      ) : error ? (
        <Text style={[styles.emptyText, { color: colors.danger }]}>
          {error}
        </Text>
      ) : filtered.length === 0 ? (
        <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
          {totale === 0
            ? "Nessuna assenza registrata."
            : "Nessuna corrispondenza con il filtro attivo."}
        </Text>
      ) : (
        groups.map((group) => (
          <View key={group.key}>
            <View style={styles.groupHeader}>
              <Text
                style={[styles.groupTitle, { color: colors.textSecondary }]}
              >
                {group.label}
              </Text>
              <Text style={[styles.groupCount, { color: colors.tint }]}>
                {group.items.length}
              </Text>
            </View>
            {group.items.map(cardFor)}
          </View>
        ))
      )}

      <Text style={[styles.note, { color: colors.textSecondary }]}>
        Le giustificazioni vanno confermate dal portale Axios della scuola:
        qui vedi solo lo stato.
      </Text>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { padding: 20, paddingBottom: 8 },
  title: { fontSize: 22, fontWeight: "bold" },
  subtitle: { fontSize: 12, marginTop: 6 },
  statsRow: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  statBox: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 12,
    alignItems: "center",
  },
  statValue: { fontSize: 20, fontWeight: "bold" },
  statLabel: { fontSize: 10, marginTop: 4, textAlign: "center" },
  filterRow: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
    marginBottom: 6,
  },
  filterChip: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
  },
  filterText: { fontSize: 12, fontWeight: "600" },
  groupHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    marginTop: 14,
    marginBottom: 4,
  },
  groupTitle: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  groupCount: { fontSize: 12, fontWeight: "bold" },
  loadingBox: { paddingVertical: 30, alignItems: "center" },
  emptyText: {
    textAlign: "center",
    marginTop: 18,
    marginBottom: 10,
    fontStyle: "italic",
    fontSize: 13,
    paddingHorizontal: 20,
  },
  note: {
    textAlign: "center",
    fontSize: 11,
    lineHeight: 16,
    paddingHorizontal: 26,
    marginTop: 18,
    marginBottom: 24,
    fontStyle: "italic",
  },
});
