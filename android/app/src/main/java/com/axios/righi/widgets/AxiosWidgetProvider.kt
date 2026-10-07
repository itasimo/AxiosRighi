package com.axios.righi.widgets

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.os.Build
import android.widget.RemoteViews
import com.axios.righi.MainActivity
import com.axios.righi.R
import androidx.work.WorkManager
import org.json.JSONObject

abstract class AxiosWidgetProvider : AppWidgetProvider() {
    abstract fun createRemoteViews(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
    ): RemoteViews

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray,
    ) {
        updateWidgets(
            context,
            appWidgetManager,
            ComponentName(context, javaClass),
            appWidgetIds,
        )
    }

    override fun onAppWidgetOptionsChanged(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
        newOptions: android.os.Bundle,
    ) {
        updateWidgets(
            context,
            appWidgetManager,
            ComponentName(context, javaClass),
            intArrayOf(appWidgetId),
        )
    }

    companion object {
        const val PREFS_NAME = "AxiosWidgetPrefs"
        const val PAYLOAD_KEY = "axios_widget_payload"

        fun readPayload(context: Context): JSONObject {
            val json = context
                .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .getString(PAYLOAD_KEY, "{}")
                ?: "{}"
            return try {
                JSONObject(json)
            } catch (_: Exception) {
                JSONObject()
            }
        }

        fun bindLaunchIntent(
            context: Context,
            views: RemoteViews,
            viewId: Int,
            widgetId: Int,
        ) {
            val intent = Intent(context, MainActivity::class.java)
            val pendingIntent = PendingIntent.getActivity(
                context,
                widgetId,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            views.setOnClickPendingIntent(viewId, pendingIntent)
        }

        fun updateWidgets(
            context: Context,
            manager: AppWidgetManager,
            component: ComponentName,
            ids: IntArray,
        ) {
            val provider = when (component.className) {
                QrAppWidgetProvider::class.java.name -> QrAppWidgetProvider()
                UniversalAppWidgetProvider::class.java.name ->
                    UniversalAppWidgetProvider()
                else -> return
            }
            ids.forEach { id ->
                manager.updateAppWidget(
                    id,
                    provider.createRemoteViews(context, manager, id),
                )
            }
        }
    }
}

class QrAppWidgetProvider : AxiosWidgetProvider() {
    override fun createRemoteViews(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
    ): RemoteViews {
        val views = RemoteViews(context.packageName, R.layout.widget_qr)
        val payload = readPayload(context)
        val matrix = payload.optJSONObject("qrCodeMatrix")
        val size = matrix?.optInt("size") ?: 0
        val modules = matrix?.optJSONArray("data")
        if (size > 0 && modules != null && modules.length() == size * size) {
            val quietZone = 4
            val bitmapSize = 384
            val moduleSize = bitmapSize.toFloat() / (size + quietZone * 2)
            val pixels = IntArray(bitmapSize * bitmapSize) { Color.WHITE }
            for (row in 0 until size) {
                for (column in 0 until size) {
                    if (modules.optInt(row * size + column) == 0) continue
                    val left = ((column + quietZone) * moduleSize).toInt()
                    val top = ((row + quietZone) * moduleSize).toInt()
                    val right = (((column + quietZone + 1) * moduleSize).toInt())
                        .coerceAtMost(bitmapSize)
                    val bottom = (((row + quietZone + 1) * moduleSize).toInt())
                        .coerceAtMost(bitmapSize)
                    for (y in top until bottom) {
                        for (x in left until right) {
                            pixels[y * bitmapSize + x] = Color.BLACK
                        }
                    }
                }
            }
            val bitmap = Bitmap.createBitmap(
                pixels,
                bitmapSize,
                bitmapSize,
                Bitmap.Config.ARGB_8888,
            )
            views.setImageViewBitmap(R.id.widget_qr_image, bitmap)
        }
        val options = appWidgetManager.getAppWidgetOptions(appWidgetId)
        val availableWidth = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH)
        val availableHeight = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT)
        val squareSize = (minOf(availableWidth, availableHeight) - 16).coerceAtLeast(40)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            views.setViewLayoutWidth(
                R.id.widget_qr_image,
                squareSize.toFloat(),
                android.util.TypedValue.COMPLEX_UNIT_DIP,
            )
            views.setViewLayoutHeight(
                R.id.widget_qr_image,
                squareSize.toFloat(),
                android.util.TypedValue.COMPLEX_UNIT_DIP,
            )
        }
        bindLaunchIntent(context, views, R.id.widget_qr_root, appWidgetId)
        return views
    }
}

