// Impostazioni: quali notifiche mostrare (vedi push/rules.ts).
import { testi } from "../testi"
import React, { useEffect, useState } from "react"
import { Text } from "react-native"
import { getColors, type ThemeMode } from "../constants/colors"
import { PushPreferencesStore } from "../push/preferences"
import { PushService } from "../push/pushService"
import { PUSH_TYPES, type PushPreferences } from "../push/rules"
import { toast } from "./ui"

export const PushSettings: React.FC<{
    theme: ThemeMode
    renderRow: (
        label: string,
        desc: string,
        value: boolean,
        onChange: (value: boolean) => void,
        disabled?: boolean,
    ) => React.ReactNode
}> = ({ theme, renderRow }) => {
    const colors = getColors(theme)
    const [prefs, setPrefs] = useState<PushPreferences | null>(null)

    useEffect(() => {
        PushPreferencesStore.load().then(setPrefs)
    }, [])

    if (!PushService.canChoose())
        return (
            <Text
                style={{
                    color: colors.textSecondary,
                    fontSize: 13,
                    lineHeight: 18,
                }}
            >
                {testi.pushSettings.perScegliereQualiNotificheRicevere}
            </Text>
        )
    if (!prefs) return null

    const change = (next: PushPreferences) => {
        setPrefs(next)
        PushService.setPreferences(next).catch(() => {
            setPrefs(prefs)
            toast.error(testi.pushSettings.sceltaNonSalvataRiprova)
        })
    }

    return (
        <>
            {renderRow(
                testi.pushSettings.tutteLeNotifiche,
                testi.pushSettings.spentoNessunAvvisoDalRegistro,
                prefs.all,
                (all) => change({ ...prefs, all }),
            )}
            {PUSH_TYPES.map(({ key, label, desc }) => (
                <React.Fragment key={key}>
                    {renderRow(
                        label,
                        desc,
                        prefs.types[key],
                        (value) =>
                            change({
                                ...prefs,
                                types: { ...prefs.types, [key]: value },
                            }),
                        !prefs.all,
                    )}
                </React.Fragment>
            ))}
        </>
    )
}
