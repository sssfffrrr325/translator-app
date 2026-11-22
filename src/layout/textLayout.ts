import type { MangaRegion } from '../domain/types'

export interface FittedText {
  fontSize: number
  lines: string[]
  fits: boolean
}

export interface RegionTextLayout extends FittedText {
  cqwFontSize: number
  textWidth: number
  textHeight: number
}

export function estimateCharacterWidth(character: string): number {
  if (/\s/.test(character)) return 0.35
  if (/[A-Za-z0-9]/.test(character)) return 0.58
  if (/[\u3000-\u9fff\uff00-\uffef]/.test(character)) return 1
  return 0.55
}

export function wrapText(
  text: string,
  width: number,
  fontSize: number,
  orientation: MangaRegion['orientation'],
  height = width,
): string[] {
  const normalized = text.trim()
  if (!normalized) return []
  if (orientation === 'vertical') {
    const available = Math.max(1, Math.floor(height / Math.max(fontSize, 1)))
    const characters = Array.from(normalized.replace(/\s+/g, ''))
    const columns: string[] = []
    for (let index = 0; index < characters.length; index += available) {
      columns.push(characters.slice(index, index + available).join(''))
    }
    return columns
  }
  // OCR and model output often preserve hard line breaks. They must be
  // reflowed into the measured lines, otherwise the browser renders extra
  // lines that fitText never counted.
  const reflowed = normalized.replace(/\s+/g, ' ')
  const tokens = reflowed.split(
    /(\s+|(?=[\u3000-\u9fff\uff00-\uffef])|(?<=[\u3000-\u9fff\uff00-\uffef]))/u,
  )
  const lines: string[] = []
  let current = ''
  const measure = (value: string) =>
    Array.from(value).reduce(
      (total, character) => total + estimateCharacterWidth(character) * fontSize,
      0,
    )
  for (const token of tokens) {
    if (!token) continue
    if (current && measure(current + token) > width) {
      lines.push(current.trim())
      current = token.trimStart()
    } else {
      current += token
    }
  }
  if (current.trim()) lines.push(current.trim())
  return lines
}

export function fitText(
  text: string,
  width: number,
  height: number,
  orientation: MangaRegion['orientation'],
  lineHeight: number,
  minimumFontSize = 7,
  maximumFontSize = 80,
): FittedText {
  let best: FittedText = {
    fontSize: minimumFontSize,
    lines: wrapText(text, width, minimumFontSize, orientation, height),
    fits: false,
  }
  let low = minimumFontSize
  let high = Math.max(minimumFontSize, maximumFontSize)
  while (low <= high) {
    const middle = Math.floor((low + high) / 2)
    const lines = wrapText(text, width, middle, orientation, height)
    const occupied = lines.length * middle * lineHeight
    const crossDimension =
      orientation === 'vertical'
        ? lines.length * middle * lineHeight
        : Math.max(
            0,
            ...lines.map((line) =>
              Array.from(line).reduce(
                (total, character) =>
                  total + estimateCharacterWidth(character) * middle,
                0,
              ),
            ),
          )
    const fits = occupied <= height && crossDimension <= width
    if (fits) {
      best = { fontSize: middle, lines, fits: true }
      low = middle + 1
    } else {
      high = middle - 1
    }
  }
  return best
}

export function fitRegionText(
  region: MangaRegion,
  text: string,
  pageWidth: number,
  pageHeight: number,
): RegionTextLayout {
  const orientation =
    region.orientation ??
    (region.height > region.width * 1.35 ? 'vertical' : 'horizontal')
  const lineHeight = region.lineHeight ?? 1.2
  const textWidth = Math.max(1, region.width * pageWidth * 0.88)
  const textHeight = Math.max(1, region.height * pageHeight * 0.88)
  const fitted = fitText(
    text,
    textWidth,
    textHeight,
    orientation,
    lineHeight,
  )
  const scaledFontSize = Math.max(
    6,
    Math.min(120, Math.round(fitted.fontSize * (region.fontScale ?? 1))),
  )
  return {
    ...fitted,
    fontSize: scaledFontSize,
    cqwFontSize: (scaledFontSize / pageWidth) * 100,
    textWidth,
    textHeight,
  }
}
