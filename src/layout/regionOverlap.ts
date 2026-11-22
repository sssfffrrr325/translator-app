import type { MangaRegion } from '../domain/types'
import { normalizeOcrBubbleText } from '../processing/textNormalization'

interface PositionedRegion {
  x: number
  y: number
  width: number
  height: number
  sourceText?: string
  translatedText?: string
  isLocked?: boolean
}

function normalizedTextLength(value = ''): number {
  return Array.from(value.normalize('NFKC')).filter((character) =>
    /[\p{L}\p{N}]/u.test(character),
  ).length
}

function gapBetween(
  firstStart: number,
  firstSize: number,
  secondStart: number,
  secondSize: number,
): number {
  return Math.max(
    0,
    firstStart - (secondStart + secondSize),
    secondStart - (firstStart + firstSize),
  )
}

interface RegionCenter {
  x: number
  y: number
}

function center(region: PositionedRegion): RegionCenter {
  return {
    x: region.x + region.width / 2,
    y: region.y + region.height / 2,
  }
}

function overlapCoverage(
  first: PositionedRegion,
  second: PositionedRegion,
): number {
  const width = Math.max(
    0,
    Math.min(first.x + first.width, second.x + second.width) -
      Math.max(first.x, second.x),
  )
  const height = Math.max(
    0,
    Math.min(first.y + first.height, second.y + second.height) -
      Math.max(first.y, second.y),
  )
  const intersection = width * height
  const minimumArea = Math.min(
    first.width * first.height,
    second.width * second.height,
  )
  return minimumArea > 0 ? intersection / minimumArea : 0
}

function nearlySameRegion(
  first: PositionedRegion,
  second: PositionedRegion,
): boolean {
  const coverage = overlapCoverage(first, second)
  if (coverage < 0.82) return false
  const firstCenter = center(first)
  const secondCenter = center(second)
  const centerTolerance =
    Math.max(
      Math.min(first.width, second.width),
      Math.min(first.height, second.height),
    ) * 0.4
  return (
    Math.hypot(
      firstCenter.x - secondCenter.x,
      firstCenter.y - secondCenter.y,
    ) <= centerTolerance
  )
}

function preference(
  region: PositionedRegion,
  priorityIds: Set<string>,
): number[] {
  const id = (region as { id?: string }).id
  return [
    id && priorityIds.has(id) ? 1 : 0,
    region.isLocked ? 1 : 0,
    region.width * region.height,
    region.translatedText?.trim().length ?? 0,
    region.sourceText?.trim().length ?? 0,
  ]
}

function isPreferred(
  candidate: PositionedRegion,
  current: PositionedRegion,
  priorityIds: Set<string>,
): boolean {
  const candidateScore = preference(candidate, priorityIds)
  const currentScore = preference(current, priorityIds)
  for (let index = 0; index < candidateScore.length; index += 1) {
    if (candidateScore[index] !== currentScore[index]) {
      return candidateScore[index] > currentScore[index]
    }
  }
  return false
}

/**
 * Old pages and multi-scale OCR can contain two near-identical boxes for the
 * same speech bubble. Rendering both produces overlapping translations. Keep
 * the larger/locked/selected region while preserving genuinely separate
 * bubbles and manually locked overlapping boxes.
 */
export function collapseDuplicateRegions<T extends PositionedRegion>(
  regions: T[],
  priorityIds: Iterable<string> = [],
): T[] {
  const priorities = new Set(priorityIds)
  const selected: Array<{ region: T; order: number }> = []

  regions.forEach((region, order) => {
    const duplicateIndex = selected.findIndex((item) =>
      nearlySameRegion(item.region, region),
    )
    if (duplicateIndex < 0) {
      selected.push({ region, order })
      return
    }
    const current = selected[duplicateIndex]
    if (current.region.isLocked && region.isLocked) return
    if (isPreferred(region, current.region, priorities)) {
      selected[duplicateIndex] = { region, order: current.order }
    }
  })

  return selected
    .sort((left, right) => left.order - right.order)
    .map((item) => item.region)
}

function shouldMergeTinyRegions(
  first: MangaRegion,
  second: MangaRegion,
): boolean {
  const firstLength = normalizedTextLength(first.sourceText)
  const secondLength = normalizedTextLength(second.sourceText)
  if (
    Math.max(firstLength, secondLength) > 4 ||
    Math.min(firstLength, secondLength) > 2
  ) {
    return false
  }
  const horizontalGap = gapBetween(
    first.x,
    first.width,
    second.x,
    second.width,
  )
  const verticalGap = gapBetween(
    first.y,
    first.height,
    second.y,
    second.height,
  )
  const horizontalCenterGap = Math.abs(
    first.x + first.width / 2 - (second.x + second.width / 2),
  )
  const verticalCenterGap = Math.abs(
    first.y + first.height / 2 - (second.y + second.height / 2),
  )
  const stacked =
    horizontalCenterGap <= 0.045 && verticalGap <= 0.035
  const adjacent =
    verticalCenterGap <= 0.045 && horizontalGap <= 0.035
  if (!stacked && !adjacent) return false
  const x = Math.min(first.x, second.x)
  const y = Math.min(first.y, second.y)
  const width =
    Math.max(first.x + first.width, second.x + second.width) - x
  const height =
    Math.max(first.y + first.height, second.y + second.height) - y
  return width <= 0.16 && height <= 0.12
}

/**
 * Reader fallback for older pages where one-character OCR boxes were already
 * stored separately. The editor keeps original boxes so both can still be
 * selected and corrected individually.
 */
export function mergeTinyMangaRegions(regions: MangaRegion[]): MangaRegion[] {
  const merged = [...regions]
  let changed = true
  while (changed) {
    changed = false
    for (let firstIndex = 0; firstIndex < merged.length; firstIndex += 1) {
      for (
        let secondIndex = firstIndex + 1;
        secondIndex < merged.length;
        secondIndex += 1
      ) {
        const first = merged[firstIndex]
        const second = merged[secondIndex]
        if (!shouldMergeTinyRegions(first, second)) continue
        const preferred =
          first.width * first.height >= second.width * second.height
            ? first
            : second
        const x = Math.min(first.x, second.x)
        const y = Math.min(first.y, second.y)
        const width =
          Math.max(first.x + first.width, second.x + second.width) - x
        const height =
          Math.max(first.y + first.height, second.y + second.height) - y
        const combined: MangaRegion = {
          ...preferred,
          x,
          y,
          width,
          height,
          sourceText: normalizeOcrBubbleText(
            [first.sourceText, second.sourceText].join('\n'),
          ),
          translatedText: [
            first.translatedText,
            second.translatedText,
          ]
            .filter((text) => text.trim())
            .join('\n'),
          orientation:
            height > width * 1.35 ? 'vertical' : preferred.orientation,
          isLocked: first.isLocked || second.isLocked,
        }
        merged.splice(secondIndex, 1)
        merged.splice(firstIndex, 1, combined)
        changed = true
        break
      }
      if (changed) break
    }
  }
  return merged
}
