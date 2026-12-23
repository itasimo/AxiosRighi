// Regole decise dalla scuola, lette dal campo `security` dello studente
// (un carattere per permesso, posizioni da 0) come fa l'app ufficiale.
// Valori diversi da quelli elencati non bloccano nulla.

export interface SchoolRules {
    /** Puo' giustificare le assenze. */
    giustifica: boolean
    /** Motivo della giustificazione: non chiesto, facoltativo o da scegliere. */
    motivo: "nascosto" | "facoltativo" | "obbligatorio"
    /** Perche' non si possono inviare o autorizzare permessi (null = si puo'). */
    permessiBloccati: string | null
    /** La scuola accetta nuove richieste di permesso. */
    nuovePermessi: boolean
}

/** Eta' in anni da "gg/mm/aaaa", null se la data non e' leggibile. */
export function ageFrom(date: unknown, today = new Date()): number | null {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(date ?? "").trim())
    if (!m) return null
    const [day, month, year] = [Number(m[1]), Number(m[2]), Number(m[3])]
    const hadBirthday =
        today.getMonth() + 1 > month ||
        (today.getMonth() + 1 === month && today.getDate() >= day)
    return today.getFullYear() - year - (hadBirthday ? 0 : 1)
}

export function schoolRules(studente: any, today = new Date()): SchoolRules {
    const flag = (i: number) => String(studente?.security ?? "").charAt(i)
    const age = ageFrom(studente?.dataNascita, today)
    return {
        giustifica: studente?.flagGiustifica !== false,
        motivo:
            flag(33) === "0"
                ? "nascosto"
                : flag(33) === "2"
                  ? "facoltativo"
                  : "obbligatorio",
        permessiBloccati:
            flag(14) === "1"
                ? "La scuola ha disattivato i permessi per questo account."
                : age !== null && age < 18
                  ? "Solo gli studenti maggiorenni possono inviare o autorizzare permessi."
                  : null,
        nuovePermessi: flag(29) !== "0",
    }
}
