import { Capacitor, registerPlugin } from '@capacitor/core'
import type {
  DetectedBubble,
  LocalOcrRegion,
  PageVisualContext,
} from '../domain/types'
import {
  buildVisualContext,
  type RawVisualContext,
} from './visualContext'
import {
  mergeOcrRegionCandidates,
  mergeOcrRegionsWithinBubbles,
} from '../processing/ocrGrouping'
import { detectTextLanguage } from '../processing/languageContext'

interface NativeOcrResult {
  engine: string
  regions: LocalOcrRegion[]
  bubbles?: DetectedBubble[]
  bubbleError?: string
  visualContext?: RawVisualContext
}

interface NativeVisualResult {
  engine: string
  visualContext?: RawVisualContext
}

interface PreparedOcrTile {
  blob: Blob
  width: number
  height: number
  scale: number
  sourceX: number
  sourceY: number
}

interface PreparedOcrInputs {
  full: PreparedOcrTile
  tiles: PreparedOcrTile[]
}

interface LocalOcrPlugin {
  availability(): Promise<{ available: boolean; message: string }>
  analyze(options: {
    base64: string
    width: number
    height: number
    preprocessingApplied?: boolean
  }): Promise<NativeOcrResult>
  analyzeVisual(options: {
    base64: string
    width: number
    height: number
  }): Promise<NativeVisualResult>
  analyzeText(options: {
    base64: string
    width: number
    height: number
    preprocessingApplied?: boolean
    enhanceBubble?: boolean
  }): Promise<NativeOcrResult>
}

export const LocalOcr = registerPlugin<LocalOcrPlugin>('LocalOcr')

export async function checkLocalOcr(): Promise<{
  available: boolean
  message: string
}> {
  if (!Capacitor.isNativePlatform()) {
    return {
      available: false,
      message: '本地 OCR 仅在 Android 应用中运行',
    }
  }
  return LocalOcr.availability()
}

export async function analyzeImage(
  image: Blob,
  width: number,
  height: number,
) {
  const prepared = await prepareOcrInputs(image, width, height)
  const fullBase64 = await blobToBase64(prepared.full.blob)
  const [fullResult, tileResults] = await Promise.all([
    LocalOcr.analyze({
      base64: fullBase64,
      width: prepared.full.width,
      height: prepared.full.height,
      preprocessingApplied: true,
    }),
    Promise.all(
      prepared.tiles.map(async (tile, index) => {
        try {
          const base64 = await blobToBase64(tile.blob)
          const result = await LocalOcr.analyzeText({
            base64,
            width: tile.width,
            height: tile.height,
            preprocessingApplied: true,
          })
          return { tile, index, regions: result.regions }
        } catch {
          return null
        }
      }),
    ),
  ])
  const baseCandidates = [
    ...fullResult.regions.map((region) => ({
      ...region,
      blockId: `full-${region.blockId ?? 'line'}`,
      quality: prepared.full.scale,
      priority: 3,
      x: region.x / prepared.full.scale,
      y: region.y / prepared.full.scale,
      width: region.width / prepared.full.scale,
      height: region.height / prepared.full.scale,
    })),
    ...tileResults.flatMap((entry) => {
      if (!entry) return []
      return entry.regions.map((region) => ({
        ...region,
        blockId: `tile-${entry.index}-${region.blockId ?? 'line'}`,
        quality: entry.tile.scale,
        priority: 1,
        x: region.x / entry.tile.scale + entry.tile.sourceX,
        y: region.y / entry.tile.scale + entry.tile.sourceY,
        width: region.width / entry.tile.scale,
        height: region.height / entry.tile.scale,
      }))
    }),
  ]
  const sourceLanguage = detectTextLanguage(
    baseCandidates.map((region) => region.sourceText),
  )
  const baseRegions = mergeOcrRegionCandidates(baseCandidates, {
    sourceLanguage,
  })
  const detectedBubbles = fullResult.bubbles ?? []
  const bubbleRegions = await analyzeBubbleRegions(
    image,
    width,
    height,
    detectedBubbles,
    baseRegions,
  )
  let mergedRegions = mergeOcrRegionCandidates(
    [...baseCandidates, ...bubbleRegions],
    { sourceLanguage },
  )
  let bubbleGroupedRegions = mergeOcrRegionsWithinBubbles(
    mergedRegions,
    detectedBubbles,
    width,
    height,
  )
  const focusRegions = await analyzeTextFocusRegions(
    image,
    width,
    height,
    bubbleGroupedRegions,
    detectedBubbles,
  )
  if (focusRegions.length > 0) {
    mergedRegions = mergeOcrRegionCandidates(
      [...baseCandidates, ...bubbleRegions, ...focusRegions],
      { sourceLanguage },
    )
    bubbleGroupedRegions = mergeOcrRegionsWithinBubbles(
      mergedRegions,
      detectedBubbles,
      width,
      height,
    )
  }
  const finalRegions = addMissingBubbleReviewRegions(
    bubbleGroupedRegions,
    detectedBubbles,
    width,
    height,
  )
  const successfulTiles = tileResults.filter(Boolean).length
  return {
    ...fullResult,
    engine:
      `ML Kit Japanese OCR ${prepared.full.scale.toFixed(1)}x` +
      (successfulTiles > 0 ? ` + ${successfulTiles} high-res crops` : '') +
      ' + Visual Context',
    bubbles: detectedBubbles,
    bubbleError: fullResult.bubbleError,
    sourceLanguage,
    regions: finalRegions,
    visualContext: buildVisualContext(fullResult.visualContext),
  }
}

