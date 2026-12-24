import { testi } from "../testi"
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
    showDialog(title, testi.openLink.siApreInUnaNuova, [
        { text: testi.comuni.annulla, style: "cancel" },
        { text: testi.openLink.apri, onPress: () => void Linking.openURL(url) },
    ])
}
