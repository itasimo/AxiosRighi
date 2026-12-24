import { testi } from "../testi"
import { AppIcon } from "./AppIcon"
import { LinkifiedText } from "./LinkifiedText"
import React from "react"
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ViewStyle,
} from "react-native"
import { FadeInView, PressableScale } from "./ui"
import { getSubjectColor } from "../utils/colorHasher"
import { getColors, ThemeMode } from "../constants/colors"

export interface UniversalCardData {
    subject: string
    date: string
    title?: string
    content: string
    badgeText?: string
    badgeColor?: string
    badgeTextColor?: string
    badgeRightText?: string
    badgeRightColor?: string
}

interface UniversalCardProps extends UniversalCardData {
    type?: string
    indicator?: { text: string; color: string }
    unread?: boolean
    sideNote?: string
    /** Voto, grande a destra. */
    grade?: { text: string; color: string }
    isCompleted?: boolean
    muted?: boolean
    onToggleComplete?: () => void
    onPress?: () => void
    style?: ViewStyle
    theme?: ThemeMode
}

const Card: React.FC<UniversalCardProps> = ({
    subject,
    date,
    title,
    content,
    type,
    badgeText,
    badgeColor,
    badgeTextColor,
    badgeRightText,
    badgeRightColor,
    indicator,
    unread,
    sideNote,
    grade,
    isCompleted = false,
    muted = false,
    onToggleComplete,
    onPress,
    style,
    theme = "dark",
}) => {
    "use memo"
    const accentColor = getSubjectColor(type || subject)
    const colors = getColors(theme)

    const hasReadState = unread === true || unread === false
    const isUnread = unread === true
    const cardBackground = !hasReadState
        ? colors.card
        : isUnread
          ? theme === "light"
              ? "#FFF7E8"
              : "#241A08"
          : colors.card
    const leftBorder = !hasReadState
        ? accentColor
        : isUnread
          ? colors.warning
          : colors.border
    const cardOpacity = hasReadState && !isUnread ? 0.42 : 1

    return (
        <FadeInView distance={6} duration={200}>
            <PressableScale
                pressedScale={0.98}
                dimWhenDisabled={false}
                onPress={onPress}
                disabled={!onPress}
                style={[
                    styles.cardContainer,
                    {
                        backgroundColor: cardBackground,
                        borderColor: colors.border,
                        borderLeftColor: leftBorder,
                        opacity: cardOpacity,
                    },
                    isCompleted && {
                        opacity: 0.6,
                        backgroundColor: colors.cardAlt,
                    },
                    muted && {
                        backgroundColor: colors.cardAlt,
                        borderLeftColor: colors.border,
                        opacity: 0.6,
                    },
                    style,
                ]}
            >
                <View style={styles.cardHeader}>
                    <Text
                        numberOfLines={1}
                        style={[
                            styles.subjectText,
                            { color: isUnread ? colors.warning : accentColor },
                        ]}
                    >
                        {subject
                            ? subject.toUpperCase()
                            : testi.comuni.generale}
                    </Text>
                    <Text
                        style={[
                            styles.dateText,
                            {
                                color: isUnread
                                    ? colors.warning
                                    : colors.textSecondary,
                            },
                        ]}
                    >
                        {date}
                    </Text>
                </View>

                <View style={styles.body}>
                    <View style={styles.bodyText}>
                        {title ? (
                            <Text
                                style={[
                                    styles.titleText,
                                    { color: colors.textPrimary },
                                    isUnread && styles.unreadTitle,
                                ]}
                            >
                                {title}
                            </Text>
                        ) : null}

                        <LinkifiedText
                            text={content}
                            selectable={false}
                            linkColor={colors.accent}
                            style={[
                                styles.contentText,
                                { color: colors.textPrimary },
                                isCompleted && styles.completedText,
                            ]}
                        />
                    </View>
                    {grade?.text ? (
                        <Text
                            numberOfLines={1}
                            style={[
                                styles.grade,
                                { color: grade.color },
                                // Giudizi a parole ("Buono"): piu' piccoli.
                                grade.text.length > 4 && styles.gradeLong,
                            ]}
                        >
                            {grade.text}
                        </Text>
                    ) : null}
                </View>

                <View style={styles.cardFooter}>
                    {badgeText ? (
                        <View
                            style={[
                                styles.badge,
                                { backgroundColor: badgeColor || accentColor },
                            ]}
                        >
                            <Text
                                style={[
                                    styles.badgeText,
                                    { color: badgeTextColor || "#FFFFFF" },
                                ]}
                            >
                                {badgeText}
                            </Text>
                        </View>
                    ) : (
                        <View />
                    )}

                    {indicator ? (
                        <View
                            style={[
                                styles.indicator,
                                {
                                    backgroundColor: indicator.color,
                                    flexShrink: 1,
                                },
                            ]}
                        >
                            <Text
                                style={styles.indicatorText}
                                numberOfLines={1}
                            >
                                {indicator.text}
                            </Text>
                        </View>
                    ) : null}

                    {badgeRightText ? (
                        <View
                            style={[
                                styles.badge,
                                styles.badgeRight,
                                {
                                    backgroundColor:
                                        badgeRightColor || accentColor,
                                },
                            ]}
                        >
                            <Text
                                style={[styles.badgeText, { color: "#FFFFFF" }]}
                            >
                                {badgeRightText}
                            </Text>
                        </View>
                    ) : null}

                    {sideNote ? (
                        <Text
                            numberOfLines={1}
                            style={[
                                styles.sideNoteText,
                                { color: colors.textSecondary },
                            ]}
                        >
                            {sideNote}
                        </Text>
                    ) : null}

                    {onToggleComplete ? (
                        <TouchableOpacity
                            style={[
                                styles.checkbox,
                                {
                                    borderColor: colors.textSecondary,
                                    backgroundColor: colors.background,
                                },
                                isCompleted && {
                                    backgroundColor: colors.textPrimary,
                                    borderColor: colors.textPrimary,
                                },
                            ]}
                            onPress={onToggleComplete}
                        >
                            {isCompleted && (
                                <Text
                                    style={[
                                        styles.checkmark,
                                        { color: colors.card },
                                    ]}
                                >
                                    <AppIcon
                                        name="check"
                                        size={14}
                                        color={colors.card}
                                    />
                                </Text>
                            )}
                        </TouchableOpacity>
                    ) : null}
                </View>
            </PressableScale>
        </FadeInView>
    )
}

