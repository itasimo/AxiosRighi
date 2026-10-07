package com.axios.righi.widgets

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.util.Log
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.net.HttpURLConnection
import java.net.URL

class WidgetRefreshWorker(
    context: Context,
    params: WorkerParameters,
) : Worker(context, params) {
    override fun doWork(): Result {
        val widgetId = inputData.getInt(
            WIDGET_ID_KEY,
            AppWidgetManager.INVALID_APPWIDGET_ID,
        )
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) return Result.failure()
        val prefs = applicationContext.getSharedPreferences(
            AxiosWidgetProvider.PREFS_NAME,
            Context.MODE_PRIVATE,
        )
        val endpoint = prefs.getString(WidgetPrefs.urlKey(widgetId), "")
            .orEmpty()
        if (endpoint.isBlank()) return Result.success()

        val connection = try {
            val url = URL(endpoint)
            require(url.protocol.equals("https", ignoreCase = true)) {
                "Widget data URLs must use HTTPS."
            }
            (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 10_000
                readTimeout = 10_000
                setRequestProperty("Accept", "application/json, text/plain")
            }
        } catch (error: Exception) {
            Log.w(TAG, "Invalid widget endpoint for widget $widgetId.", error)
            return Result.failure()
        }

        return try {
            connection.connect()
            if (connection.responseCode !in 200..299) {
                Log.w(TAG, "Widget endpoint returned HTTP ${connection.responseCode}.")
                return Result.retry()
            }
            val response = connection.inputStream.bufferedReader().use { reader ->
                val output = StringBuilder()
                val buffer = CharArray(4096)
                while (true) {
                    val count = reader.read(buffer)
                    if (count < 0) break
                    if (output.length + count > MAX_RESPONSE_CHARS) {
                        throw IllegalStateException("Widget response is too large.")
                    }
                    output.append(buffer, 0, count)
                }
                output.toString()
            }
            prefs.edit()
                .putString(WidgetPrefs.dataKey(widgetId), response)
                .apply()
            val manager = AppWidgetManager.getInstance(applicationContext)
            AxiosWidgetProvider.updateWidgets(
                applicationContext,
                manager,
                ComponentName(applicationContext, UniversalAppWidgetProvider::class.java),
                intArrayOf(widgetId),
            )
            Result.success()
        } catch (error: Exception) {
            Log.w(TAG, "Could not refresh widget $widgetId.", error)
            Result.retry()
        } finally {
            connection.disconnect()
        }
    }

    companion object {
        const val WIDGET_ID_KEY = "widgetId"
        private const val TAG = "AxiosWidgetRefresh"
        private const val MAX_RESPONSE_CHARS = 64 * 1024
    }
}
