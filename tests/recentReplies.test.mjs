import assert from "node:assert/strict"
import test from "node:test"
import {
    rememberRead,
    rememberReply,
    withRecentReplies,
} from "../src/utils/recentReplies.ts"

const item = (id, idAlunno = "1") => ({
    id,
    idAlunno,
    letta: false,
    risposta: { tipoRisposta: "Scelta", opzioniRisposta: ["Sì", "No"] },
})

test("la risposta appena inviata vale per due minuti", () => {
    rememberReply(item("a"), { scelta: 1 }, 1000)
    const [a, b, altro] = withRecentReplies(
        [item("a"), item("b"), item("a", "2")],
        2000,
    )
    assert.equal(a.risposta.isRisposta, true)
    assert.equal(a.risposta.scelta, "No")
    assert.equal(b.risposta.isRisposta, undefined)
    assert.equal(altro.risposta.isRisposta, undefined)
    // Mai arrivata alla scuola: torna da rispondere.
    const [dopo] = withRecentReplies([item("a")], 200_000)
    assert.equal(dopo.risposta.isRisposta, undefined)
})

test("una circolare aperta resta letta", () => {
    rememberRead(item("c"))
    const [c, d] = withRecentReplies([item("c"), item("d")])
    assert.equal(c.letta, true)
    assert.equal(d.letta, false)
})
