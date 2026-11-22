import type { MangaRegion } from '../domain/types'

export interface RegionMaskLayout {
  x: number
  y: number
  width: number
  height: number
  horizontalPadding: number
  verticalPadding: number
}

export interface MaskFitOptions {
  minimumPadding?: number
  regionPaddingX?: number
  regionPaddingY?: number
  maximumPadding?: number
  scale?: number
}

const DEFAULTS: Required<MaskFitOptions> = {
  minimumPadding: 0.011,
  regionPaddingX: 0.022,
  regionPaddingY: 0.028,
  maximumPadding: 0.02,
  scale: 1,
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value))
}

/**
 * Expands an OCR line rectangle into a safe paint mask. Padding is expressed
 * as a fraction of page width, so horizontal and vertical margins stay
 * visually equal regardless of the page aspect ratio.
 */
export function fitRegionMask(
  region: Pick<MangaRegion, 'x' | 'y' | 'width' | 'height'>,
  pageWidth: number,
  pageHeight: number,
  options: MaskFitOptions = {},
): RegionMaskLayout {
  const settings = { ...DEFAULTS, ...options }
  const safePageWidth = Math.max(1, pageWidth)
  const safePageHeight = Math.max(1, pageHeight)
  const scale = Math.max(0.5, settings.scale)
  const pageWidthPadding = clamp(
    Math.max(
      settings.minimumPadding,
      region.width * settings.regionPaddingX,
      region.height *
        settings.regionPaddingY *
        (safePageHeight / safePageWidth),
    ),
    settings.minimumPadding,
    settings.maximumPadding,
  ) * scale
  const pageHeightPadding =
    pageWidthPadding * (safePageWidth / safePageHeight)

  const left = clamp(region.x, 0, 1)
  const top = clamp(region.y, 0, 1)
  const right = clamp(region.x + region.width, left, 1)
  const bottom = clamp(region.y + region.height, top, 1)
  const expandedLeft = Math.max(0, left - pageWidthPadding)
  const expandedTop = Math.max(0, top - pageHeightPadding)
  const expandedRight = Math.min(1, right + pageWidthPadding)
  const expandedBottom = Math.min(1, bottom + pageHeightPadding)

  return {
    x: expandedLeft,
    y: expandedTop,
    width: expandedRight - expandedLeft,
    height: expandedBottom - expandedTop,
    horizontalPadding: left - expandedLeft,
    verticalPadding: top - expandedTop,
  }
}

/**
 * The translated text must use the same geometry as its background mask.
 * Otherwise the mask can be large while the text remains clipped by the
 * original, tightly cropped OCR line box.
 */
export function fitMaskedRegion(
  region: MangaRegion,
  pageWidth: number,
  pageHeight: number,
): MangaRegion {
  const mask = fitRegionMask(region, pageWidth, pageHeight)
  return {
    ...region,
    x: mask.x,
    y: mask.y,
    width: mask.width,
    height: mask.height,
  }
}
