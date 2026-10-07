import React from "react";
import { View, Text, StyleSheet } from "react-native";

const StubScreen: React.FC<{ title: string }> = ({ title }) => (
  <View style={styles.container}>
    <Text style={styles.text}>{title} (Prossimamente)</Text>
  </View>
);
const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", alignItems: "center" },
  text: { color: "#888" },
});

export const PagellaScreen = () => <StubScreen title="Pagella" />;
export const ArgomentiScreen = () => <StubScreen title="Argomenti" />;
export const CurriculumScreen = () => <StubScreen title="Curriculum" />;
export const StudenteScreen = () => <StubScreen title="Profilo Studente" />;
