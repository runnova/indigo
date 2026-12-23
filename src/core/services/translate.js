export const TRANSLATE_LANGUAGES = [
    { code: "en", name: "english" },
    { code: "ar", name: "arabic" },
    { code: "bg", name: "bulgarian" },
    { code: "bn", name: "bengali" },
    { code: "ca", name: "catalan" },
    { code: "cs", name: "czech" },
    { code: "da", name: "danish" },
    { code: "de", name: "german" },
    { code: "el", name: "greek" },
    { code: "es", name: "spanish" },
    { code: "et", name: "estonian" },
    { code: "fa", name: "persian" },
    { code: "fi", name: "finnish" },
    { code: "fr", name: "french" },
    { code: "he", name: "hebrew" },
    { code: "hi", name: "hindi" },
    { code: "hr", name: "croatian" },
    { code: "hu", name: "hungarian" },
    { code: "id", name: "indonesian" },
    { code: "is", name: "icelandic" },
    { code: "it", name: "italian" },
    { code: "ja", name: "japanese" },
    { code: "ko", name: "korean" },
    { code: "lt", name: "lithuanian" },
    { code: "lv", name: "latvian" },
    { code: "ms", name: "malay" },
    { code: "ml", name: "malayalam" },
    { code: "nl", name: "dutch" },
    { code: "no", name: "norwegian" },
    { code: "pl", name: "polish" },
    { code: "pt", name: "portuguese" },
    { code: "ro", name: "romanian" },
    { code: "ru", name: "russian" },
    { code: "sk", name: "slovak" },
    { code: "sl", name: "slovenian" },
    { code: "sr", name: "serbian" },
    { code: "sv", name: "swedish" },
    { code: "sw", name: "swahili" },
    { code: "ta", name: "tamil" },
    { code: "te", name: "telugu" },
    { code: "th", name: "thai" },
    { code: "tr", name: "turkish" },
    { code: "uk", name: "ukrainian" },
    { code: "ur", name: "urdu" },
    { code: "vi", name: "vietnamese" },
    { code: "zh-CN", name: "chinese (simplified)" },
    { code: "zh-TW", name: "chinese (traditional)" },
];

export function translateLanguageName(code) {
    return TRANSLATE_LANGUAGES.find((lang) => lang.code === code)?.name ?? code;
}

export async function translateText(text, target = "en") {
    const params = new URLSearchParams({
        client: "gtx",
        sl: "auto",
        tl: target,
        dt: "t",
        q: text
    })

    const response = await fetch(
        `https://translate.googleapis.com/translate_a/single?${params}`
    )

    if (!response.ok) {
        throw new Error(`Google Translate ${response.status}`)
    }

    const data = await response.json()

    return data[0]
        .map(item => item[0])
        .filter(Boolean)
        .join("")
}
