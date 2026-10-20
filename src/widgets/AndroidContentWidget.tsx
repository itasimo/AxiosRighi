"use no memo"

import { FlexWidget, ListWidget, TextWidget } from "react-native-android-widget"
import type { UniversalCardData } from "../components/UniversalCard"

type WidgetHexColor = `#${string}`
type WidgetSectionStyle = "assignments" | "grades" | "announcements" | "default"
export type WidgetTheme = "dark" | "light"

export interface AndroidWidgetCardModel extends Omit<
    UniversalCardData,
    "badgeColor" | "badgeTextColor"
> {
    accentColor: WidgetHexColor
    backgroundColor: WidgetHexColor
    textColor: WidgetHexColor
    secondaryTextColor: WidgetHexColor
    borderColor: WidgetHexColor
    badgeColor?: WidgetHexColor
    badgeTextColor?: WidgetHexColor
    titleChipText?: string
    titleChipColor?: WidgetHexColor
    titleChipTextColor?: WidgetHexColor
}

export interface AndroidWidgetModel {
    sectionKey: string
    title: string
    icon: string
    style: WidgetSectionStyle
    theme: WidgetTheme
    accentColor: WidgetHexColor
    backgroundColor: WidgetHexColor
    textColor: WidgetHexColor
    secondaryTextColor: WidgetHexColor
    borderColor: WidgetHexColor
    cards: AndroidWidgetCardModel[]
    updatedAt: number
}

interface AndroidContentWidgetProps {
    model: AndroidWidgetModel
}

function renderWidgetCard(
    card: AndroidWidgetCardModel,
    index: number,
    style: WidgetSectionStyle,
) {
    const footerParts = [card.badgeText, card.date].filter(Boolean)

    return (
        <FlexWidget
            key={`${card.subject}-${card.date}-${index}`}
            style={{
                width: "match_parent",
                flexDirection: "column",
                backgroundColor: card.backgroundColor,
                borderColor: card.borderColor,
                borderLeftColor: card.accentColor,
                borderLeftWidth: 4,
                borderWidth: 1,
                borderRadius: 12,
                padding: 10,
                marginVertical: 4,
            }}
        >
            <FlexWidget
                style={{
                    width: "match_parent",
                    flexDirection: "row",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: card.title ? 4 : 2,
                }}
            >
                <TextWidget
                    text={card.subject || "GENERALE"}
                    maxLines={1}
                    truncate="END"
                    style={{
                        color: card.accentColor,
                        fontSize: 10,
                        fontWeight: "bold",
                    }}
                />
            </FlexWidget>
            {!!card.title && (
                <FlexWidget
                    style={{
                        width: "match_parent",
                        flexDirection: "row",
                        alignItems: "center",
                        marginBottom: 3,
                    }}
                >
                    <FlexWidget style={{ flex: 1 }}>
                        <TextWidget
                            text={card.title}
                            maxLines={style === "announcements" ? 3 : 2}
                            truncate="END"
                            style={{
                                color: card.textColor,
                                fontSize: 12,
                                fontWeight: "bold",
                            }}
                        />
                    </FlexWidget>
                    {!!card.titleChipText && (
                        <FlexWidget
                            style={{
                                backgroundColor:
                                    card.titleChipColor || card.accentColor,
                                borderRadius: 5,
                                paddingHorizontal: 6,
                                paddingVertical: 2,
                                marginLeft: 6,
                            }}
                        >
                            <TextWidget
                                text={card.titleChipText}
                                maxLines={1}
                                style={{
                                    color: card.titleChipTextColor || "#FFFFFF",
                                    fontSize: style === "grades" ? 11 : 9,
                                    fontWeight: "bold",
                                }}
                            />
                        </FlexWidget>
                    )}
                </FlexWidget>
            )}
            {!!card.content && (
                <TextWidget
                    text={card.content}
                    maxLines={2}
                    truncate="END"
                    style={{
                        color: card.textColor,
                        fontSize: 11,
                        marginBottom: footerParts.length ? 5 : 0,
                    }}
                />
            )}
            {footerParts.length > 0 && (
                <FlexWidget
                    style={{
                        width: "match_parent",
                        flexDirection: "row",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginTop: 2,
                    }}
                >
                    {!!card.badgeText && (
                        <FlexWidget
                            style={{
                                backgroundColor:
                                    card.badgeColor || card.accentColor,
                                borderRadius: 5,
                                paddingHorizontal: 6,
                                paddingVertical: 2,
                            }}
                        >
                            <TextWidget
                                text={card.badgeText}
                                maxLines={1}
                                style={{
                                    color: card.badgeTextColor || "#FFFFFF",
                                    fontSize: style === "grades" ? 11 : 9,
                                    fontWeight: "bold",
                                }}
                            />
                        </FlexWidget>
                    )}
                    {!!card.date && (
                        <TextWidget
                            text={card.date}
                            maxLines={1}
                            truncate="END"
                            style={{
                                color: card.secondaryTextColor,
                                fontSize: 9,
                            }}
                        />
                    )}
                </FlexWidget>
            )}
        </FlexWidget>
    )
}

export function AndroidContentWidget({ model }: AndroidContentWidgetProps) {
    const cards =
        model.cards.length > 0
            ? model.cards.slice(0, 30)
            : [
                  {
                      subject: model.title,
                      date: "",
                      content: "Nessun dato disponibile",
                      accentColor: model.accentColor,
                      backgroundColor: model.backgroundColor,
                      textColor: model.secondaryTextColor,
                      secondaryTextColor: model.secondaryTextColor,
                      borderColor: model.borderColor,
                  },
              ]
    const style = model.style

    return (
        <FlexWidget
            style={{
                width: "match_parent",
                height: "match_parent",
                flexDirection: "column",
                backgroundColor: model.backgroundColor,
                borderColor: model.borderColor,
                borderWidth: 1,
                borderRadius: 16,
                paddingHorizontal: 10,
                paddingVertical: 8,
            }}
            clickAction="OPEN_APP"
            accessibilityLabel={`${model.title}, widget Axios Righi`}
        >
            <FlexWidget
                style={{
                    width: "match_parent",
                    flexDirection: "row",
                    alignItems: "center",
                    marginBottom: 6,
                }}
            >
                <FlexWidget style={{ flex: 1 }}>
                    <TextWidget
                        text={model.title}
                        maxLines={1}
                        truncate="END"
                        style={{
                            color: model.textColor,
                            fontSize: 14,
                            fontWeight: "bold",
                        }}
                    />
                </FlexWidget>
            </FlexWidget>
            <FlexWidget
                style={{
                    width: "match_parent",
                    height: 1,
                    backgroundColor: model.borderColor,
                    marginBottom: 4,
                }}
            />
            <FlexWidget style={{ width: "match_parent", flex: 1 }}>
                <ListWidget
                    style={{ width: "match_parent", height: "match_parent" }}
                >
                    {cards.map((card, index) =>
                        renderWidgetCard(card, index, style),
                    )}
                </ListWidget>
            </FlexWidget>
            <FlexWidget
                style={{
                    width: "match_parent",
                    height: 14,
                    justifyContent: "flex-end",
                    alignItems: "flex-end",
                }}
            >
                <TextWidget
                    text="Axios Righi"
                    style={{ color: model.secondaryTextColor, fontSize: 9 }}
                />
            </FlexWidget>
        </FlexWidget>
    )
}
