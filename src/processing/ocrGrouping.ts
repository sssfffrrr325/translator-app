import type { DetectedBubble, LocalOcrRegion } from '../domain/types'
import {
  japanesePlausibilityScore,
  type TextLanguage,
} from './languageContext'
import { normalizeOcrBubbleText } from './textNormalization'

type Orientation = 'horizontal' | 'vertical'

export interface WeightedOcrRegion extends LocalOcrRegion {
  quality?: number
  priority?: number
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
  if (first.needsReview || second.needsReview) return false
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
  const verticalCount = regions.filter(
    (region) => regionOrientation(region) === 'vertical',
  ).length
  const orientation: Orientation =
    verticalCount >= regions.length - verticalCount
      ? 'vertical'
      : 'horizontal'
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
    sourceText: normalizeOcrBubbleText(
      sorted
        .map((region) => region.sourceText.trim())
        .filter(Boolean)
        .join('\n'),
    ),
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
      (region.sourceText.trim() || region.needsReview) &&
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
  const merged = Array.from(groups.values(), (group) =>
    group.length === 1
      ? group[0]
      : mergeRegions(group, Math.max(1, pageWidth), Math.max(1, pageHeight)),
  )
  return mergeTinyFragments(merged, pageWidth, pageHeight)
}

/**
 * Assign OCR readings to detected bubble instances before translation. A
 * speech bubble is the semantic translation unit, so all readings whose
 * centers fall inside the same bubble are merged even when their line boxes
 * are separated.
 */
export function mergeOcrRegionsWithinBubbles(
  regions: LocalOcrRegion[],
  bubbles: DetectedBubble[],
  pageWidth: number,
  pageHeight: number,
): LocalOcrRegion[] {
  if (bubbles.length === 0) return regions
  const assigned = new Set<number>()
  const merged: LocalOcrRegion[] = []

  for (const bubble of bubbles) {
    const left = bubble.x * pageWidth
    const top = bubble.y * pageHeight
    const right = (bubble.x + bubble.width) * pageWidth
    const bottom = (bubble.y + bubble.height) * pageHeight
    const indices: number[] = []
    regions.forEach((region, index) => {
      if (assigned.has(index)) return
      const centerX = region.x + region.width / 2
      const centerY = region.y + region.height / 2
      if (
        centerX >= left &&
        centerX <= right &&
        centerY >= top &&
        centerY <= bottom
      ) {
        indices.push(index)
      }
    })
    if (indices.length === 0) continue
    const group = indices.map((index) => regions[index])
    indices.forEach((index) => assigned.add(index))
    merged.push(
      group.length === 1
        ? group[0]
        : mergeRegions(group, pageWidth, pageHeight),
    )
  }

  regions.forEach((region, index) => {
    if (!assigned.has(index)) merged.push(region)
  })
  return merged.sort((left, right) => left.y - right.y || right.x - left.x)
}

