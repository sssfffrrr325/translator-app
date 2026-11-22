import type { MangaRegion } from '../domain/types'

export type TextWidthMeasurer = (text: string, fontSize: number) => number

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

export const LAYOUT_FONT_FAMILY =
  '"Noto Sans CJK SC", "PingFang SC", "Microsoft YaHei", sans-serif'

export function estimateLineWidth(text: string, fontSize: number): number {
  return Array.from(text).reduce(
    (total, character) =>
      total + estimateCharacterWidth(character) * fontSize,
    0,
  )
}

let measurementElement: HTMLSpanElement | null | undefined
const measurementCache = new Map<number, Map<string, number>>()

export function measureTextWidth(
  text: string,
  fontSize: number,
): number {
  if (typeof document === 'undefined' || !document.body) {
    return estimateLineWidth(text, fontSize)
  }
  if (measurementElement === undefined) {
    measurementElement = document.createElement('span')
    measurementElement.setAttribute('aria-hidden', 'true')
    Object.assign(measurementElement.style, {
      position: 'absolute',
      visibility: 'hidden',
      pointerEvents: 'none',
      display: 'inline-block',
      width: 'max-content',
      height: 'auto',
      margin: '0',
      padding: '0',
      border: '0',
      fontFamily: LAYOUT_FONT_FAMILY,
      whiteSpace: 'pre',
      left: '-10000px',
      top: '0',
    })
    measurementElement.style.setProperty('-webkit-text-size-adjust', '100%')
    measurementElement.style.setProperty('text-size-adjust', '100%')
    document.body.appendChild(measurementElement)
  }
  const element = measurementElement
  if (!element) return estimateLineWidth(text, fontSize)
  const size = Math.max(1, Math.round(fontSize * 100) / 100)
  let sizeCache = measurementCache.get(size)
  if (!sizeCache) {
    sizeCache = new Map()
    measurementCache.set(size, sizeCache)
  }
  const cached = sizeCache.get(text)
  if (cached !== undefined) return cached
  element.style.fontSize = `${size}px`
  element.textContent = text
  const width = element.getBoundingClientRect().width
  element.textContent = ''
  if (!(width > 0)) return estimateLineWidth(text, fontSize)
  sizeCache.set(text, width)
  return width
}

export function wrapText(
  text: string,
  width: number,
  fontSize: number,
  orientation: MangaRegion['orientation'],
  height = width,
  measureText: TextWidthMeasurer = estimateLineWidth,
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
  const startsWithClosingPunctuation =
    /^[，。！？、；：,.!?;:”’」』）】》]/u
  const endsWithOpeningPunctuation = /[“‘「『（【《]$/u
  for (const token of tokens) {
    if (!token) continue
    if (current && measureText(current + token, fontSize) > width) {
      if (startsWithClosingPunctuation.test(token)) {
        const characters = Array.from(current)
        const carried = characters.pop() ?? ''
        const line = characters.join('').trimEnd()
        if (line) lines.push(line)
        current = carried + token.trimStart()
        continue
      }
      if (endsWithOpeningPunctuation.test(current)) {
        const characters = Array.from(current)
        let opening = ''
        while (
          characters.length > 0 &&
          endsWithOpeningPunctuation.test(characters.at(-1) ?? '')
        ) {
          opening = `${characters.pop()}${opening}`
        }
        const line = characters.join('').trimEnd()
        if (line) lines.push(line)
        current = opening + token.trimStart()
        continue
      }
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
  measureText: TextWidthMeasurer = estimateLineWidth,
): FittedText {
  let best: FittedText = {
    fontSize: minimumFontSize,
    lines: wrapText(
      text,
      width,
      minimumFontSize,
      orientation,
      height,
      measureText,
    ),
    fits: false,
  }
  let low = minimumFontSize
  let high = Math.max(minimumFontSize, maximumFontSize)
  while (low <= high) {
    const middle = Math.floor((low + high) / 2)
    const lines = wrapText(
      text,
      width,
      middle,
      orientation,
      height,
      measureText,
    )
    const occupied = lines.length * middle * lineHeight
    const crossDimension =
      orientation === 'vertical'
        ? lines.length * middle * lineHeight
        : Math.max(0, ...lines.map((line) => measureText(line, middle)))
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
  measureText: TextWidthMeasurer = estimateLineWidth,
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
    7,
    80,
    measureText,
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
