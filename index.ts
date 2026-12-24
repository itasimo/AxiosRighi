// Web only: route Axios / school requests through the worker proxy (CORS),
// before diagnostics wraps fetch so the logs show the original URLs.
import { installWebProxy } from "./src/services/webProxy"
import { watchMaintenance } from "./src/utils/maintenance"
installWebProxy()
watchMaintenance()

// Diagnostics first, so every request and error from now on is logged.
import { installDiagnostics } from "./src/services/diagnostics"
installDiagnostics()

import { Platform } from "react-native"
import { registerRootComponent } from "expo"
import { registerWidgetTaskHandler } from "react-native-android-widget"
import App from "./App"
import { startWebApp } from "./src/services/webApp"
import { widgetTaskHandler } from "./src/widgets/widgetTaskHandler"

registerRootComponent(App)
if (Platform.OS === "android") {
    registerWidgetTaskHandler(widgetTaskHandler)
}
// Web: service worker, automatic updates, install prompt.
startWebApp()
