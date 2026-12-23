import React from "react"
import { Linking, StyleProp, Text, TextStyle } from "react-native"

interface Segment {
    text: string
    url?: string
}

const LINK_RE =
    /(https?:\/\/[^\s]+|www\.[^\s]+|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/gi

function trimTrailingPunctuation(url: string): {
    url: string
    trailing: string
} {
    let trimmed = url
    let trailing = ""
    for (;;) {
        if (trimmed.length === 0) break
        const last = trimmed.slice(-1)
        if (/[.,;:!?'"]/.test(last)) {
            trimmed = trimmed.slice(0, -1)
            trailing = last + trailing
        } else if (last === ")" && !trimmed.includes("(")) {
            trimmed = trimmed.slice(0, -1)
            trailing = last + trailing
        } else {
            break
        }
    }
    return { url: trimmed, trailing }
}

export function splitLinks(input: string): Segment[] {
    const segments: Segment[] = []
    const regex = new RegExp(LINK_RE.source, "gi")
    let lastIndex = 0
    let match: RegExpExecArray | null

    while ((match = regex.exec(input)) !== null) {
        const { url, trailing } = trimTrailingPunctuation(match[0])
        if (url.length < 4) continue
        if (match.index > lastIndex) {
            segments.push({ text: input.slice(lastIndex, match.index) })
        }
        segments.push({ text: url, url })
        lastIndex = match.index + match[0].length - trailing.length
    }

    if (lastIndex < input.length) {
        segments.push({ text: input.slice(lastIndex) })
    }
    return segments
}

const ENTITIES: Record<string, string> = {
    nbsp: " ",
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    egrave: "è",
    eacute: "é",
    agrave: "à",
    igrave: "ì",
    ograve: "ò",
    ugrave: "ù",
    Egrave: "È",
    Eacute: "É",
}

function decodeEntities(text: string): string {
    return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
        if (code[0] === "#") {
            const n =
                code[1].toLowerCase() === "x"
                    ? parseInt(code.slice(2), 16)
                    : parseInt(code.slice(1), 10)
            return Number.isFinite(n) ? String.fromCodePoint(n) : m
        }
        return ENTITIES[code] ?? m
    })
}

/** Testo HTML (tag rimossi, a capo da <br>/<p>) con i link riconosciuti. */
function textSegments(html: string): Segment[] {
    const text = decodeEntities(
        html
            .replace(/<br\s*\/?>/gi, "\n")
            .replace(/<\/(p|div|li|tr|h\d)>/gi, "\n")
            .replace(/<[^>]*>/g, ""),
    )
    return splitLinks(text)
}

const ANCHOR_RE =
    /<a\b[^>]*?\bhref\s*=\s*(["'])([\s\S]*?)\1[^>]*>([\s\S]*?)<\/a\s*>/gi

/**
 * Come splitLinks, ma accetta anche l'HTML che Axios lascia nei testi
 * (<a href>, <br>, <b>, entita'): i link <a> diventano link cliccabili.
 */
export function richSegments(input: string): Segment[] {
    if (!/<[a-z!/]|&(#\d+|#x[0-9a-f]+|[a-z]+);/i.test(input)) {
        return splitLinks(input)
    }
    const out: Segment[] = []
    const re = new RegExp(ANCHOR_RE.source, "gi")
    let last = 0
    let m: RegExpExecArray | null
    while ((m = re.exec(input)) !== null) {
        out.push(...textSegments(input.slice(last, m.index)))
        const href = decodeEntities(m[2]).trim()
        const label =
            decodeEntities(m[3].replace(/<[^>]*>/g, "")).trim() || href
        out.push(
            /^(https?:|mailto:|www\.)/i.test(href)
                ? { text: label, url: href }
                : { text: label },
        )
        last = re.lastIndex
    }
    out.push(...textSegments(input.slice(last)))
    return out
}

function openUrl(url: string) {
    const target = /^www\./i.test(url)
        ? `https://${url}`
        : !/^[a-z]+:/i.test(url) && url.includes("@")
          ? `mailto:${url}`
          : url
    Linking.openURL(target).catch((e) => {
        console.warn("Unable to open link:", target, e)
    })
}

interface LinkifiedTextProps {
    text?: string | null
    style?: StyleProp<TextStyle>
    linkColor?: string
    selectable?: boolean
}

export const LinkifiedText: React.FC<LinkifiedTextProps> = ({
    text,
    style,
    linkColor = "#38BDF8",
    selectable = true,
}) => {
    const segments = richSegments(String(text ?? ""))

    return (
        <Text selectable={selectable} style={style}>
            {segments.map((segment, index) =>
                segment.url ? (
                    <Text
                        key={`link-${index}`}
                        style={{
                            color: linkColor,
                            textDecorationLine: "underline",
                        }}
                        onPress={() => openUrl(segment.url as string)}
                    >
                        {segment.text}
                    </Text>
                ) : (
                    segment.text
                ),
            )}
        </Text>
    )
}