function addMissingBubbleReviewRegions(
  regions: LocalOcrRegion[],
  bubbles: DetectedBubble[],
  pageWidth: number,
  pageHeight: number,
): LocalOcrRegion[] {
  const result = [...regions]
  bubbles.forEach((bubble, index) => {
    const area = bubble.width * bubble.height
    if (area < 0.0008 || area > 0.12 || bubble.score < 0.75) return
    const left = bubble.x * pageWidth
    const top = bubble.y * pageHeight
    const right = (bubble.x + bubble.width) * pageWidth
    const bottom = (bubble.y + bubble.height) * pageHeight
    const recognizedIndices: number[] = []
    let recognizedCharacters = 0
    result.forEach((region, regionIndex) => {
      const centerX = region.x + region.width / 2
      const centerY = region.y + region.height / 2
      if (
        centerX >= left &&
        centerX <= right &&
        centerY >= top &&
        centerY <= bottom
      ) {
        recognizedIndices.push(regionIndex)
        recognizedCharacters += Array.from(region.sourceText).filter(
          (character) => /[\p{L}\p{N}]/u.test(character),
        ).length
      }
    })
    if (recognizedCharacters >= 2) return
    if (recognizedIndices.length > 0) {
      for (const regionIndex of recognizedIndices) {
        result[regionIndex] = {
          ...result[regionIndex],
          needsReview: true,
          reviewReason: '气泡仅识别出孤立字符，疑似 OCR 漏字',
        }
      }
      return
    }
    result.push({
      sourceText: '',
      x: left,
      y: top,
      width: right - left,
      height: bottom - top,
      orientation: bubble.height > bubble.width ? 'vertical' : 'horizontal',
      blockId: `review-bubble-${index}`,
      needsReview: true,
      reviewReason: '检测到气泡，但本地 OCR 未识别出可翻译文本',
    })
  })
  return result
}

export async function analyzeVisualContext(
  image: Blob,
  width: number,
  height: number,
): Promise<PageVisualContext> {
  if (!Capacitor.isNativePlatform()) {
    return buildVisualContext(undefined)
  }
  const base64 = await blobToBase64(image)
  const result = await LocalOcr.analyzeVisual({ base64, width, height })
  return buildVisualContext(result.visualContext)
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < buffer.length; index += chunk) {
    binary += String.fromCharCode(...buffer.subarray(index, index + chunk))
  }
  return btoa(binary)
}

