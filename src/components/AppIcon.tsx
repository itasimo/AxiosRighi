import React from "react"
import { FontAwesome } from "@expo/vector-icons"
import type { StyleProp, TextStyle } from "react-native"
/**
Central icon component.


The app previously used emoji glyphs for icons. They are now rendered with

Font Awesome via @expo/vector-icons (the React Native equivalent of

react-fa, which only works on the web/DOM).
*/
export interface AppIconProps {
    name: string
    size?: number
    color?: string
    style?: StyleProp<TextStyle>
}

/**
Mapping from the legacy emoji glyphs to Font Awesome (react-fa / FA 4.7)

icon names. Used so any place that still receives an emoji string can be

rendered as a proper icon.
*/
export const EMOJI_TO_FA: Record<string, string> = {
    "🏠": "home",
    "📝": "pencil",
    "📊": "bar-chart",
    "📢": "bullhorn",
    "👤": "user",
    "📖": "book",
    "📜": "file-text-o",
    "⚠️": "exclamation-triangle",
    "⚠": "exclamation-triangle",
    "📌": "thumb-tack",
    "⏰": "clock-o",
    "📋": "clipboard",
    "🏅": "trophy",
    "🚪": "sign-out",
    "🎓": "graduation-cap",
    "📁": "folder-open",
    "📚": "book",
    "💳": "credit-card",
    "⚙️": "cog",
    "⚙": "cog",
    "🗓️": "calendar",
    "🗓": "calendar",
    "🧪": "flask",
    "📍": "map-marker",
    "✅": "check",
    "🔥": "fire",
    "📅": "calendar",
    "🌐": "globe",
    "🎉": "gift",
    "🌙": "moon-o",
    "☀️": "sun-o",
    "☀": "sun-o",
    "🎨": "paint-brush",
    "🧭": "compass",
    "🚀": "rocket",
    "🧩": "puzzle-piece",
    "🔐": "lock",
    "↩︎": "undo",
    "↩": "undo",
    "👁️": "eye",
    "👁": "eye",
    "🚫": "ban",
    "★": "star",
    "●": "circle",
    "○": "circle-o",
    "◀": "caret-left",
    "▶": "caret-right",
    "✓": "check",
    "✕": "times",
    "💬": "comments",
    "🌇": "sun-o",
    "👨‍🏫": "user-md",
    "🔀": "random",
    "🪪": "id-card",
    "📂": "folder-open",
    "＋": "plus",
}

/** Resolve an icon name that may be an emoji into a Font Awesome name. */
export const toFaName = (icon?: string): string => {
    if (!icon) return "thumb-tack"
    return EMOJI_TO_FA[icon] || icon
}
export const AppIcon: React.FC<AppIconProps> = ({
    name,
    size = 16,
    color = "#888888",
    style,
}) => (
    <FontAwesome
        name={toFaName(name) as any}
        size={size}
        color={color}
        style={style}
    />
)
export default AppIcon
