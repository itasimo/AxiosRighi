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
    const segments = splitLinks(String(text ?? ""))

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