interface BubbleCrop {
  blob: Blob
  width: number
  height: number
  scale: number
  sourceX: number
  sourceY: number
  sourceWidth: number
  sourceHeight: number
  rotation: 0 | 90
}

async function analyzeBubbleRegions(
  image: Blob,
  pageWidth: number,
  pageHeight: number,
  bubbles: DetectedBubble[],
  recognized: LocalOcrRegion[],
): Promise<Array<LocalOcrRegion & { quality: number; priority: number }>> {
  if (bubbles.length === 0) return []
  const targets = bubbles
    .filter((bubble) => {
      const area = bubble.width * bubble.height
      return area >= 0.0008 && area <= 0.12 && bubble.score >= 0.75
    })
    .filter((bubble) => {
      let characters = 0
      for (const region of recognized) {
        const centerX = region.x + region.width / 2
        const centerY = region.y + region.height / 2
        if (
          centerX >= bubble.x &&
          centerX <= bubble.x + bubble.width &&
          centerY >= bubble.y &&
          centerY <= bubble.y + bubble.height
        ) {
          characters += Array.from(region.sourceText).filter((character) =>
            /[\p{L}\p{N}]/u.test(character),
          ).length
        }
      }
      return characters <= 3
    })
    .slice(0, 20)
  if (targets.length === 0) return []

  const bitmap = await createImageBitmap(image)
  const candidates: Array<
    LocalOcrRegion & { quality: number; priority: number }
  > = []
  try {
    for (const [bubbleIndex, bubble] of targets.entries()) {
      const passes: Array<{
        rotation: 0 | 90
        enhanceBubble: boolean
        label: string
      }> = [
        { rotation: 0, enhanceBubble: false, label: 'normal' },
        { rotation: 0, enhanceBubble: true, label: 'enhanced' },
        { rotation: 90, enhanceBubble: true, label: 'rotated' },
      ]
      for (const pass of passes) {
        try {
          const crop = await renderBubbleCrop(
            bitmap,
            bubble,
            pageWidth,
            pageHeight,
            pass.rotation,
          )
          if (!crop) continue
          const result = await LocalOcr.analyzeText({
            base64: await blobToBase64(crop.blob),
            width: crop.width,
            height: crop.height,
            preprocessingApplied: true,
            enhanceBubble: pass.enhanceBubble,
          })
          for (const [regionIndex, region] of result.regions.entries()) {
            candidates.push({
              ...mapBubbleRegion(region, crop),
              blockId: `bubble-${bubbleIndex}-${pass.label}-${regionIndex}`,
              priority: 2,
              quality:
                crop.scale +
                (pass.rotation === 90 ? 0.25 : 0) +
                (pass.enhanceBubble ? 0.1 : 0),
            })
          }
        } catch {
          // One difficult bubble must not abort the remaining OCR passes.
        }
      }
    }
  } finally {
    bitmap.close()
  }
  return candidates
}

