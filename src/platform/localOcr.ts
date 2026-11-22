import { Capacitor, registerPlugin } from '@capacitor/core'
import type {
  LocalOcrRegion,
  PageVisualContext,
} from '../domain/types'
import {
  buildVisualContext,
  type RawVisualContext,
} from './visualContext'
import { mergeOcrRegionCandidates } from '../processing/ocrGrouping'

interface NativeOcrResult {
  engine: string
  regions: LocalOcrRegion[]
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
  const mergedRegions = mergeOcrRegionCandidates([
    ...fullResult.regions.map((region) => ({
      ...region,
      blockId: `full-${region.blockId ?? 'line'}`,
      quality: prepared.full.scale,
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
        x: region.x / entry.tile.scale + entry.tile.sourceX,
        y: region.y / entry.tile.scale + entry.tile.sourceY,
        width: region.width / entry.tile.scale,
        height: region.height / entry.tile.scale,
      }))
    }),
  ])
  const successfulTiles = tileResults.filter(Boolean).length
  return {
    ...fullResult,
    engine:
      `ML Kit Japanese OCR ${prepared.full.scale.toFixed(1)}x` +
      (successfulTiles > 0 ? ` + ${successfulTiles} high-res crops` : '') +
      ' + Visual Context',
    regions: mergedRegions,
    visualContext: buildVisualContext(fullResult.visualContext),
  }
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
