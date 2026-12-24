// Momenti in cui l'app non deve riavviarsi (per un aggiornamento) ne'
// mostrare avvisi non richiesti: un modulo aperto, un invio, un download.
import { useEffect } from "react"

let count = 0

/** Occupa l'app; la funzione restituita la libera (una volta sola). */
export function holdApp(): () => void {
    count++
    let held = true
    return () => {
        if (held) count--
        held = false
    }
}

export const isAppBusy = () => count > 0

/** Occupa l'app finche' `active` e' vero (modulo aperto, testo scritto). */
export function useHoldApp(active: boolean) {
    useEffect(() => (active ? holdApp() : undefined), [active])
}
