import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
} from "react-native";
import { ApiService } from "../services/apiService";
import { UniversalCard } from "../components/UniversalCard";

export const OrarioScreen: React.FC<{ theme?: "dark" | "light" }> = ({
  theme = "dark",
}) => {
  const [data, setData] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const isDark = theme === "dark";

  const loadData = async () => {
    try {
      setData(await ApiService.getOrario());
    } catch (e) {
      console.warn(e);
    }
  };
  useEffect(() => {
    loadData();
  }, []);

  return (
    <ScrollView
      style={[styles.container, isDark ? styles.darkBg : styles.lightBg]}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={loadData}
          tintColor={isDark ? "#FFF" : "#000"}
        />
      }
    >
      <View style={styles.header}>
        <Text
          style={[styles.title, isDark ? styles.textLight : styles.textDark]}
        >
          Orario Scolastico
        </Text>
      </View>
      {data.map((item, idx) => (
        <UniversalCard
          key={idx}
          subject={item.materia || item.ora}
          date={item.giorno}
          content={`Docente: ${item.docente || "N/D"} | Aula: ${item.aula || "N/D"}`}
          badgeText={`Ora ${item.ora || idx + 1}`}
          badgeColor="#38BDF8"
        />
      ))}
    </ScrollView>
  );
};
const styles = StyleSheet.create({
  container: { flex: 1 },
  darkBg: { backgroundColor: "#000000" },
  lightBg: { backgroundColor: "#FFFFFF" },
  header: { padding: 20 },
  title: { fontSize: 22, fontWeight: "bold" },
  textLight: { color: "#FFFFFF" },
  textDark: { color: "#111827" },
});
