// Personal edits to compiti and verifiche, saved only on the phone.
// The registro data is never changed: edits are applied on top of it.
//  - move:   a registro item shown on another date (the original date keeps
//            a faded card that says where it went)
//  - cancel: a registro item kept as a faded "annullata" card
//  - add:    an item that is not on the registro
import { riempi, testi } from "../testi"
import AsyncStorage from "@react-native-async-storage/async-storage"
import { Logger } from "./diagnostics"

export type AgendaKind = "verifica" | "compito"

export interface AgendaEdit {
    id: string
    kind: AgendaKind
    action: "move" | "cancel" | "add"
    /** agendaKey of the registro item (move/cancel). */
    source?: string
    /** Registro date of the item (move/cancel), dd/mm/yyyy. */
    originalDate?: string
    /** New date (move/add), dd/mm/yyyy. */
    date?: string
    /** Only for add. */
    materia?: string
    text?: string
    updatedAt: number
}

export type AgendaStatus =
    | "registro"
    | "moved" // shown on the new date
    | "moved-away" // faded card on the original date
    | "cancelled"
    | "added"

export interface AgendaMeta {
    status: AgendaStatus
    edit?: AgendaEdit
    /** The registro item as it came from Axios (not for added items). */
    original?: any
}

/** Item with the edit info used by the UI. */
export type AgendaItem = any & { _agenda: AgendaMeta }

const STORAGE_KEY = "@agenda_edits"

/** Stable key of a registro item (same idea as compitoKey). */
export function agendaKey(kind: AgendaKind, item: any): string {
    const text = kind === "compito" ? item?.compito : item?.verifica
    return [
        kind,
        item?.id ?? "",
        item?.materia ?? "",
        item?.perGiorno ?? "",
        text ?? "",
    ]
        .map((v) => String(v))
        .join("|")
}

/** True when the item is shown in counts, difficulty and Home. */
export const isAgendaActive = (item: any) => {
    const s = item?._agenda?.status
    return s !== "moved-away" && s !== "cancelled"
}

/** Item to use for the "done" checkbox: moved compiti keep the original key. */
export const agendaDoneItem = (item: any) => item?._agenda?.original ?? item

let cache: AgendaEdit[] | null = null
const listeners = new Set<(edits: AgendaEdit[]) => void>()

async function persist(next: AgendaEdit[]) {
    cache = next
    listeners.forEach((l) => l(next))
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next))
}

export const AgendaEdits = {
    async load(): Promise<AgendaEdit[]> {
        if (cache) return cache
        try {
            const raw = await AsyncStorage.getItem(STORAGE_KEY)
            const parsed = raw ? JSON.parse(raw) : []
            cache = Array.isArray(parsed) ? parsed : []
        } catch {
            cache = []
        }
        return cache
    },

    subscribe(listener: (edits: AgendaEdit[]) => void): () => void {
        listeners.add(listener)
        return () => {
            listeners.delete(listener)
        }
    },

    /** Moves a registro item, or an item already moved, to `date`. */
    async move(kind: AgendaKind, original: any, date: string) {
        const edits = await this.load()
        const source = agendaKey(kind, original)
        const rest = edits.filter((e) => e.source !== source)
        // Moving back to the registro date is the same as no edit.
        if (date === original?.perGiorno) {
            Logger.log("action", "agenda: ripristina " + kind)
            return persist(rest)
        }
        Logger.log("action", "agenda: sposta " + kind, { date })
        return persist([
            ...rest,
            {
                id: "m" + Date.now().toString(36),
                kind,
                action: "move",
                source,
                originalDate: original?.perGiorno,
                date,
                updatedAt: Date.now(),
            },
        ])
    },

    async cancel(kind: AgendaKind, original: any) {
        const edits = await this.load()
        const source = agendaKey(kind, original)
        Logger.log("action", "agenda: annulla " + kind)
        return persist([
            ...edits.filter((e) => e.source !== source),
            {
                id: "c" + Date.now().toString(36),
                kind,
                action: "cancel",
                source,
                originalDate: original?.perGiorno,
                updatedAt: Date.now(),
            },
        ])
    },

    /** Removes any edit on a registro item. */
    async restore(kind: AgendaKind, original: any) {
        const edits = await this.load()
        const source = agendaKey(kind, original)
        Logger.log("action", "agenda: ripristina " + kind)
        return persist(edits.filter((e) => e.source !== source))
    },

    /** Adds a new item, or updates an added one when `id` is given. */
    async saveAdded(
        data: { kind: AgendaKind; materia: string; text: string; date: string },
        id?: string,
    ) {
        const edits = await this.load()
        Logger.log(
            "action",
            (id ? "agenda: modifica " : "agenda: aggiungi ") + data.kind,
            {
                date: data.date,
            },
        )
        const edit: AgendaEdit = {
            id: id ?? "a" + Date.now().toString(36),
            kind: data.kind,
            action: "add",
            materia: data.materia.trim(),
            text: data.text.trim(),
            date: data.date,
            updatedAt: Date.now(),
        }
        return persist(
            id ? edits.map((e) => (e.id === id ? edit : e)) : [...edits, edit],
        )
    },

    async remove(id: string) {
        const edits = await this.load()
        Logger.log("action", "agenda: elimina aggiunta")
        return persist(edits.filter((e) => e.id !== id))
    },

    async clear() {
        cache = []
        listeners.forEach((l) => l([]))
        await AsyncStorage.removeItem(STORAGE_KEY)
    },
}

