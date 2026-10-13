/**
 * Deterministic Anti-Collision Subject Color Generator
 * Uses FNV-1a 32-bit hash + Golden Ratio Hue distribution.
 * Saturation locked to 80%, Lightness locked to 52% for optimal contrast against dark backgrounds (#1E293B).
 */

export function fnv1a32(str: string): number {
    let hash = 2166136261
    for (let i = 0; i < str.length; i++) {
        hash ^= str.charCodeAt(i)
        hash = Math.imul(hash, 16777619)
    }
    return hash >>> 0
}

export function getSubjectColor(subjectName: string): string {
    if (!subjectName) return "hsl(210, 80%, 52%)" // Default fallback blue

    const normalized = subjectName.trim().toUpperCase()
    const hash = fnv1a32(normalized)

    // Golden ratio conjugate = 0.618033988749895
    const hue = ((hash * 0.618033988749895) % 1) * 360
    const saturation = 80
    const lightness = 52

    return `hsl(${hue.toFixed(1)}, ${saturation}%, ${lightness}%)`
}
