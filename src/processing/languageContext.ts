import type { TextLanguage } from '../domain/types'

export type { TextLanguage } from '../domain/types'

const KANA_PATTERN = /[\u3040-\u30ff\u31f0-\u31ff]/u
const HAN_PATTERN = /[\u3400-\u9fff]/u
const LATIN_PATTERN = /[A-Za-z]/u

export function detectTextLanguage(texts: string[]): TextLanguage {
  const text = texts.join('\n')
  const kana = Array.from(text).filter((character) =>
    KANA_PATTERN.test(character),
  ).length
  const han = Array.from(text).filter((character) =>
    HAN_PATTERN.test(character),
  ).length
  const latin = Array.from(text).filter((character) =>
    LATIN_PATTERN.test(character),
  ).length
  const total = kana + han + latin
  if (total === 0) return 'unknown'
  const kanaRatio = kana / total
  if (kana >= 2 || (kana > 0 && kanaRatio >= 0.12)) return 'japanese'
  if (han >= 2 && latin / Math.max(1, han + latin) < 0.2) {
    return 'chinese'
  }
  if (latin >= 3 && latin / total >= 0.6) return 'latin'
  return 'mixed'
}

export function normalizeOcrTextForLanguage(
  text: string,
  language: TextLanguage,
): string {
  if (language !== 'japanese') return text
  return text
    .split('\n')
    .map((line) => {
      if (!KANA_PATTERN.test(line) || /\d/u.test(line)) return line
      return line
        .replace(
          /(^|[\s…「『（(【[])[A-Za-z](?=[\u3040-\u30ff])/gu,
          '$1',
        )
        .replace(
          /(?<=[\u3040-\u30ff])[A-Za-z](?=$|[\s。、！？!?」』）)】\]])/gu,
          '',
        )
        .replace(/^の番り(?=$|[。、！？!?…])/u, 'その香り')
        .replace(/女き(?=だ|で|な|に|が|は|を)/gu, '好き')
    })
    .join('\n')
}

export function japanesePlausibilityScore(text: string): number {
  const characters = Array.from(text)
  if (characters.length === 0) return 0
  let score = 0
  for (const character of characters) {
    if (KANA_PATTERN.test(character)) score += 3
    else if (HAN_PATTERN.test(character)) score += 1
    else if (/[\s。、！？!?…「」『』（）()]/u.test(character)) score += 0.2
  }
  const latinTokens = text.match(/[A-Za-z]+/g) ?? []
  for (const token of latinTokens) {
    if (token.length === 1) score -= 8
    else if (token.length <= 2 && !/\d/u.test(text)) score -= 3
    else score += 0.5
  }
  return score / characters.length
}

export function sourceLanguageName(language: TextLanguage): string {
  switch (language) {
    case 'japanese':
      return '日语'
    case 'chinese':
      return '中文'
    case 'latin':
      return '拉丁文字语言'
    case 'mixed':
      return '多语言混合文本'
    default:
      return '未知语言'
  }
}
