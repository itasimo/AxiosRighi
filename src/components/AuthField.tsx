import { testi } from "../testi"
import React, { useState } from "react"
import {
    Pressable,
    StyleSheet,
    Text,
    TextInput,
    View,
    type TextInputProps,
} from "react-native"
import { getColors, type ThemeMode } from "../constants/colors"
import { AppIcon } from "./AppIcon"

interface AuthFieldProps extends TextInputProps {
    label: string
    theme: ThemeMode
    /** Testo nascosto, con l'occhio per mostrarlo. */
    password?: boolean
    hint?: string
}

/** Campo delle schermate di accesso e reset. */
export const AuthField: React.FC<AuthFieldProps> = ({
    label,
    theme,
    password = false,
    hint,
    ...input
}) => {
    const colors = getColors(theme)
    const [visible, setVisible] = useState(false)
    return (
        <View style={styles.group}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>
                {label}
            </Text>
            <View
                style={[
                    styles.box,
                    {
                        backgroundColor: colors.cardAlt,
                        borderColor: colors.border,
                    },
                ]}
            >
                <TextInput
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholderTextColor={colors.textSecondary}
                    accessibilityLabel={label}
                    {...input}
                    secureTextEntry={password && !visible}
                    style={[styles.input, { color: colors.textPrimary }]}
                />
                {password && (
                    <Pressable
                        onPress={() => setVisible((v) => !v)}
                        accessibilityRole="button"
                        accessibilityLabel={
                            visible
                                ? testi.authField.nascondiPassword
                                : testi.comuni.mostraPassword
                        }
                        hitSlop={6}
                        style={styles.eye}
                    >
                        <AppIcon
                            name={visible ? "eye-slash" : "eye"}
                            size={18}
                            color={colors.textSecondary}
                        />
                    </Pressable>
                )}
            </View>
            {!!hint && (
                <Text style={[styles.hint, { color: colors.textSecondary }]}>
                    {hint}
                </Text>
            )}
        </View>
    )
}

const styles = StyleSheet.create({
    group: { marginBottom: 16 },
    label: {
        fontSize: 11,
        fontWeight: "700",
        marginBottom: 6,
        letterSpacing: 0.5,
        textTransform: "uppercase",
    },
    box: {
        flexDirection: "row",
        alignItems: "center",
        borderRadius: 8,
        borderWidth: 1,
    },
    input: {
        flex: 1,
        minWidth: 0,
        paddingHorizontal: 14,
        paddingVertical: 12,
        fontSize: 15,
    },
    eye: { paddingHorizontal: 14, paddingVertical: 12 },
    hint: { fontSize: 12, lineHeight: 17, marginTop: 6 },
})
