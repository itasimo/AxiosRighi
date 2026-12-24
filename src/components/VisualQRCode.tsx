import React, { useEffect, useState } from "react"
import { ActivityIndicator, StyleSheet, Text, View } from "react-native"
import { SvgXml } from "react-native-svg"
import QRCode from "qrcode"

interface VisualQRCodeProps {
    /** null: codice non disponibile. */
    value: string | null
    size?: number
}

export const VisualQRCode: React.FC<VisualQRCodeProps> = ({
    value,
    size = 280,
}) => {
    const [svgContent, setSvgContent] = useState<string | null>(null)

    useEffect(() => {
        setSvgContent(null)
        if (!value) return
        const generateQR = async () => {
            try {
                const svg = await QRCode.toString(value, {
                    type: "svg",
                    version: 11,
                    errorCorrectionLevel: "L",
                    maskPattern: 7,
                    margin: 2,
                })
                setSvgContent(svg)
            } catch (e) {
                console.warn("QR generation error:", e)
                // Fallback to basic generation if version 11 throws range error due to string length
                try {
                    const fallbackSvg = await QRCode.toString(value, {
                        type: "svg",
                        errorCorrectionLevel: "L",
                        margin: 2,
                    })
                    setSvgContent(fallbackSvg)
                } catch (err) {
                    console.warn("Fallback QR error:", err)
                }
            }
        }

        generateQR()
    }, [value])

    if (!value) {
        return (
            <View style={[styles.container, { width: size }]}>
                <Text style={styles.missing}>
                    Codice non disponibile. Controlla internet, chiudi e riapri
                    questa finestra.
                </Text>
            </View>
        )
    }

    if (!svgContent) {
        return (
            <View style={[styles.container, { width: size, height: size }]}>
                <ActivityIndicator color="#0284C7" />
            </View>
        )
    }

    return (
        <View style={styles.container}>
            <SvgXml xml={svgContent} width={size} height={size} />
        </View>
    )
}

const styles = StyleSheet.create({
    missing: {
        color: "#111827",
        fontSize: 15,
        lineHeight: 21,
        textAlign: "center",
        paddingVertical: 24,
    },
    container: {
        padding: 16,
        backgroundColor: "#FFFFFF",
        borderRadius: 16,
        alignItems: "center",
        justifyContent: "center",
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 6,
        elevation: 6,
    },
})
