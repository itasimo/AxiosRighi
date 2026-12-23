import { Linking, Platform } from "react-native"
import { showDialog } from "../components/Dialog"

/**
 * Apre un link ottenuto dopo un'attesa di rete. Safari blocca senza avvisi le
 * pagine non aperte direttamente da un tocco: sul web se ne chiede un altro.
 */
export async function openLinkAfterWait(url: string, title: string) {
    if (Platform.OS !== "web") {
        await Linking.openURL(url)
        return
    }
    showDialog(title, "Si apre in una nuova pagina.", [
        { text: "Annulla", style: "cancel" },
        { text: "Apri", onPress: () => void Linking.openURL(url) },
    ])
}
