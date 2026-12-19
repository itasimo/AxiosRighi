// Crittografia/encoding delle richieste Axios (ExecuteCommand).
//
// L'APK ufficiale cifra il payload con RC4 e lo codifica in base64 +
// encodeURIComponent prima di inviarlo come { JsonRequest: <base64> }.
// Chiave e algoritmo sono quelli del bundle api/index.js (rc4key.new).
const RC4_KEY = "Cf4G8nepTqwyp2Y4suvQMdQJ"
/** RC4 (algoritmo identico a rc4() in api/index.js). */
export function rc4(key: string, str: string): string {
    const s: number[] = []
    let j = 0
    for (let i = 0; i < 256; i++) s[i] = i
    for (let i = 0; i < 256; i++) {
        j = (j + s[i] + key.charCodeAt(i % key.length)) % 256
        const x = s[i]
        s[i] = s[j]
        s[j] = x
    }
    let i = 0
    j = 0
    let res = ""
    for (let y = 0; y < str.length; y++) {
        i = (i + 1) % 256
        j = (j + s[i]) % 256
        const x = s[i]
        s[i] = s[j]
        s[j] = x
        res += String.fromCharCode(str.charCodeAt(y) ^ s[(s[i] + s[j]) % 256])
    }
    return res
}
const B64_ALPHABET =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
/** base64 di una stringa latin1 (0-255), senza dipendere da btoa. */
export function base64EncodeLatin1(str: string): string {
    let out = ""
    for (let i = 0; i < str.length; i += 3) {
        const a = str.charCodeAt(i) & 0xff
        const b = i + 1 < str.length ? str.charCodeAt(i + 1) & 0xff : 0
        const c = i + 2 < str.length ? str.charCodeAt(i + 2) & 0xff : 0
        const triple = (a << 16) | (b << 8) | c
        out += B64_ALPHABET[(triple >> 18) & 63]
        out += B64_ALPHABET[(triple >> 12) & 63]
        out += i + 1 < str.length ? B64_ALPHABET[(triple >> 6) & 63] : "="
        out += i + 2 < str.length ? B64_ALPHABET[triple & 63] : "="
    }
    return out
}
/**
JSON -> RC4 -> base64 -> encodeURIComponent (num volte).

num = 0 per il body POST (JsonRequest), num = 1/2 per le GET.
*/
export function axiosEncode(json: unknown, num: number = 1): string {
    let encoded = base64EncodeLatin1(rc4(RC4_KEY, JSON.stringify(json)))
    for (let i = 0; i < num; i++) {
        encoded = encodeURIComponent(encoded)
    }
    return encoded
}