async function renderBubbleCrop(
  bitmap: ImageBitmap,
  bubble: DetectedBubble,
  pageWidth: number,
  pageHeight: number,
  rotation: 0 | 90,
): Promise<BubbleCrop | null> {
  const sourceWidth = bubble.width * pageWidth
  const sourceHeight = bubble.height * pageHeight
  const paddingX = Math.max(4, sourceWidth * 0.1)
  const paddingY = Math.max(4, sourceHeight * 0.1)
  const sourceX = Math.max(0, bubble.x * pageWidth - paddingX)
  const sourceY = Math.max(0, bubble.y * pageHeight - paddingY)
  const sourceRight = Math.min(
    pageWidth,
    (bubble.x + bubble.width) * pageWidth + paddingX,
  )
  const sourceBottom = Math.min(
    pageHeight,
    (bubble.y + bubble.height) * pageHeight + paddingY,
  )
  const cropWidth = sourceRight - sourceX
  const cropHeight = sourceBottom - sourceY
  if (cropWidth < 4 || cropHeight < 4) return null
  const scale = Math.min(
    6,
    Math.max(1, 1600 / Math.max(cropWidth, cropHeight)),
  )
  const targetWidth = Math.max(1, Math.round(cropWidth * scale))
  const targetHeight = Math.max(1, Math.round(cropHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = rotation === 90 ? targetHeight : targetWidth
  canvas.height = rotation === 90 ? targetWidth : targetHeight
  const context = canvas.getContext('2d')
  if (!context) return null
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  if (rotation === 90) {
    context.translate(canvas.width / 2, canvas.height / 2)
    context.rotate(Math.PI / 2)
    context.drawImage(
      bitmap,
      sourceX,
      sourceY,
      cropWidth,
      cropHeight,
      -targetWidth / 2,
      -targetHeight / 2,
      targetWidth,
      targetHeight,
    )
  } else {
    context.drawImage(
      bitmap,
      sourceX,
      sourceY,
      cropWidth,
      cropHeight,
      0,
      0,
      targetWidth,
      targetHeight,
    )
  }
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/png'),
  )
  if (!blob) return null
  return {
    blob,
    width: canvas.width,
    height: canvas.height,
    scale,
    sourceX,
    sourceY,
    sourceWidth: cropWidth,
    sourceHeight: cropHeight,
    rotation,
  }
}

function mapBubbleRegion(
  region: LocalOcrRegion,
  crop: BubbleCrop,
): LocalOcrRegion {
  if (crop.rotation === 90) {
    return {
      ...region,
      x: crop.sourceX + region.y / crop.scale,
      y:
        crop.sourceY +
        crop.sourceHeight -
        (region.x + region.width) / crop.scale,
      width: region.height / crop.scale,
      height: region.width / crop.scale,
      orientation:
        region.orientation === 'vertical'
          ? 'horizontal'
          : region.orientation === 'horizontal'
            ? 'vertical'
            : region.height < region.width
              ? 'vertical'
              : 'horizontal',
    }
  }
  return {
    ...region,
    x: crop.sourceX + region.x / crop.scale,
    y: crop.sourceY + region.y / crop.scale,
    width: region.width / crop.scale,
    height: region.height / crop.scale,
  }
}

function isInsideAnyBubble(
  region: LocalOcrRegion,
  bubbles: DetectedBubble[],
): boolean {
  const centerX = region.x + region.width / 2
  const centerY = region.y + region.height / 2
  return bubbles.some(
    (bubble) =>
      centerX >= bubble.x &&
      centerX <= bubble.x + bubble.width &&
      centerY >= bubble.y &&
      centerY <= bubble.y + bubble.height,
  )
}

async function analyzeTextFocusRegions(
  image: Blob,
  pageWidth: number,
  pageHeight: number,
  regions: LocalOcrRegion[],
  bubbles: DetectedBubble[],
): Promise<Array<LocalOcrRegion & { quality: number; priority: number }>> {
  const targets = regions
    .filter((region) => !isInsideAnyBubble(region, bubbles))
    .filter((region) => {
      const characters = Array.from(region.sourceText).filter((character) =>
        /[\p{L}\p{N}]/u.test(character),
      ).length
      const area =
        (region.width / pageWidth) * (region.height / pageHeight)
      return characters >= 2 && characters <= 12 && area <= 0.01
    })
    .slice(0, 8)
  if (targets.length === 0) return []

  const bitmap = await createImageBitmap(image)
  const candidates: Array<
    LocalOcrRegion & { quality: number; priority: number }
  > = []
  try {
    for (const [regionIndex, region] of targets.entries()) {
      const paddingX = Math.max(pageWidth * 0.12, region.width * 1.5)
      const paddingY = Math.max(pageHeight * 0.25, region.height * 5)
      const sourceX = Math.max(0, region.x - paddingX)
      const sourceY = Math.max(0, region.y - paddingY)
      const sourceRight = Math.min(
        pageWidth,
        region.x + region.width + paddingX,
      )
      const sourceBottom = Math.min(
        pageHeight,
        region.y + region.height + paddingY,
      )
      const cropWidth = sourceRight - sourceX
      const cropHeight = sourceBottom - sourceY
      const scale = Math.min(
        2.5,
        Math.max(1, 1200 / Math.max(cropWidth, cropHeight)),
      )
      const targetWidth = Math.max(1, Math.round(cropWidth * scale))
      const targetHeight = Math.max(1, Math.round(cropHeight * scale))
      const canvas = document.createElement('canvas')
      canvas.width = targetWidth
      canvas.height = targetHeight
      const context = canvas.getContext('2d')
      if (!context) continue
      context.imageSmoothingEnabled = true
      context.imageSmoothingQuality = 'high'
      context.drawImage(
        bitmap,
        sourceX,
        sourceY,
        cropWidth,
        cropHeight,
        0,
        0,
        targetWidth,
        targetHeight,
      )
      try {
        const result = await LocalOcr.analyzeText({
          base64: canvas.toDataURL('image/png').split(',')[1],
          width: targetWidth,
          height: targetHeight,
          preprocessingApplied: true,
          enhanceBubble: false,
        })
        for (const [candidateIndex, candidate] of result.regions.entries()) {
          candidates.push({
            ...candidate,
            x: sourceX + candidate.x / scale,
            y: sourceY + candidate.y / scale,
            width: candidate.width / scale,
            height: candidate.height / scale,
            blockId: `focus-${regionIndex}-${candidateIndex}`,
            quality: scale,
            priority: 4,
          })
        }
      } catch {
        // Focused context is best-effort; bubble and page OCR remain valid.
      }
    }
  } finally {
    bitmap.close()
  }
  return candidates
}

async function prepareOcrInputs(
  image: Blob,
  width: number,
  height: number,
): Promise<PreparedOcrInputs> {
  const longestEdge = Math.max(width, height)
  const scale =
    longestEdge <= 1600 ? 2 : longestEdge <= 2400 ? 1.5 : 1
  const original: PreparedOcrTile = {
    blob: image,
    width,
    height,
    scale: 1,
    sourceX: 0,
    sourceY: 0,
  }
  if (scale <= 1) return { full: original, tiles: [] }

  const bitmap = await createImageBitmap(image)
  const fullBlob = await renderScaledBitmap(
    bitmap,
    0,
    0,
    width,
    height,
    width * scale,
    height * scale,
  )
  if (!fullBlob) {
    bitmap.close()
    return { full: original, tiles: [] }
  }
  const full: PreparedOcrTile = {
    blob: fullBlob,
    width: Math.round(width * scale),
    height: Math.round(height * scale),
    scale,
    sourceX: 0,
    sourceY: 0,
  }
  const tiles: PreparedOcrTile[] = []
  if (longestEdge <= 1600) {
    const tileWidth = Math.round(width * 0.58)
    const tileHeight = Math.round(height * 0.58)
    const tileScale = 4
    const originsX = [0, width - tileWidth]
    const originsY = [0, height - tileHeight]
    for (const sourceY of originsY) {
      for (const sourceX of originsX) {
        const blob = await renderScaledBitmap(
          bitmap,
          sourceX,
          sourceY,
          tileWidth,
          tileHeight,
          tileWidth * tileScale,
          tileHeight * tileScale,
        )
        if (!blob) continue
        tiles.push({
          blob,
          width: tileWidth * tileScale,
          height: tileHeight * tileScale,
          scale: tileScale,
          sourceX,
          sourceY,
        })
      }
    }
  }
  bitmap.close()
  return { full, tiles }
}

async function renderScaledBitmap(
  bitmap: ImageBitmap,
  sourceX: number,
  sourceY: number,
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
): Promise<Blob | null> {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(targetWidth)
  canvas.height = Math.round(targetHeight)
  const context = canvas.getContext('2d')
  if (!context) return null
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(
    bitmap,
    sourceX,
    sourceY,
    sourceWidth,
    sourceHeight,
    0,
    0,
    canvas.width,
    canvas.height,
  )
  return new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/png'),
  )
}