/** Si ridisegna solo se cambia qualcosa di quello che mostra. */
export const UniversalCard = React.memo(Card)

const styles = StyleSheet.create({
    cardContainer: {
        borderRadius: 12,
        padding: 16,
        marginVertical: 6,
        marginHorizontal: 16,
        borderLeftWidth: 6,
        borderWidth: 1,
    },
    cardHeader: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: 6,
    },
    subjectText: {
        flexShrink: 1,
        marginRight: 8,
        fontSize: 12,
        fontWeight: "900",
    },
    dateText: {
        fontSize: 11,
    },
    titleText: {
        fontSize: 15,
        fontWeight: "bold",
        marginBottom: 4,
    },
    body: { flexDirection: "row", alignItems: "center" },
    bodyText: { flex: 1 },
    grade: {
        fontSize: 30,
        fontWeight: "900",
        marginLeft: 12,
        maxWidth: "45%",
    },
    gradeLong: { fontSize: 17 },
    unreadTitle: { fontWeight: "900" },
    contentText: {
        fontSize: 14,
        lineHeight: 20,
        marginBottom: 8,
    },
    completedText: {
        textDecorationLine: "line-through",
        opacity: 0.7,
    },
    cardFooter: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        marginTop: 4,
    },
    badge: {
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 4,
    },
    badgeRight: { marginLeft: "auto" },
    indicator: {
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 4,
        marginLeft: 8,
    },
    indicatorText: {
        fontSize: 10,
        fontWeight: "700",
        color: "#FFFFFF",
    },
    sideNoteText: {
        fontSize: 10,
        marginLeft: "auto",
        maxWidth: 120,
        textAlign: "right",
    },
    badgeText: {
        fontSize: 10,
        fontWeight: "700",
    },
    checkbox: {
        width: 24,
        height: 24,
        borderRadius: 4,
        borderWidth: 2,
        justifyContent: "center",
        alignItems: "center",
    },
    checkmark: {
        fontSize: 12,
        fontWeight: "bold",
    },
})
