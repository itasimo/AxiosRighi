package com.axios.righi.widgets

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.work.WorkManager
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import org.json.JSONArray
import org.json.JSONObject

class AxiosWidgetBridgeModule(
    private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {
    override fun getName() = "AndroidWidgetBridge"

    @ReactMethod
    fun setWidgetPayload(payload: String, promise: Promise) {
        try {
            reactContext.getSharedPreferences(
                AxiosWidgetProvider.PREFS_NAME,
                Context.MODE_PRIVATE,
            ).edit()
                .putString(AxiosWidgetProvider.PAYLOAD_KEY, payload)
                .apply()

            val manager = AppWidgetManager.getInstance(reactContext)
            listOf(
                QrAppWidgetProvider::class.java,
                UniversalAppWidgetProvider::class.java,
            ).forEach { providerClass ->
                val component = ComponentName(reactContext, providerClass)
                val ids = manager.getAppWidgetIds(component)
                if (ids.isNotEmpty()) {
                    AxiosWidgetProvider.updateWidgets(reactContext, manager, component, ids)
                }
            }
            promise.resolve(null)
        } catch (error: Exception) {
            promise.reject("WIDGET_SYNC_FAILED", "Could not update Android widgets.", error)
        }
    }

    @ReactMethod
    fun getWidgetInstances(promise: Promise) {
        try {
            val manager = AppWidgetManager.getInstance(reactContext)
            val prefs = reactContext.getSharedPreferences(
                AxiosWidgetProvider.PREFS_NAME,
                Context.MODE_PRIVATE,
            )
            val instances = JSONArray()
            listOf(
                "qr" to QrAppWidgetProvider::class.java,
                "content" to UniversalAppWidgetProvider::class.java,
            ).forEach { (kind, providerClass) ->
                val ids = manager.getAppWidgetIds(ComponentName(reactContext, providerClass))
                ids.forEach { id ->
                    instances.put(
                        JSONObject()
                            .put("id", id)
                            .put("kind", kind)
                            .put("sectionKey", prefs.getString(WidgetPrefs.sectionKey(id), ""))
                            .put("title", prefs.getString(WidgetPrefs.titleKey(id), ""))
                            .put("content", prefs.getString(WidgetPrefs.contentKey(id), ""))
                            .put("url", prefs.getString(WidgetPrefs.urlKey(id), ""))
                            .put("intervalMinutes", prefs.getInt(WidgetPrefs.intervalKey(id), 30)),
                    )
                }
            }
            promise.resolve(instances.toString())
        } catch (error: Exception) {
            promise.reject("WIDGET_LIST_FAILED", "Could not list Android widgets.", error)
        }
    }

    @ReactMethod
    fun consumeLastPinnedWidget(promise: Promise) {
        try {
            val prefs = reactContext.getSharedPreferences(
                AxiosWidgetProvider.PREFS_NAME,
                Context.MODE_PRIVATE,
            )
            val pinnedWidget = prefs.getString(WidgetPrefs.LAST_PINNED_WIDGET_KEY, null)
            prefs.edit().remove(WidgetPrefs.LAST_PINNED_WIDGET_KEY).commit()
            promise.resolve(pinnedWidget)
        } catch (error: Exception) {
            promise.reject("WIDGET_PIN_RESULT_FAILED", "Could not read widget placement result.", error)
        }
    }

    @ReactMethod
    fun requestWidgetPin(kind: String, configurationJson: String, promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
                promise.resolve(false)
                return
            }
            val provider = when (kind) {
                "qr" -> QrAppWidgetProvider::class.java
                "content" -> UniversalAppWidgetProvider::class.java
                else -> {
                    promise.reject("INVALID_WIDGET_KIND", "Unsupported widget type.")
                    return
                }
            }
            val manager = AppWidgetManager.getInstance(reactContext)
            if (!manager.isRequestPinAppWidgetSupported) {
                promise.resolve(false)
                return
            }

            val requestCode = System.currentTimeMillis().toInt()
            val callbackIntent = Intent(reactContext, WidgetPinReceiver::class.java)
                .setAction("${reactContext.packageName}.WIDGET_PINNED.$requestCode")
                .setData(android.net.Uri.parse("axiosrighi://widget-pinned/$requestCode"))
                .putExtra(WidgetPinReceiver.CONFIGURATION_KEY, configurationJson)
                .putExtra(WidgetPinReceiver.KIND_KEY, kind)
            val callback = PendingIntent.getBroadcast(
                reactContext,
                requestCode,
                callbackIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        PendingIntent.FLAG_MUTABLE
                    } else {
                        0
                    },
            )
            promise.resolve(
                manager.requestPinAppWidget(ComponentName(reactContext, provider), null, callback),
            )
        } catch (error: Exception) {
            promise.reject("WIDGET_PIN_FAILED", "Could not request widget placement.", error)
        }
    }

    @ReactMethod
    fun syncWidgetContents(contentsJson: String, promise: Promise) {
        try {
            val contents = JSONObject(contentsJson)
            val manager = AppWidgetManager.getInstance(reactContext)
            val component = ComponentName(reactContext, UniversalAppWidgetProvider::class.java)
            val existingIds = manager.getAppWidgetIds(component).toSet()
            val prefs = reactContext.getSharedPreferences(
                AxiosWidgetProvider.PREFS_NAME,
                Context.MODE_PRIVATE,
            )
            val editor = prefs.edit()
            val updateIds = mutableListOf<Int>()
            val keys = contents.keys()
            while (keys.hasNext()) {
                val id = keys.next().toIntOrNull() ?: continue
                if (id !in existingIds) continue
                val item = contents.optJSONObject(id.toString()) ?: continue
                editor.putString(WidgetPrefs.dataKey(id), item.optString("content"))
                val title = item.optString("title")
                if (title.isNotBlank()) editor.putString(WidgetPrefs.titleKey(id), title)
                updateIds.add(id)
            }
            editor.apply()
            if (updateIds.isNotEmpty()) {
                AxiosWidgetProvider.updateWidgets(
                    reactContext,
                    manager,
                    component,
                    updateIds.toIntArray(),
                )
            }
            promise.resolve(null)
        } catch (error: Exception) {
            promise.reject("WIDGET_CONTENT_SYNC_FAILED", "Could not sync widget data.", error)
        }
    }
}