function mergeTinyFragments(
  regions: LocalOcrRegion[],
  pageWidth: number,
  pageHeight: number,
): LocalOcrRegion[] {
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
        if (
          !shouldMergeTinyFragments(
            merged[firstIndex],
            merged[secondIndex],
            Math.max(1, pageWidth),
            Math.max(1, pageHeight),
          )
        ) {
          continue
        }
        const combined = mergeRegions(
          [merged[firstIndex], merged[secondIndex]],
          Math.max(1, pageWidth),
          Math.max(1, pageHeight),
        )
        combined.orientation =
          combined.height > combined.width * 1.35
            ? 'vertical'
            : combined.orientation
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

function shouldMergeTinyFragments(
  first: LocalOcrRegion,
  second: LocalOcrRegion,
  pageWidth: number,
  pageHeight: number,
): boolean {
  if (first.needsReview || second.needsReview) return false
  const firstLength = normalizedOcrText(first.sourceText).length
  const secondLength = normalizedOcrText(second.sourceText).length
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
    horizontalCenterGap <= pageWidth * 0.045 &&
    verticalGap <= pageHeight * 0.035
  const adjacent =
    verticalCenterGap <= pageHeight * 0.045 &&
    horizontalGap <= pageWidth * 0.035
  if (!stacked && !adjacent) return false
  const combined = unionBox(first, second)
  return (
    combined.width <= pageWidth * 0.16 &&
    combined.height <= pageHeight * 0.12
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

function centerDistance(
  first: LocalOcrRegion,
  second: LocalOcrRegion,
): number {
  return Math.hypot(
    first.x + first.width / 2 - (second.x + second.width / 2),
    first.y + first.height / 2 - (second.y + second.height / 2),
  )
}

/**
 * Merge overlapping readings from the full-page pass and high-resolution
 * tiles. Duplicate boxes keep the reading with more characters; unrelated
 * neighboring columns remain separate.
 */
export function mergeOcrRegionCandidates(
  candidates: WeightedOcrRegion[],
  options: { sourceLanguage?: TextLanguage } = {},
): LocalOcrRegion[] {
  const clusters: WeightedOcrRegion[][] = []
  const ordered = [...candidates].sort(
    (left, right) => (right.quality ?? 1) - (left.quality ?? 1),
  )
  for (const candidate of ordered) {
    const clusterIndex = clusters.findIndex((cluster) =>
      cluster.some((existing) => sameOcrCluster(candidate, existing)),
    )
    if (clusterIndex < 0) clusters.push([candidate])
    else clusters[clusterIndex].push(candidate)
  }
  return clusters
    .map((cluster) =>
      selectClusterReading(cluster, options.sourceLanguage ?? 'unknown'),
    )
    .sort((left, right) => left.y - right.y || left.x - right.x)
    .map(({ quality: _quality, priority: _priority, ...region }) => region)
}

function sameOcrCluster(
  candidate: WeightedOcrRegion,
  existing: WeightedOcrRegion,
): boolean {
  const overlap = overlapRatio(candidate, existing)
  if (overlap < 0.55) return false
  const centerTolerance =
    Math.max(
      Math.min(candidate.width, existing.width),
      Math.min(candidate.height, existing.height),
    ) * 0.4
  const sameVisualArea =
    overlap >= 0.82 &&
    centerDistance(candidate, existing) <= centerTolerance
  if (sameVisualArea) return true
  const areaRatio =
    Math.max(
      candidate.width * candidate.height,
      existing.width * existing.height,
    ) /
    Math.max(
      1,
      Math.min(
        candidate.width * candidate.height,
        existing.width * existing.height,
      ),
    )
  if (overlap >= 0.9 && areaRatio >= 1.35) return true
  return (
    textSimilarity(
      normalizedOcrText(candidate.sourceText),
      normalizedOcrText(existing.sourceText),
    ) >= 0.55
  )
}

function selectClusterReading(
  cluster: WeightedOcrRegion[],
  sourceLanguage: TextLanguage,
): WeightedOcrRegion {
  const readings = new Map<
    string,
    {
      text: string
      count: number
      quality: number
      priority: number
      plausibility: number
      length: number
      area: number
    }
  >()
  for (const candidate of cluster) {
    const key = normalizedOcrText(candidate.sourceText)
    const existing = readings.get(key)
    const length = key.length
    const area = candidate.width * candidate.height
    if (!existing) {
      readings.set(key, {
        text: candidate.sourceText,
        count: 1,
        quality: candidate.quality ?? 1,
        priority: candidate.priority ?? 1,
        plausibility:
          sourceLanguage === 'japanese'
            ? japanesePlausibilityScore(candidate.sourceText)
            : 0,
        length,
        area,
      })
      continue
    }
    existing.count += 1
    existing.quality = Math.max(
      existing.quality,
      candidate.quality ?? 1,
    )
    existing.priority = Math.max(
      existing.priority,
      candidate.priority ?? 1,
    )
    existing.plausibility = Math.max(
      existing.plausibility,
      sourceLanguage === 'japanese'
        ? japanesePlausibilityScore(candidate.sourceText)
        : 0,
    )
    if (length >= existing.length) {
      existing.text = candidate.sourceText
      existing.length = length
    }
    existing.area = Math.max(existing.area, area)
  }
  const bestReading = Array.from(readings.values()).sort((left, right) => {
    if (left.length !== right.length) return right.length - left.length
    if (left.plausibility !== right.plausibility) {
      return right.plausibility - left.plausibility
    }
    if (left.priority !== right.priority) {
      return right.priority - left.priority
    }
    if (left.count !== right.count) return right.count - left.count
    if (left.area !== right.area) return right.area - left.area
    return right.quality - left.quality
  })[0]
  const bestKey = normalizedOcrText(bestReading.text)
  const bestCandidate = [...cluster].sort((left, right) => {
    const leftMatches = normalizedOcrText(left.sourceText) === bestKey
    const rightMatches = normalizedOcrText(right.sourceText) === bestKey
    if (leftMatches !== rightMatches) return leftMatches ? -1 : 1
    return (
      (right.quality ?? 1) - (left.quality ?? 1) ||
      right.width * right.height - left.width * left.height
    )
  })[0]
  return { ...bestCandidate, sourceText: bestReading.text }
}
