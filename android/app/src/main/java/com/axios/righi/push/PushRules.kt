package com.axios.righi.push

import org.json.JSONArray
import org.json.JSONObject

/**
 * Tipi di notifica scelti dall'utente e testi, preparati da JS
 * (src/push/rules.ts) e salvati: valgono anche ad app chiusa e si cambiano
 * con un OTA. Stessa logica di `decide` in rules.ts, confrontata dai test.
 * Senza regole, o con regole non valide, la notifica si mostra com'e'.
 */
object PushRules {
    data class Decision(val type: String, val show: Boolean, val title: String, val body: String)

    private val ACTION = Regex("Apri\\w+")
    private val PLACEHOLDER = Regex("\\{(\\w+)\\}")

    fun decide(rulesJson: String?, n: JSONObject): Decision {
        val title = n.optString("title")
        val body = n.optString("body")
        return try {
            if (rulesJson.isNullOrEmpty()) Decision("", true, title, body)
            else apply(JSONObject(rulesJson), n, title, body)
        } catch (_: Exception) {
            Decision("", true, title, body)
        }
    }

    private fun apply(table: JSONObject, n: JSONObject, title: String, body: String): Decision {
        val rules = table.getJSONArray("rules").let { a -> (0 until a.length()).map { a.getJSONObject(it) } }
        val action = ACTION.find(field(n, "appAction") + " " + field(n, "appActions"))?.value
        val rule = action?.let { a -> rules.firstOrNull { a in it.optJSONArray("actions").strings() } }
            ?: byWords(rules, title)
            ?: byWords(rules, body)
        return Decision(
            type = rule?.getString("type") ?: "altro",
            show = table.getBoolean("all") &&
                (rule?.getBoolean("show") ?: table.getBoolean("other")),
            title = rule?.let { fill(it, "title", n) } ?: title,
            body = rule?.let { fill(it, "body", n) } ?: body,
        )
    }

    private fun byWords(rules: List<JSONObject>, text: String) = rules.firstOrNull {
        val words = it.optString("words")
        words.isNotEmpty() && Regex(words, RegexOption.IGNORE_CASE).containsMatchIn(text)
    }

    /** Primo modello di cui si trovano tutti i {pezzi}. */
    private fun fill(rule: JSONObject, name: String, n: JSONObject): String? {
        for (model in rule.optJSONArray(name).strings()) {
            var complete = true
            val text = PLACEHOLDER.replace(model) { m ->
                val v = rule.optJSONObject("vars")?.optJSONObject(m.groupValues[1])
                val found = v?.let {
                    Regex(it.getString("re"), RegexOption.IGNORE_CASE)
                        .find(field(n, it.getString("in")))?.groupValues?.getOrNull(1)
                }.orEmpty().trim()
                if (found.isEmpty()) complete = false
                if (v?.optBoolean("sentence") == true) sentence(found) else found
            }
            if (complete) return text
        }
        return null
    }

    private fun sentence(s: String) =
        if (s == s.uppercase()) s.take(1) + s.drop(1).lowercase() else s

    private fun field(n: JSONObject, name: String): String = when (name) {
        "title", "body" -> n.optString(name)
        else -> n.optJSONObject("data")?.optString(name).orEmpty()
    }

    private fun JSONArray?.strings(): List<String> =
        if (this == null) emptyList() else (0 until length()).map { getString(it) }
}
