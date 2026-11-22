import type { LocalOcrRegion } from '../domain/types'

type Orientation = 'horizontal' | 'vertical'

export interface WeightedOcrRegion extends LocalOcrRegion {
  quality?: number
}

interface GroupBox {
  x: number
  y: number
  width: number
  height: number
}

function regionOrientation(region: LocalOcrRegion): Orientation {
  return (
    region.orientation ??
    (region.height > region.width * 1.35 ? 'vertical' : 'horizontal')
  )
}

function unionBox(left: GroupBox, right: GroupBox): GroupBox {
  const x = Math.min(left.x, right.x)
  const y = Math.min(left.y, right.y)
  return {
    x,
    y,
    width: Math.max(left.x + left.width, right.x + right.width) - x,
    height: Math.max(left.y + left.height, right.y + right.height) - y,
  }
}

function overlapLength(
  firstStart: number,
  firstSize: number,
  secondStart: number,
  secondSize: number,
): number {
  return Math.max(
    0,
    Math.min(firstStart + firstSize, secondStart + secondSize) -
      Math.max(firstStart, secondStart),
  )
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

function shouldGroup(
  first: LocalOcrRegion,
  second: LocalOcrRegion,
  pageWidth: number,
  pageHeight: number,
): boolean {
  const firstOrientation = regionOrientation(first)
  const secondOrientation = regionOrientation(second)
  if (firstOrientation !== secondOrientation) return false

  const sameOcrBlock =
    Boolean(first.blockId) && first.blockId === second.blockId
  const combined = unionBox(first, second)
  const slack = sameOcrBlock ? 1.6 : 1

  if (firstOrientation === 'vertical') {
    const horizontalGap = gapBetween(
      first.x,
      first.width,
      second.x,
      second.width,
    )
    const verticalOverlap = overlapLength(
      first.y,
      first.height,
      second.y,
      second.height,
    )
    const verticalGap = gapBetween(
      first.y,
      first.height,
      second.y,
      second.height,
    )
    const maximumGap =
      Math.min(
        pageWidth * (sameOcrBlock ? 0.05 : 0.035),
        Math.max(
          pageWidth * 0.012,
          Math.min(first.width, second.width) * 1.35,
        ),
      ) * slack
    const minimumOverlap =
      Math.min(first.height, second.height) * (sameOcrBlock ? 0.2 : 0.38)
    const isStaggeredColumn =
      verticalGap <= Math.min(first.height, second.height) * 0.25
    return (
      horizontalGap <= maximumGap &&
      (verticalOverlap >= minimumOverlap || isStaggeredColumn) &&
      combined.width <= pageWidth * (sameOcrBlock ? 0.5 : 0.38)
    )
  }

  const verticalGap = gapBetween(
    first.y,
    first.height,
    second.y,
    second.height,
  )
  const horizontalOverlap = overlapLength(
    first.x,
    first.width,
    second.x,
    second.width,
  )
  const maximumGap =
    Math.min(
      pageHeight * 0.018,
      Math.max(
        pageHeight * 0.006,
        Math.min(first.height, second.height) * 0.8,
      ),
    ) * slack
  const minimumOverlap =
    Math.min(first.width, second.width) * (sameOcrBlock ? 0.2 : 0.38)
  return (
    verticalGap <= maximumGap &&
    horizontalOverlap >= minimumOverlap &&
    combined.height <= pageHeight * (sameOcrBlock ? 0.5 : 0.38)
  )
}

function mergeRegions(
  regions: LocalOcrRegion[],
  pageWidth: number,
  pageHeight: number,
): LocalOcrRegion {
  const orientation = regionOrientation(regions[0])
  const sorted = [...regions].sort((left, right) => {
    if (orientation === 'vertical') {
      return right.x - left.x || left.y - right.y
    }
    return left.y - right.y || left.x - right.x
  })
  const box = sorted.reduce<GroupBox>(
    (current, region) => unionBox(current, region),
    sorted[0],
  )
  return {
    sourceText: sorted
      .map((region) => region.sourceText.trim())
      .filter(Boolean)
      .join('\n'),
    x: box.x,
    y: box.y,
    width: Math.min(pageWidth - box.x, box.width),
    height: Math.min(pageHeight - box.y, box.height),
    orientation,
  }
}

/**
 * ML Kit often reports each vertical Japanese column as a separate line or
 * block. Merge nearby, aligned lines so one speech bubble is translated and
 * masked as a single unit.
 */
export function groupOcrRegions(
  regions: LocalOcrRegion[],
  pageWidth: number,
  pageHeight: number,
): LocalOcrRegion[] {
  const valid = regions.filter(
    (region) =>
      region.sourceText.trim() &&
      region.width > 0 &&
      region.height > 0,
  )
  if (valid.length <= 1) return valid

  const parents = valid.map((_, index) => index)
  const find = (index: number): number => {
    let current = index
    while (parents[current] !== current) {
      parents[current] = parents[parents[current]]
      current = parents[current]
    }
    return current
  }
  const join = (left: number, right: number) => {
    const leftRoot = find(left)
    const rightRoot = find(right)
    if (leftRoot !== rightRoot) parents[rightRoot] = leftRoot
  }

  for (let first = 0; first < valid.length; first += 1) {
    for (let second = first + 1; second < valid.length; second += 1) {
      if (
        shouldGroup(
          valid[first],
          valid[second],
          Math.max(1, pageWidth),
          Math.max(1, pageHeight),
        )
      ) {
        join(first, second)
      }
    }
  }

  const groups = new Map<number, LocalOcrRegion[]>()
  valid.forEach((region, index) => {
    const root = find(index)
    const group = groups.get(root) ?? []
    group.push(region)
    groups.set(root, group)
  })
  return Array.from(groups.values(), (group) =>
    group.length === 1
      ? group[0]
      : mergeRegions(group, Math.max(1, pageWidth), Math.max(1, pageHeight)),
  )
}

function normalizedOcrText(text: string): string {
  return text
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
}

function textSimilarity(left: string, right: string): number {
  if (!left || !right) return 0
  if (left === right) return 1
  if (left.includes(right) || right.includes(left)) return 0.85
  const shorter = left.length <= right.length ? left : right
  const longer = left.length > right.length ? left : right
  let matched = 0
  let offset = 0
  for (const character of shorter) {
    const found = longer.indexOf(character, offset)
    if (found >= 0) {
      matched += 1
      offset = found + 1
    }
  }
  return matched / Math.max(left.length, right.length)
}

function overlapRatio(
  first: LocalOcrRegion,
  second: LocalOcrRegion,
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

/**
 * Merge overlapping readings from the full-page pass and high-resolution
 * tiles. Duplicate boxes keep the reading with more characters; unrelated
 * neighboring columns remain separate.
 */
export function mergeOcrRegionCandidates(
  candidates: WeightedOcrRegion[],
): LocalOcrRegion[] {
  const accepted: WeightedOcrRegion[] = []
  const ordered = [...candidates].sort(
    (left, right) => (right.quality ?? 1) - (left.quality ?? 1),
  )
  for (const candidate of ordered) {
    const normalized = normalizedOcrText(candidate.sourceText)
    const duplicateIndex = accepted.findIndex((existing) => {
      if (overlapRatio(candidate, existing) < 0.55) return false
      return (
        textSimilarity(normalized, normalizedOcrText(existing.sourceText)) >=
        0.55
      )
    })
    if (duplicateIndex < 0) {
      accepted.push(candidate)
      continue
    }
    const existing = accepted[duplicateIndex]
    if (
      normalized.length > normalizedOcrText(existing.sourceText).length
    ) {
      accepted[duplicateIndex] = candidate
    }
  }
  return accepted
    .sort((left, right) => left.y - right.y || left.x - right.x)
    .map(({ quality: _quality, ...region }) => region)
}
