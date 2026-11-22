import {
  normalizeOcrTextForLanguage,
  type TextLanguage,
} from './languageContext'

function normalizedLine(value: string): string {
  return value
    .normalize('NFC')
    .replace(/^[\s:;|｜]+/, '')
    .replace(/[\s:;|｜]+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function textKey(value: string): string {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
}

function commonPrefixLength(left: string, right: string): number {
  const maximum = Math.min(left.length, right.length)
  let length = 0
  while (length < maximum && left[length] === right[length]) {
    length += 1
  }
  return length
}

function isRelatedFragment(first: string, second: string): boolean {
  const firstKey = textKey(first)
  const secondKey = textKey(second)
  if (!firstKey || !secondKey) return false
  if (firstKey === secondKey) return true
  const shorter =
    firstKey.length <= secondKey.length ? firstKey : secondKey
  const longer =
    firstKey.length > secondKey.length ? firstKey : secondKey
  if (shorter.length < 3) return false
  if (longer.includes(shorter)) return true
  return commonPrefixLength(shorter, longer) / shorter.length >= 0.68
}

function dedupeRelatedFragments(lines: string[]): string[] {
  const result: string[] = []
  for (const line of lines) {
    const clean = normalizedLine(line)
    if (!clean) continue
    const previousIndex = result.length - 1
    if (previousIndex >= 0 && isRelatedFragment(result[previousIndex], clean)) {
      if (clean.length > result[previousIndex].length) {
        result[previousIndex] = clean
      }
      continue
    }
    result.push(clean)
  }
  return result
}

function isCjkBoundary(character: string): boolean {
  return /[\u3000-\u9fff\uff00-\uffef]/u.test(character)
}

function shouldKeepBoundarySpace(left: string, right: string): boolean {
  if (!left || !right) return false
  if (isCjkBoundary(left) || isCjkBoundary(right)) return false
  if (/[\s，。！？、；：,.!?;:“”‘’「」『』（）()]/u.test(left)) {
    return false
  }
  if (/[\s，。！？、；：,.!?;:“”‘’「」『』（）()]/u.test(right)) {
    return false
  }
  return /[A-Za-z0-9]/u.test(left) && /[A-Za-z0-9]/u.test(right)
}

function joinReflowedLines(lines: string[]): string {
  let result = ''
  for (const line of lines) {
    if (!result) {
      result = line
      continue
    }
    const left = result.at(-1) ?? ''
    const right = line[0] ?? ''
    if (shouldKeepBoundarySpace(left, right)) result += ' '
    result += line
  }
  return result
}

/**
 * OCR often returns repeated high-resolution readings and prefixed scan
 * markers. Preserve semantic lines while removing adjacent near-duplicates.
 */
export function normalizeOcrBubbleText(
  text: string,
  language: TextLanguage = 'unknown',
): string {
  const lines = dedupeRelatedFragments(
    text.replace(/\r\n?/g, '\n').split('\n'),
  )
  return normalizeOcrTextForLanguage(lines.join('\n'), language).trim()
}

/**
 * Translation output should be reflowed by the renderer, not by OCR line
 * breaks. Chinese fragments join without spaces; Latin word boundaries keep
 * one space.
 */
export function normalizeTranslatedBubbleText(text: string): string {
  const lines = dedupeRelatedFragments(
    text.replace(/\r\n?/g, '\n').split('\n'),
  )
  return joinReflowedLines(lines)
    .replace(/…{3,}/g, '……')
    .replace(/([，。！？!?])\1+/g, '$1')
}
