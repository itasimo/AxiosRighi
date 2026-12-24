// Web (PWA) only: pick the icon and name used when installing the app on
// the home screen. Nothing is saved (see services/webInstallIcon.ts).
import { riempi, testi } from "../testi"
import React, { useState } from "react"
import {
    ActivityIndicator,
    Image,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native"
import { Asset } from "expo-asset"
import { getColors, type ThemeMode } from "../constants/colors"
import { APP_ICONS } from "../constants/appIdentity"
import { INSTALL_PAGE_URL } from "../constants/updateConfig"
import { WebInstallIcon } from "../services/webInstallIcon"
import { WebInstall } from "../services/webApp"
import { AppIcon } from "./AppIcon"
import { PressableScale, toast } from "./ui"

const CHOICES = [
    {
        key: "original",
        label: testi.comuni.originale,
        image: require("../../assets/icon.png"),
    },
    ...APP_ICONS,
]

/** L'icona si decide quando si aggiunge: dopo, il telefono non la cambia. */
const REPLACE_STEPS = WebInstall.isIOS()
    ? [
          riempi(testi.webInstallIconPicker.apriInSafariEScegli, {
              INSTALL_PAGE_URL: INSTALL_PAGE_URL.replace("https://", ""),
          }),
          testi.webInstallIconPicker.aggiungiDiNuovoLApp,
          testi.webInstallIconPicker.soloQuandoSeiDentroTogli,
      ]
    : [
          testi.webInstallIconPicker.rimuoviLAppEApri,
          testi.webInstallIconPicker.tornaInQuestaPaginaScegli,
          testi.webInstallIconPicker.installaDiNuovoLApp,
      ]

const uriOf = (mod: any) => Asset.fromModule(mod).uri

export const WebInstallIconPicker: React.FC<{ theme?: ThemeMode }> = ({
    theme = "dark",
}) => {
    const colors = getColors(theme)
    const [selected, setSelected] = useState<string>("original")
    const [customUri, setCustomUri] = useState<string | null>(null)
    const [name, setName] = useState(testi.comuni.axiosRighi)
    const [busy, setBusy] = useState(false)
    const [applied, setApplied] = useState(WebInstallIcon.isApplied())

    if (!WebInstallIcon.isAvailable()) return null

    if (WebInstall.isStandalone()) {
        return (
            <>
                <Text style={[styles.desc, { color: colors.textPrimary }]}>
                    {testi.webInstallIconPicker.perCambiareIconaONome}
                </Text>
                {REPLACE_STEPS.map((step, i) => (
                    <Text
                        key={step}
                        style={[styles.desc, { color: colors.textSecondary }]}
                    >
                        {i + 1}. {step}
                    </Text>
                ))}
            </>
        )
    }

    // The browser's own file picker: expo-image-picker is a lazy chunk that
    // crashed in the web build ("Requiring unknown module"). The image stays
    // in memory as an object URL, nothing is saved.
    const pickImage = () => {
        const input = document.createElement("input")
        input.type = "file"
        input.accept = "image/*"
        input.style.display = "none"
        input.onchange = () => {
            const file = input.files?.[0]
            input.remove()
            if (!file) return
            if (customUri) URL.revokeObjectURL(customUri)
            setCustomUri(URL.createObjectURL(file))
            setSelected("custom")
            setApplied(false)
        }
        // iOS Safari only opens inputs that are in the page.
        document.body.appendChild(input)
        input.click()
    }

    const apply = async () => {
        const source =
            selected === "custom"
                ? customUri
                : uriOf(CHOICES.find((c) => c.key === selected)?.image)
        if (!source) return
        setBusy(true)
        try {
            await WebInstallIcon.apply(source, name)
            setApplied(true)
            toast.success(testi.webInstallIconPicker.prontaOraInstallaLApp)
        } catch (e: any) {
            toast.error(String(e?.message ?? e))
        } finally {
            setBusy(false)
        }
    }

    const tile = (key: string, image: any, label: string) => {
        const active = selected === key
        return (
            <PressableScale
                key={key}
                onPress={() => {
                    setSelected(key)
                    setApplied(false)
                }}
                accessibilityLabel={label}
                accessibilityState={{ selected: active }}
                style={[
                    styles.tile,
                    { borderColor: active ? colors.accent : colors.border },
                ]}
            >
                <Image source={image} style={styles.tileImage} />
            </PressableScale>
        )
    }

    return (
        <>
            <Text style={[styles.desc, { color: colors.textSecondary }]}>
                {testi.webInstallIconPicker.scegliIconaENomePremi}
            </Text>
            <View style={styles.grid}>
                {CHOICES.map((c) => tile(c.key, c.image, c.label))}
                {customUri
                    ? tile(
                          "custom",
                          { uri: customUri },
                          testi.webInstallIconPicker.immagineCaricata,
                      )
                    : null}
                <PressableScale
                    onPress={pickImage}
                    accessibilityLabel={testi.comuni.caricaUnImmagine}
                    style={[
                        styles.tile,
                        styles.upload,
                        { borderColor: colors.border },
                    ]}
                >
                    <AppIcon
                        name="upload"
                        size={18}
                        color={colors.textSecondary}
                    />
                </PressableScale>
            </View>
            <Text style={[styles.label, { color: colors.textSecondary }]}>
                {testi.webInstallIconPicker.nomeSullaHome}
            </Text>
            <TextInput
                value={name}
                onChangeText={(t) => {
                    setName(t)
                    setApplied(false)
                }}
                maxLength={30}
                placeholder={testi.comuni.axiosRighi}
                placeholderTextColor={colors.textSecondary}
                style={[
                    styles.input,
                    {
                        color: colors.textPrimary,
                        borderColor: colors.border,
                        backgroundColor: colors.cardAlt,
                    },
                ]}
            />
            <PressableScale
                onPress={apply}
                disabled={busy}
                accessibilityRole="button"
                style={[styles.button, { backgroundColor: colors.accent }]}
            >
                {busy ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                    <AppIcon
                        name={applied ? "check" : "download"}
                        size={14}
                        color="#FFFFFF"
                    />
                )}
                <Text style={styles.buttonText}>
                    {applied
                        ? testi.webInstallIconPicker.prontaPerLInstallazione
                        : testi.webInstallIconPicker.usaPerLInstallazione}
                </Text>
            </PressableScale>
            {applied && (
                <Text style={[styles.desc, { color: colors.textSecondary }]}>
                    {riempi(
                        testi.webInstallIconPicker.suIphonePuoiRipetereCon,
                        {
                            valore: WebInstall.isIOS()
                                ? testi.webInstallIconPicker
                                      .oraToccaCondividiAggiungiAlla
                                : WebInstall.canPrompt()
                                  ? testi.webInstallIconPicker
                                        .oraUsaIlPulsanteInstalla
                                  : testi.webInstallIconPicker.oraUsaIlMenuDel,
                        },
                    )}
                </Text>
            )}
        </>
    )
}

const styles = StyleSheet.create({
    desc: { fontSize: 12.5, lineHeight: 18, marginBottom: 10 },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 6 },
    tile: {
        width: 56,
        height: 56,
        borderRadius: 14,
        borderWidth: 2,
        overflow: "hidden",
        alignItems: "center",
        justifyContent: "center",
    },
    tileImage: { width: "100%", height: "100%" },
    upload: { borderStyle: "dashed" },
    label: {
        fontSize: 11,
        fontWeight: "700",
        letterSpacing: 0.6,
        marginTop: 10,
        marginBottom: 6,
    },
    input: {
        borderWidth: 1,
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
        fontSize: 15,
    },
    button: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        borderRadius: 12,
        paddingVertical: 12,
        marginTop: 12,
        marginBottom: 10,
    },
    buttonText: { color: "#FFFFFF", fontWeight: "700", fontSize: 14 },
})