function addedItem(edit: AgendaEdit): AgendaItem {
    const base = {
        id: edit.id,
        materia: edit.materia || "",
        perGiorno: edit.date,
        _agenda: { status: "added" as const, edit },
    }
    return edit.kind === "compito"
        ? { ...base, compito: edit.text || "" }
        : { ...base, verifica: edit.text || "", descrizione: "" }
}

/**
 * Registro items with the edits applied. Moved items appear twice: the
 * faded card on the original date and the active one on the new date.
 * Use `isAgendaActive` to skip faded cards in counts.
 */
export function applyAgendaEdits(
    kind: AgendaKind,
    items: any[],
    edits: AgendaEdit[],
): AgendaItem[] {
    const bySource = new Map<string, AgendaEdit>()
    for (const e of edits) {
        if (e.kind === kind && e.source) bySource.set(e.source, e)
    }
    const out: AgendaItem[] = []
    for (const item of items || []) {
        const edit = bySource.get(agendaKey(kind, item))
        if (!edit) {
            out.push({ ...item, _agenda: { status: "registro" } })
        } else if (edit.action === "cancel") {
            out.push({
                ...item,
                _agenda: { status: "cancelled", edit, original: item },
            })
        } else {
            out.push({
                ...item,
                _agenda: { status: "moved-away", edit, original: item },
            })
            out.push({
                ...item,
                perGiorno: edit.date,
                _agenda: { status: "moved", edit, original: item },
            })
        }
    }
    for (const e of edits) {
        if (e.kind === kind && e.action === "add") out.push(addedItem(e))
    }
    return out
}

/** Only what the student actually has: for Home and widgets. */
export const effectiveAgenda = (
    kind: AgendaKind,
    items: any[],
    edits: AgendaEdit[],
) => applyAgendaEdits(kind, items, edits).filter(isAgendaActive)

/** Short label for the card, or null for untouched registro items. */
export function agendaLabel(item: any): string | null {
    const meta: AgendaMeta | undefined = item?._agenda
    if (!meta || meta.status === "registro") return null
    const t = testi.agendaEdits
    const compito = meta.edit?.kind === "compito"
    switch (meta.status) {
        case "moved":
            return riempi(
                compito ? t.compitoSpostatoDaTe : t.verificaSpostataDaTe,
                { data: meta.edit?.originalDate ?? "?" },
            )
        case "moved-away":
            return riempi(
                compito ? t.compitoSpostatoAl : t.verificaSpostataAl,
                {
                    data: meta.edit?.date ?? "?",
                },
            )
        case "cancelled":
            return compito ? t.compitoAnnullato : t.verificaAnnullata
        case "added":
            return compito ? t.compitoAggiunto : t.verificaAggiunta
        default:
            return null
    }
}
