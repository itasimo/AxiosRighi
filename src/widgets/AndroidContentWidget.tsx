"use no memo"

import { riempi, testi } from "../testi"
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
                    text={card.subject || testi.comuni.generale}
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

/** "Aggiornato alle 14:32" (or "ieri alle…" / date when older). */
function updatedLabel(updatedAt: number): string {
    if (!updatedAt) return ""
    const d = new Date(updatedAt)
    const hm =
        String(d.getHours()).padStart(2, "0") +
        ":" +
        String(d.getMinutes()).padStart(2, "0")
    const now = new Date()
    const sameDay = (a: Date, b: Date) =>
        a.getFullYear() === b.getFullYear() &&
        a.getMonth() === b.getMonth() &&
        a.getDate() === b.getDate()
    if (sameDay(d, now))
        return riempi(testi.androidContentWidget.aggiornatoAlle, { hm })
    const yesterday = new Date(now)
    yesterday.setDate(now.getDate() - 1)
    if (sameDay(d, yesterday))
        return riempi(testi.androidContentWidget.aggiornatoIeriAlle, { hm })
    return riempi(testi.androidContentWidget.aggiornatoIlAlle, {
        valore: String(d.getDate()).padStart(2, "0"),
        valore2: String(d.getMonth() + 1).padStart(2, "0"),
        hm,
    })
}

export function AndroidContentWidget({
    model,
    refreshing = false,
}: AndroidContentWidgetProps & { refreshing?: boolean }) {
    const cards =
        model.cards.length > 0
            ? model.cards.slice(0, 30)
            : [
                  {
                      subject: model.title,
                      date: "",
                      content: testi.androidContentWidget.nessunDatoDisponibile,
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
            accessibilityLabel={riempi(
                testi.androidContentWidget.widgetAxiosRighi,
                { title: model.title },
            )}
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
                <FlexWidget
                    clickAction="REFRESH"
                    accessibilityLabel={
                        testi.androidContentWidget.aggiornaWidget
                    }
                    style={{
                        backgroundColor: model.accentColor,
                        borderRadius: 10,
                        paddingHorizontal: 8,
                        paddingVertical: 3,
                    }}
                >
                    <TextWidget
                        text={
                            refreshing
                                ? testi.androidContentWidget.aggiorno
                                : testi.comuni.aggiorna
                        }
                        maxLines={1}
                        style={{
                            color: "#FFFFFF",
                            fontSize: 10,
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
                    text={
                        updatedLabel(model.updatedAt) || testi.comuni.axiosRighi
                    }
                    style={{ color: model.secondaryTextColor, fontSize: 9 }}
                />
            </FlexWidget>
        </FlexWidget>
    )
}
