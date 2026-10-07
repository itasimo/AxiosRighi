// ============================================================================
// Android Glance AppWidget Template (`AxiosAppWidget.kt`)
// Reads JSON payload from SharedPreferences and displays homework counters & QR shortcuts.
// ============================================================================

package com.axios.righi.widgets

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.GlanceTheme
import androidx.glance.action.actionStartActivity
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.*
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import org.json.JSONObject

class AxiosAppWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val prefs = context.getSharedPreferences("AxiosWidgetPrefs", Context.MODE_PRIVATE)
        val jsonStr = prefs.getString("axios_widget_payload", "{}")
        val json = JSONObject(jsonStr ?: "{}")

        val homeworkCount = json.optInt("todayHomeworkCount", 0)
        val gradeAvg = json.optString("gradeAverage", "N/D")

        provideContent {
            GlanceTheme {
                Column(
                    modifier = GlanceModifier
                        .fillMaxSize()
                        .background(Color(0xFF1E293B))
                        .padding(16.dp)
                ) {
                    Text(
                        text = "AXIOS RIGHI",
                        style = TextStyle(
                            color = androidx.glance.unit.ColorProvider(Color(0xFF38BDF8)),
                            fontWeight = FontWeight.Bold,
                            fontSize = 12.sp
                        )
                    )
                    Spacer(modifier = GlanceModifier.height(8.dp))
                    Row(modifier = GlanceModifier.fillMaxWidth()) {
                        Column {
                            Text(
                                text = "Compiti Aperti",
                                style = TextStyle(color = androidx.glance.unit.ColorProvider(Color(0xFF94A3B8)), fontSize = 10.sp)
                            )
                            Text(
                                text = "$homeworkCount",
                                style = TextStyle(color = androidx.glance.unit.ColorProvider(Color(0xFFFFFFFF)), fontWeight = FontWeight.Bold, fontSize = 20.sp)
                            )
                        }
                        Spacer(modifier = GlanceModifier.width(24.dp))
                        Column {
                            Text(
                                text = "Media Voti",
                                style = TextStyle(color = androidx.glance.unit.ColorProvider(Color(0xFF94A3B8)), fontSize = 10.sp)
                            )
                            Text(
                                text = gradeAvg,
                                style = TextStyle(color = androidx.glance.unit.ColorProvider(Color(0xFF10B981)), fontWeight = FontWeight.Bold, fontSize = 20.sp)
                            )
                        }
                    }
                }
            }
        }
    }
}

class AxiosAppWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = AxiosAppWidget()
}
