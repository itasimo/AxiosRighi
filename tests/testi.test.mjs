// Tutti i testi dell'app stanno in src/testi/it.json: se uno finisce nel
// codice, questo test dice dove.
import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import test from "node:test"
import ts from "typescript"

const testi = JSON.parse(readFileSync("src/testi/it.json", "utf8"))

// File senza testi mostrati: richieste, registro dei log, stub.
const TECNICI =
    /shims|push[\\/](route|pushService|nativePush|config|axiosEncode)\.ts|utils[\\/](subjects|maintenance)\.ts|services[\\/](webProxy|widgetSync|otaUpdates|secureAuth|diagnostics)\.ts/
// Nomi di operazioni per i log, valori di Axios e ricerche sul web.
const PERMESSI =
    /^(use (no )?memo|segna circolare letta|rispondi circolare|link pagamento|(inserisci|modifica|elimina|autorizza) permesso|giustifica assenza|scarica documento|rinnova link allegato|segna pagella letta|segnalazione non salvata|profilo non disponibile|Missing ids to confirm comunicazione as read|Pagella senza identificativi|Uscita anticipata|Orario HTTP|schermata|pagella|\d+deg|\(display-mode: standalone\)|libro isbn)$|^Mozilla|rgba|:\/\//
const LOG =
    /^(console\.|Logger\.|checkForWebUpdate$|require$|Diagnostics|.*\.(replace|split|test)$)/

const files = [
    "App.tsx",
    ...readdirSync("src", { recursive: true })
        .filter((f) => /\.tsx?$/.test(f) && !TECNICI.test(f))
        .map((f) => "src/" + f),
]

const sources = files.map((file) => {
    const text = readFileSync(file, "utf8")
    const kind = file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
    return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind)
})

function ignorato(node) {
    for (let p = node.parent; p && !ts.isStatement(p); p = p.parent) {
        if (ts.isTypeNode(p)) return true
        // Confronti con i valori di Axios.
        if (
            ts.isBinaryExpression(p) &&
            /^[=!]==$/.test(p.operatorToken.getText())
        )
            return true
        if (ts.isCallExpression(p) && LOG.test(p.expression.getText()))
            return true
    }
    return ts.isImportDeclaration(node.parent)
}

test("nessun testo scritto nel codice", () => {
    const trovati = []
    for (const sf of sources) {
        const visita = (node) => {
            let t = null
            if (ts.isJsxText(node))
                t = /[a-zà-ü]{2}/i.test(node.text) && node.text
            else if (
                ts.isStringLiteralLike(node) ||
                node.kind === ts.SyntaxKind.TemplateHead ||
                node.kind === ts.SyntaxKind.TemplateMiddle ||
                node.kind === ts.SyntaxKind.TemplateTail
            )
                t =
                    /[àèéìòù…«]|[a-zà-ü]{2} [a-zà-ü]|^[ (·\d]+[a-zà-ü]{2,}|[a-zà-ü]{2} +$/i.test(
                        node.text,
                    ) &&
                    !ignorato(node) &&
                    node.text
            else if (
                ts.isPropertyAssignment(node) &&
                /^(label|title|text|desc|placeholder)$/.test(
                    node.name.getText(),
                ) &&
                ts.isStringLiteral(node.initializer) &&
                /^[A-Z][A-Za-z]/.test(node.initializer.text)
            )
                t = node.initializer.text
            if (t && t.trim().length > 1 && !PERMESSI.test(t.trim())) {
                const { line } = sf.getLineAndCharacterOfPosition(
                    node.getStart(),
                )
                trovati.push(`${sf.fileName}:${line + 1} ${t.trim()}`)
            }
            ts.forEachChild(node, visita)
        }
        visita(sf)
    }
    assert.deepEqual(trovati, [])
})

test("ogni testo e' usato e riceve i suoi valori", () => {
    const codice = sources.map((s) => s.text).join("\n")
    const altri = readFileSync("src/services/diagnostics.ts", "utf8")
    const inutili = []
    for (const [sezione, voci] of Object.entries(testi))
        for (const chiave of Object.keys(voci))
            if (
                !new RegExp(
                    `(testi\\s*\\.${sezione}|\\bt)\\s*\\.${chiave}\\b`,
                ).test(codice + altri)
            )
                inutili.push(sezione + "." + chiave)
    assert.deepEqual(inutili, [])

    const sbagliati = []
    for (const sf of sources) {
        const visita = (node) => {
            if (
                ts.isCallExpression(node) &&
                node.expression.getText() === "riempi" &&
                ts.isObjectLiteralExpression(node.arguments[1])
            ) {
                const m = /^testi\s*\.(\w+)\s*\.(\w+)$/.exec(
                    node.arguments[0].getText(),
                )
                const dati = node.arguments[1].properties.map((p) =>
                    p.name.getText(),
                )
                const testo = m && testi[m[1]][m[2]]
                for (const [, nome] of (testo || "").matchAll(/\{(\w+)\}/g))
                    if (!dati.includes(nome))
                        sbagliati.push(`${sf.fileName}: ${m[0]} {${nome}}`)
            }
            ts.forEachChild(node, visita)
        }
        visita(sf)
    }
    assert.deepEqual(sbagliati, [])
})