class UniversalAppWidgetProvider : AxiosWidgetProvider() {
    override fun createRemoteViews(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
    ): RemoteViews {
        val views = RemoteViews(context.packageName, R.layout.widget_universal)
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val url = prefs.getString(WidgetPrefs.urlKey(appWidgetId), "")
        val title = prefs.getString(
            WidgetPrefs.titleKey(appWidgetId),
            "",
        ).orEmpty()
        val sectionKey = prefs.getString(
            WidgetPrefs.sectionKey(appWidgetId),
            "",
        ).orEmpty()
        val staticContent = prefs.getString(
            WidgetPrefs.contentKey(appWidgetId),
            "",
        ).orEmpty()
        val raw = if (sectionKey.isNotBlank()) {
            prefs.getString(WidgetPrefs.dataKey(appWidgetId), "").orEmpty()
        } else if (url.isNullOrBlank()) {
            staticContent
        } else {
            prefs.getString(WidgetPrefs.dataKey(appWidgetId), null)
                ?: staticContent
        }
        val options = appWidgetManager.getAppWidgetOptions(appWidgetId)
        val heightDp = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT)
        val lineLimit = ((heightDp - 48) / 22).coerceIn(1, 24)
        val rendered = renderPayload(raw, title)
        views.setTextViewText(R.id.widget_universal_title, rendered.first)
        views.setTextViewText(
            R.id.widget_universal_content,
            rendered.second.take(lineLimit).joinToString("\n")
                .ifBlank { context.getString(R.string.widget_empty_content) },
        )
        bindLaunchIntent(context, views, R.id.widget_universal_root, appWidgetId)
        return views
    }

    override fun onDeleted(context: Context, appWidgetIds: IntArray) {
        super.onDeleted(context, appWidgetIds)
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        appWidgetIds.forEach { id ->
            WorkManager.getInstance(context)
                .cancelUniqueWork(WidgetPrefs.workName(id))
            WorkManager.getInstance(context)
                .cancelUniqueWork(WidgetPrefs.initialWorkName(id))
            prefs.edit()
                .remove(WidgetPrefs.titleKey(id))
                .remove(WidgetPrefs.sectionKey(id))
                .remove(WidgetPrefs.contentKey(id))
                .remove(WidgetPrefs.urlKey(id))
                .remove(WidgetPrefs.dataKey(id))
                .remove(WidgetPrefs.intervalKey(id))
                .apply()
        }
    }

    private fun renderPayload(raw: String, defaultTitle: String): Pair<String, List<String>> {
        if (raw.isBlank()) {
            return defaultTitle.ifBlank {
                "Axios Righi"
            } to emptyList()
        }

        return try {
            when (val value = org.json.JSONTokener(raw).nextValue()) {
                is JSONObject -> {
                    val title = defaultTitle.ifBlank {
                        value.optString("title").ifBlank { "Axios Righi" }
                    }
                    val text = value.optString("text")
                    val items = value.optJSONArray("items")
                    val lines = when {
                        text.isNotBlank() -> text.lines()
                        items != null -> (0 until items.length()).map { index ->
                            val item = items.opt(index)
                            when (item) {
                                is JSONObject -> listOf(
                                    item.optString("title"),
                                    item.optString("description"),
                                ).filter { it.isNotBlank() }.joinToString(" · ")
                                else -> item.toString()
                            }
                        }
                        else -> {
                            val keys = value.keys()
                            buildList {
                                while (keys.hasNext()) {
                                    val key = keys.next()
                                    if (key != "title") add("$key: ${value.opt(key)}")
                                }
                            }
                        }
                    }
                    title to lines
                }
                is org.json.JSONArray -> defaultTitle.ifBlank {
                    "Axios Righi"
                } to (0 until value.length()).map { value.opt(it).toString() }
                else -> defaultTitle.ifBlank {
                    "Axios Righi"
                } to value.toString().lines()
            }
        } catch (_: Exception) {
            defaultTitle.ifBlank {
                "Axios Righi"
            } to raw.lines()
        }
    }
}
