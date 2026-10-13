import React, { useEffect, useState } from "react"
import { View, StyleSheet, ActivityIndicator } from "react-native"
import { SvgXml } from "react-native-svg"
import QRCode from "qrcode"

interface VisualQRCodeProps {
    value: string
    size?: number
}

export const VisualQRCode: React.FC<VisualQRCodeProps> = ({
    value,
    size = 280,
}) => {
    const [svgContent, setSvgContent] = useState<string | null>(null)

    useEffect(() => {
        const generateQR = async () => {
            try {
                const textToEncode = value || "AXIOS-SECURE-STUDENT-PASS-2026"
                const svg = await QRCode.toString(textToEncode, {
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
                    const fallbackSvg = await QRCode.toString(
                        value || "AXIOS-SECURE-STUDENT-PASS-2026",
                        {
                            type: "svg",
                            errorCorrectionLevel: "L",
                            margin: 2,
                        },
                    )
                    setSvgContent(fallbackSvg)
                } catch (err) {
                    console.warn("Fallback QR error:", err)
                }
            }
        }

        generateQR()
    }, [value])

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
