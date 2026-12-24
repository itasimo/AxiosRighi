import assert from "node:assert/strict"
import test from "node:test"
import {
    assignColors,
    subjectKey,
    SUBJECT_PALETTE,
} from "../src/utils/subjects.ts"

test("nomi diversi della stessa materia", () => {
    for (const [a, b] of [
        ["LC INGLESE", "inglese"],
        ["DISEGNO E ST. ARTE", "disegno e storia dell'arte"],
        ["SCIENZE MOTORIE E SPORTIVE", "scienze motorie"],
        ["Lingua e letteratura italiana", "italiano"],
        ["RELIGIONE CATTOLICA", "religione"],
        ["ED. CIVICA", "EDUCAZIONE CIVICA"],
        ["DIRITTO ED ECONOMIA", "diritto e economia"],
    ])
        assert.equal(subjectKey(a), subjectKey(b))
})

test("materie diverse restano diverse", () => {
    const names =
        "storia|storia e geografia|geografia|scienze naturali|scienze motorie|scienze della terra|informatica|sistemi e reti|2^ lingua|3^ lingua|spagnolo 2^ lingua|diritto|economia politica|economia pubblica".split(
            "|",
        )
    assert.equal(new Set(names.map(subjectKey)).size, names.length)
})

test("colori diversi, e una materia nuova non cambia gli altri", () => {
    const names = Array.from({ length: 15 }, (_, i) =>
        String.fromCharCode(66 + i).repeat(4),
    )
    const first = assignColors(names, {})
    assert.equal(new Set(Object.values(first)).size, 15)
    const more = assignColors(["AAAA", ...names], first)
    for (const n of names) assert.equal(more[n], first[n])
    assert.equal(new Set(Object.values(more)).size, SUBJECT_PALETTE.length)
    assert.deepEqual(assignColors([...names].reverse(), {}), first)
})
