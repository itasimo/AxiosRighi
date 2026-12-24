// Regole e testi del reset della password di Axios.
import { testi } from "../testi"
import { uuid } from "expo-modules-core"

/** Email che la scuola assegna a ogni studente. */
export const SCHOOL_EMAIL_DOMAIN = "studenti.iisfalcone-righi.edu.it"

/** "nome.cognome" diventa l'email scolastica completa. */
export function completeEmail(text: string): string {
    const email = text.trim()
    return email && !email.includes("@")
        ? `${email}@${SCHOOL_EMAIL_DOMAIN}`
        : email
}

export const isEmail = (text: string) =>
    /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(text)

/** Le stesse regole dell'app ufficiale. */
export const PASSWORD_RULES: { label: string; ok: (p: string) => boolean }[] = [
    {
        label: testi.password.da10A19Caratteri,
        ok: (p) => p.length >= 10 && p.length < 20,
    },
    {
        label: testi.password.unaMaiuscolaEUnaMinuscola,
        ok: (p) => /[A-Z]/.test(p) && /[a-z]/.test(p),
    },
    { label: testi.password.unNumero, ok: (p) => /[0-9]/.test(p) },
    {
        label: testi.password.unSimboloTra,
        ok: (p) => /[!@#$%^&*?_~().,]/.test(p),
    },
    {
        label: testi.password.almeno4CaratteriDiversiSenza,
        ok: (p) => new Set(p).size >= 4 && /^[\x21-\x7E]+$/.test(p),
    },
]

export const isValidPassword = (p: string) =>
    PASSWORD_RULES.every((rule) => rule.ok(p))

/**
 * Password temporanea in un testo copiato o incollato: tutta la mail, la riga
 * "Password Temporanea = ...", un suo pezzo ("= ..."), o solo la password con
 * spazi intorno. null se non c'e'.
 */
export function temporaryPasswordFrom(text: string): string | null {
    // Un campo a una riga toglie gli a capo: la frase dopo resta attaccata.
    const clean = text.split(/Si ricorda che/i)[0].trim()
    const afterEquals = clean.match(/(?:^|[\sa-z])=\s+(\S+)/i)
    if (afterEquals) return afterEquals[1]
    // Senza spazio dopo l'uguale, che potrebbe far parte della password:
    // quelle di Axios sono di 10 caratteri.
    const word = clean
        .replace(/^.*Temporanea\s*=/i, "")
        .replace(/^=(?=\S{10}$)/, "")
    if (!/^[\x21-\x7E]{8,20}$/.test(word)) return null
    if (isEmail(word) || /^https?:/i.test(word)) return null
    // Una parola qualsiasi o un numero copiati prima non sono la password.
    return /[^A-Za-z]/.test(word) && /[^0-9]/.test(word) ? word : null
}

/** Password scritta in un campo: se e' un pezzo della mail resta solo quella. */
export function cleanPassword(text: string): string {
    const value = text.trim()
    return /\s|^=/.test(value) ? (temporaryPasswordFrom(value) ?? value) : value
}

const CONSONANTS = "bcdfglmnprstvz"
const VOWELS = "aeiou"

/** Password casuale ma leggibile, es. "Tobira.Melu4829". */
export function generatePassword(): string {
    for (;;) {
        // Byte casuali sicuri del sistema (il 7 e il 9 di un UUID sono fissi).
        const hex = uuid.v4().replace(/-/g, "")
        const bytes = [0, 1, 2, 3, 4, 5, 9, 10].map((i) =>
            parseInt(hex.slice(i * 2, i * 2 + 2), 16),
        )
        const syllables = bytes
            .slice(0, 5)
            .map((b) => CONSONANTS[b % 14] + VOWELS[Math.floor(b / 14) % 5])
        const number = ((bytes[5] << 16) | (bytes[6] << 8) | bytes[7]) % 10000
        const word = syllables.slice(0, 3).join("")
        const password =
            word[0].toUpperCase() +
            word.slice(1) +
            "." +
            syllables.slice(3).join("") +
            String(number).padStart(4, "0")
        if (isValidPassword(password)) return password
    }
}
