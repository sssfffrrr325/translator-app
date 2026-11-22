import { describe, expect, it } from 'vitest'
import { manualRegion } from '../src/platform/translation'
import {
  fitRegionText,
  fitText,
  wrapText,
} from '../src/layout/textLayout'
import {
  fitMaskedRegion,
  fitRegionMask,
} from '../src/layout/maskLayout'
import { toMangaRegions } from '../src/processing/autoPipeline'

describe('移动端文字排布', () => {
  it('较长译文会在同一文字框内自动缩小字号', () => {
    const short = fitText('短句', 180, 120, 'horizontal', 1.2)
    const long = fitText(
      '这是一段明显更长的漫画对白，需要在有限气泡空间内完整排列',
      180,
      120,
      'horizontal',
      1.2,
    )
    expect(long.fontSize).toBeLessThan(short.fontSize)
    expect(long.lines.length).toBeGreaterThan(1)
  })

  it('窄竖排文字框会按宽度和高度计算字号', () => {
    const layout = fitRegionText(
      {
        ...manualRegion(),
        width: 0.025,
        height: 0.12,
        orientation: 'vertical',
      },
      '加油哦',
      1080,
      1600,
    )
    expect(layout.fontSize).toBeLessThanOrEqual(28)
    expect(layout.cqwFontSize).toBeLessThan(4)
    expect(layout.fits).toBe(true)
  })

  it('按页面高度计算文字区域，并消除 OCR 输出中的硬换行', () => {
    const region = {
      ...manualRegion(),
      x: 0.4,
      y: 0.52,
      width: 0.47,
      height: 0.18,
      translatedText:
        '因为……\n“在见那个人的场合，\n使用收到的礼物”\n是自然的行为，\n也是合理的选择。',
    }
    const layout = fitRegionText(
      region,
      region.translatedText,
      864,
      1200,
    )

    expect(layout.textHeight).toBeCloseTo(0.18 * 1200 * 0.88)
    expect(layout.lines.some((line) => line.includes('\n'))).toBe(false)
    expect(layout.fits).toBe(true)
  })

  it('中文断行不会让闭标点出现在行首', () => {
    const lines = wrapText(
      '在见那个人的场合，使用从那个人那里收到的礼物',
      130,
      20,
      'horizontal',
    )
    expect(lines.some((line) => /^[，。！？]/u.test(line))).toBe(false)
  })

  it('本地 OCR 根据文字行宽高推断横竖排版', () => {
    const [vertical, horizontal] = toMangaRegions(
      {
        engine: 'test',
        regions: [
          {
            sourceText: 'たて',
            x: 10,
            y: 20,
            width: 30,
            height: 120,
          },
          {
            sourceText: 'よこ',
            x: 10,
            y: 200,
            width: 160,
            height: 40,
          },
        ],
      },
      { width: 1000, height: 1500 },
    )
    expect(vertical.orientation).toBe('vertical')
    expect(horizontal.orientation).toBe('horizontal')
  })

  it('检测到气泡但未识别出文字时保留待补译区域', () => {
    const [region] = toMangaRegions(
      {
        engine: 'test',
        regions: [
          {
            sourceText: '',
            x: 400,
            y: 900,
            width: 80,
            height: 100,
            orientation: 'vertical',
            needsReview: true,
            reviewReason: '本地 OCR 未识别出文字',
          },
        ],
      },
      { width: 864, height: 1200 },
    )

    expect(region.needsReview).toBe(true)
    expect(region.reviewReason).toBe('本地 OCR 未识别出文字')
  })

  it('蒙版会按行框增加安全边距，并保持画面内坐标', () => {
    const mask = fitRegionMask(
      {
        x: 0.1,
        y: 0.2,
        width: 0.24,
        height: 0.08,
      },
      800,
      1200,
    )
    expect(mask.x).toBeLessThan(0.1)
    expect(mask.y).toBeLessThan(0.2)
    expect(mask.x + mask.width).toBeGreaterThan(0.34)
    expect(mask.y + mask.height).toBeGreaterThan(0.28)
    expect(mask.width).toBeLessThan(0.3)
    expect(mask.height).toBeLessThan(0.15)
  })

  it('窄文字行至少获得页面宽度比例的安全边距', () => {
    const narrow = fitRegionMask(
      {
        x: 0.4,
        y: 0.4,
        width: 0.012,
        height: 0.004,
      },
      1080,
      1600,
    )
    expect(narrow.horizontalPadding).toBeGreaterThanOrEqual(0.011)
    expect(narrow.verticalPadding).toBeGreaterThan(0)
  })

  it('靠近页面边缘的蒙版不会超出图片范围', () => {
    const mask = fitRegionMask(
      {
        x: 0,
        y: 0,
        width: 0.2,
        height: 0.1,
      },
      1080,
      1600,
    )
    expect(mask.x).toBe(0)
    expect(mask.y).toBe(0)
    expect(mask.x + mask.width).toBeLessThanOrEqual(1)
    expect(mask.y + mask.height).toBeLessThanOrEqual(1)
  })

  it('译文区域与蒙版使用相同的扩展后安全区域', () => {
    const region = {
      ...manualRegion(),
      x: 0.2,
      y: 0.25,
      width: 0.16,
      height: 0.08,
      translatedText: '这段译文需要更大的安全区域',
    }
    const mask = fitRegionMask(region, 850, 1200)
    const maskedRegion = fitMaskedRegion(region, 850, 1200)

    expect(maskedRegion.x).toBeCloseTo(mask.x)
    expect(maskedRegion.y).toBeCloseTo(mask.y)
    expect(maskedRegion.width).toBeCloseTo(mask.width)
    expect(maskedRegion.height).toBeCloseTo(mask.height)
    expect(maskedRegion.width).toBeGreaterThan(region.width)
    expect(maskedRegion.height).toBeGreaterThan(region.height)
  })
})
