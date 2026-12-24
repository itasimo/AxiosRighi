package com.axios.righi.push

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** Stessi casi di tests/push.test.mjs, che li prepara: vedi npm run test:push. */
class PushRulesTest {
    @Test
    fun ugualeATypeScript() {
        val tables = JSONArray(File("build/push-cases.json").readText())
        var checked = 0
        for (i in 0 until tables.length()) {
            val table = tables.getJSONObject(i)
            val cases = table.getJSONArray("cases")
            for (j in 0 until cases.length()) {
                val c = cases.getJSONObject(j)
                val e = c.getJSONObject("expected")
                assertEquals(
                    table.getString("name") + " #" + j,
                    PushRules.Decision(e.getString("type"), e.getBoolean("show"), e.getString("title"), e.getString("body")),
                    PushRules.decide(table.getJSONObject("rules").toString(), c.getJSONObject("input")),
                )
                checked++
            }
        }
        assertTrue(checked > 50)
    }

    @Test
    fun senzaRegoleSiMostraComE() {
        val n = JSONObject().put("title", "Compiti").put("body", "testo")
        for (rules in listOf(null, "", "{}", "non json", """{"all":true,"other":true,"rules":[{"type":"x","words":"("}]}"""))
            assertEquals(PushRules.Decision("", true, "Compiti", "testo"), PushRules.decide(rules, n))
    }
}
