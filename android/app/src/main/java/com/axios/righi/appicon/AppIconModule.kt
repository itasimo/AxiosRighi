package com.axios.righi.appicon

import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Rect
import android.os.Build
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

/**
 * Home-screen shortcuts with a custom name and image.
 *
 * Android cannot rename an installed app or change its icon to an image
 * chosen at runtime, so the app keeps a static launcher icon and the user
 * can pin shortcuts that open it with any name/icon (from the in-app
 * catalog, delivered by OTA updates, or uploaded by the user).
 */
object AppShortcuts {
    private const val SIZE = 432 // 108dp at xxxhdpi
    private const val SAFE = 288 // the 72dp area an adaptive icon always shows

    /**
     * fullBleed = the image is designed as an adaptive icon (catalog icons).
     * Otherwise (user photos) the whole image is shrunk into the safe area
     * so the launcher mask never cuts it, on a background of its average
     * colour.
     */
    fun buildIcon(path: String, fullBleed: Boolean): IconCompat {
        val source = BitmapFactory.decodeFile(path.removePrefix("file://"))
            ?: throw IllegalArgumentException("Immagine non leggibile")
        if (Build.VERSION.SDK_INT < 26) {
            return IconCompat.createWithBitmap(Bitmap.createScaledBitmap(source, 192, 192, true))
        }
        if (fullBleed) {
            return IconCompat.createWithAdaptiveBitmap(
                Bitmap.createScaledBitmap(source, SIZE, SIZE, true),
            )
        }
        val out = Bitmap.createBitmap(SIZE, SIZE, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(out)
        val average = Bitmap.createScaledBitmap(source, 1, 1, true).getPixel(0, 0)
        canvas.drawColor(Color.rgb(Color.red(average), Color.green(average), Color.blue(average)))
        val scale = minOf(SAFE.toFloat() / source.width, SAFE.toFloat() / source.height)
        val w = (source.width * scale).toInt()
        val h = (source.height * scale).toInt()
        val left = (SIZE - w) / 2
        val top = (SIZE - h) / 2
        canvas.drawBitmap(source, null, Rect(left, top, left + w, top + h), null)
        return IconCompat.createWithAdaptiveBitmap(out)
    }

    /** Re-enables MainActivity if an old build (expo-dynamic-icons) disabled it. */
    fun repair(context: Context) {
        try {
            val main = ComponentName(context.packageName, context.packageName + ".MainActivity")
            val pm = context.packageManager
            if (pm.getComponentEnabledSetting(main) != PackageManager.COMPONENT_ENABLED_STATE_DEFAULT) {
                pm.setComponentEnabledSetting(
                    main,
                    PackageManager.COMPONENT_ENABLED_STATE_DEFAULT,
                    PackageManager.DONT_KILL_APP,
                )
            }
        } catch (_: Exception) {
        }
    }
}

/** Runs after every APK update, before the user opens the app. */
class AppIconRepairReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action == Intent.ACTION_MY_PACKAGE_REPLACED) {
            AppShortcuts.repair(context)
        }
    }
}

class AppIconModule(
    private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {
    override fun getName() = "AxiosAppIcon"

    @ReactMethod
    fun canPinShortcut(promise: Promise) {
        promise.resolve(ShortcutManagerCompat.isRequestPinShortcutSupported(reactContext))
    }

    @ReactMethod
    fun pinShortcut(id: String, label: String, imagePath: String, fullBleed: Boolean, promise: Promise) {
        try {
            if (!ShortcutManagerCompat.isRequestPinShortcutSupported(reactContext)) {
                promise.reject("PIN_UNSUPPORTED", "Il launcher non supporta le scorciatoie.")
                return
            }
            // The MainActivity class lives in the source namespace
            // (com.axios.righi.MainActivity) regardless of the build's
            // applicationId, so packageName + ".MainActivity" is wrong for
            // the FCM flavour (com.axiositalia.re.family) and the launcher
            // reports "Unable to launch shortcut". Use the system-provided
            // launch intent, which always resolves to the right component.
            val launch = reactContext.packageManager
                .getLaunchIntentForPackage(reactContext.packageName)
                ?.apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
                ?: Intent(Intent.ACTION_MAIN).apply {
                    setClassName(reactContext.packageName, "com.axios.righi.MainActivity")
                    addCategory(Intent.CATEGORY_LAUNCHER)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
            val shortcut = ShortcutInfoCompat.Builder(reactContext, id)
                .setShortLabel(label.take(24).ifBlank { "Axios" })
                .setLongLabel(label.ifBlank { "Axios" })
                .setIcon(AppShortcuts.buildIcon(imagePath, fullBleed))
                .setIntent(launch)
                .build()
            promise.resolve(ShortcutManagerCompat.requestPinShortcut(reactContext, shortcut, null))
        } catch (error: Exception) {
            promise.reject("PIN_FAILED", error.message, error)
        }
    }

    @ReactMethod
    fun repair(promise: Promise) {
        AppShortcuts.repair(reactContext)
        promise.resolve(null)
    }
}

class AppIconPackage : ReactPackage {
    override fun createNativeModules(
        reactContext: ReactApplicationContext,
    ): List<NativeModule> = listOf(AppIconModule(reactContext))

    override fun createViewManagers(
        reactContext: ReactApplicationContext,
    ): List<ViewManager<*, *>> = emptyList()
}