class AxiosWidgetPackage : ReactPackage {
    override fun createNativeModules(
        reactContext: ReactApplicationContext,
    ): List<NativeModule> = listOf(AxiosWidgetBridgeModule(reactContext))

    override fun createViewManagers(
        reactContext: ReactApplicationContext,
    ): List<ViewManager<*, *>> = emptyList()
}

internal object WidgetPrefs {
    const val LAST_PINNED_WIDGET_KEY = "last_pinned_widget"
    fun titleKey(id: Int) = "widget_title_$id"
    fun sectionKey(id: Int) = "widget_section_$id"
    fun contentKey(id: Int) = "widget_content_$id"
    fun urlKey(id: Int) = "widget_url_$id"
    fun dataKey(id: Int) = "widget_data_$id"
    fun intervalKey(id: Int) = "widget_interval_$id"
    fun workName(id: Int) = "axios_widget_poll_$id"
    fun initialWorkName(id: Int) = "axios_widget_initial_$id"
}

class WidgetPinReceiver : android.content.BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val widgetId = intent.getIntExtra(
            AppWidgetManager.EXTRA_APPWIDGET_ID,
            AppWidgetManager.INVALID_APPWIDGET_ID,
        )
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) return

        val kind = intent.getStringExtra(KIND_KEY)
        val configJson = intent.getStringExtra(CONFIGURATION_KEY) ?: "{}"
        val config = try {
            JSONObject(configJson)
        } catch (error: Exception) {
            android.util.Log.e("AxiosWidget", "Invalid widget preset received.", error)
            JSONObject()
        }
        val prefs = context.getSharedPreferences(
            AxiosWidgetProvider.PREFS_NAME,
            Context.MODE_PRIVATE,
        )
        val editor = prefs.edit()
        if (kind == "content") {
            val sectionKey = config.optString("sectionKey")
            val url = config.optString("url")
            val interval = config.optInt("intervalMinutes", 30).coerceIn(15, 1440)
            editor.putString(WidgetPrefs.sectionKey(widgetId), sectionKey)
                .putString(WidgetPrefs.titleKey(widgetId), config.optString("title"))
                .putString(WidgetPrefs.contentKey(widgetId), config.optString("content"))
                .putString(WidgetPrefs.urlKey(widgetId), url)
                .putInt(WidgetPrefs.intervalKey(widgetId), interval)
        }
        editor.apply()
        if (kind == "content") {
            val sectionKey = config.optString("sectionKey")
            val url = config.optString("url")
            if (sectionKey.isBlank() && url.isNotBlank()) {
                val validUrl = runCatching { java.net.URL(url) }.getOrNull()
                if (validUrl != null && validUrl.protocol == "https" && validUrl.host.isNotBlank()) {
                    WidgetRefreshScheduler.schedule(
                        context,
                        widgetId,
                        config.optInt("intervalMinutes", 30).coerceIn(15, 1440),
                    )
                } else {
                    android.util.Log.e("AxiosWidget", "Ignoring non-HTTPS widget URL preset.")
                }
            }
        }
        prefs.edit()
            .putString(
                WidgetPrefs.LAST_PINNED_WIDGET_KEY,
                JSONObject()
                    .put("id", widgetId)
                    .put("kind", kind)
                    .put("sectionKey", config.optString("sectionKey"))
                    .put("title", config.optString("title"))
                    .toString(),
            )
            .apply()

        val manager = AppWidgetManager.getInstance(context)
        val provider = if (kind == "qr") {
            QrAppWidgetProvider::class.java
        } else {
            UniversalAppWidgetProvider::class.java
        }
        AxiosWidgetProvider.updateWidgets(
            context,
            manager,
            ComponentName(context, provider),
            intArrayOf(widgetId),
        )
    }

    companion object {
        const val KIND_KEY = "widget_kind"
        const val CONFIGURATION_KEY = "widget_configuration"
    }
}

internal object WidgetRefreshScheduler {
    fun schedule(context: Context, widgetId: Int, intervalMinutes: Int) {
        val constraints = androidx.work.Constraints.Builder()
            .setRequiredNetworkType(androidx.work.NetworkType.CONNECTED)
            .build()
        val input = androidx.work.workDataOf(WidgetRefreshWorker.WIDGET_ID_KEY to widgetId)
        val workManager = androidx.work.WorkManager.getInstance(context)
        workManager.enqueueUniqueWork(
            WidgetPrefs.initialWorkName(widgetId),
            androidx.work.ExistingWorkPolicy.REPLACE,
            androidx.work.OneTimeWorkRequestBuilder<WidgetRefreshWorker>()
                .setInputData(input)
                .setConstraints(constraints)
                .build(),
        )
        workManager.enqueueUniquePeriodicWork(
            WidgetPrefs.workName(widgetId),
            androidx.work.ExistingPeriodicWorkPolicy.UPDATE,
            androidx.work.PeriodicWorkRequestBuilder<WidgetRefreshWorker>(
                intervalMinutes.toLong(),
                java.util.concurrent.TimeUnit.MINUTES,
            )
                .setInputData(input)
                .setConstraints(constraints)
                .build(),
        )
    }
}
