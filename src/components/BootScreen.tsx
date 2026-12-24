// Mostrata mentre l'app si avvia: stesso aspetto dello splash, cosi' il
// passaggio non si nota e lo schermo non resta mai vuoto.
import React from "react"
import { ActivityIndicator, Image, StyleSheet, Text, View } from "react-native"

export const BootScreen: React.FC<{ message?: string }> = ({ message }) => (
    <View style={styles.container}>
        <Image
            source={require("../../assets/splash-icon.png")}
            style={styles.logo}
            resizeMode="contain"
            accessible={false}
        />
        <ActivityIndicator color="#38BDF8" />
        {!!message && <Text style={styles.text}>{message}</Text>}
    </View>
)

const styles = StyleSheet.create({
    container: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#0F172A",
        gap: 16,
    },
    logo: { width: 140, height: 140 },
    text: { color: "#CBD5E1", fontSize: 14 },
})
