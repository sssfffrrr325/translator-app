import { describe, expect, it } from 'vitest'
import {
  groupOcrRegions,
  mergeOcrRegionCandidates,
  mergeOcrRegionsWithinBubbles,
} from '../src/processing/ocrGrouping'

describe('气泡级 OCR 区域合并', () => {
  it('把同一气泡内相邻的竖排文字列合并为一条翻译区域', () => {
    const merged = groupOcrRegions(
      [
        {
          sourceText: '後で',
          x: 152,
          y: 80,
          width: 28,
          height: 150,
          orientation: 'vertical',
        },
        {
          sourceText: '本当',
          x: 122,
          y: 78,
          width: 28,
          height: 156,
          orientation: 'vertical',
        },
        {
          sourceText: 'ごめん',
          x: 92,
          y: 82,
          width: 28,
          height: 148,
          orientation: 'vertical',
        },
      ],
      600,
      900,
    )

    expect(merged).toHaveLength(1)
    expect(merged[0].sourceText).toBe('後で\n本当\nごめん')
    expect(merged[0].orientation).toBe('vertical')
    expect(merged[0].x).toBe(92)
    expect(merged[0].width).toBe(88)
  })

  it('不会合并明显分离的相邻气泡', () => {
    const merged = groupOcrRegions(
      [
        {
          sourceText: '左',
          x: 60,
          y: 100,
          width: 28,
          height: 120,
          orientation: 'vertical',
        },
        {
          sourceText: '右',
          x: 260,
          y: 100,
          width: 28,
          height: 120,
          orientation: 'vertical',
        },
      ],
      600,
      900,
    )

    expect(merged).toHaveLength(2)
  })

  it('把同一气泡内的横排文字行合并并按阅读顺序排列', () => {
    const merged = groupOcrRegions(
      [
        {
          sourceText: '第二行',
          x: 80,
          y: 132,
          width: 210,
          height: 36,
          orientation: 'horizontal',
        },
        {
          sourceText: '第一行',
          x: 78,
          y: 88,
          width: 214,
          height: 36,
          orientation: 'horizontal',
        },
      ],
      600,
      900,
    )

    expect(merged).toHaveLength(1)
    expect(merged[0].sourceText).toBe('第一行\n第二行')
    expect(merged[0].y).toBe(88)
    expect(merged[0].height).toBe(80)
  })

  it('相同 OCR Block 中距离稍大的行仍会作为同一气泡处理', () => {
    const merged = groupOcrRegions(
      [
        {
          sourceText: '一',
          x: 100,
          y: 100,
          width: 24,
          height: 120,
          orientation: 'vertical',
          blockId: '3',
        },
        {
          sourceText: '二',
          x: 142,
          y: 100,
          width: 24,
          height: 120,
          orientation: 'vertical',
          blockId: '3',
        },
      ],
      600,
      900,
    )

    expect(merged).toHaveLength(1)
    expect(merged[0].sourceText).toBe('二\n一')
  })

  it('覆盖 850 像素页面上实际约 25 像素的竖排列间距', () => {
    const merged = groupOcrRegions(
      [
        {
          sourceText: 'おいて',
          x: 93,
          y: 522,
          width: 53,
          height: 98,
          orientation: 'vertical',
        },
        {
          sourceText: 'おく',
          x: 171,
          y: 432,
          width: 21,
          height: 88,
          orientation: 'vertical',
        },
        {
          sourceText: '後で見て',
          x: 196,
          y: 430,
          width: 24,
          height: 89,
          orientation: 'vertical',
        },
      ],
      850,
      1200,
    )

    expect(merged).toHaveLength(1)
    expect(merged[0].sourceText).toBe('後で見て\nおく\nおいて')
    expect(merged[0].x).toBe(93)
    expect(merged[0].width).toBe(127)
  })

  it('多尺度结果会去重同一文字列并保留新增列', () => {
    const merged = mergeOcrRegionCandidates([
      {
        sourceText: 'おきゃまの',
        x: 351,
        y: 444,
        width: 20,
        height: 106,
        quality: 2,
      },
      {
        sourceText: 'おびゃキまの',
        x: 352,
        y: 445,
        width: 20,
        height: 106,
        quality: 4,
      },
      {
        sourceText: 'から',
        x: 224,
        y: 831,
        width: 20,
        height: 43,
        quality: 4,
      },
    ])
    expect(merged).toHaveLength(2)
    expect(merged.map((region) => region.sourceText)).toContain(
      'おびゃキまの',
    )
    expect(merged.map((region) => region.sourceText)).toContain('から')
  })

  it('同一气泡的多尺度 OCR 即使误读不同也按空间去重', () => {
    const merged = mergeOcrRegionCandidates([
      {
        sourceText: 'で貰\n普すっ\n通よた\nにね方',
        x: 252,
        y: 330,
        width: 77,
        height: 89,
        quality: 4,
      },
      {
        sourceText: '責った方\nですよね\n…普通に',
        x: 252,
        y: 330,
        width: 78,
        height: 109,
        quality: 2,
      },
    ])

    expect(merged).toHaveLength(1)
    expect(merged[0].sourceText).toContain('責った方')
  })

  it('等长读数优先采用完整页结果修正局部裁剪误读', () => {
    const merged = mergeOcrRegionCandidates([
      {
        sourceText: '脳内リオ',
        x: 440,
        y: 1080,
        width: 70,
        height: 20,
        quality: 2,
        priority: 3,
      },
      {
        sourceText: '簡内リオ',
        x: 440,
        y: 1080,
        width: 70,
        height: 20,
        quality: 4,
        priority: 1,
      },
      {
        sourceText: '簡内リオ',
        x: 441,
        y: 1080,
        width: 70,
        height: 20,
        quality: 4,
        priority: 1,
      },
    ])

    expect(merged).toHaveLength(1)
    expect(merged[0].sourceText).toBe('脳内リオ')
  })

  it('日语语境优先选择完整假名而不是孤立拉丁字符读数', () => {
    const merged = mergeOcrRegionCandidates(
      [
        {
          sourceText: 'Nの番り',
          x: 250,
          y: 350,
          width: 30,
          height: 120,
          quality: 4,
          priority: 3,
        },
        {
          sourceText: 'その香り',
          x: 251,
          y: 350,
          width: 30,
          height: 120,
          quality: 2,
          priority: 1,
        },
      ],
      { sourceLanguage: 'japanese' },
    )

    expect(merged).toHaveLength(1)
    expect(merged[0].sourceText).toBe('その香り')
  })

  it('合并气泡时清除相邻的 OCR 重复碎片', () => {
    const merged = groupOcrRegions(
      [
        {
          sourceText: '自然な行動ですし',
          x: 360,
          y: 600,
          width: 300,
          height: 20,
          orientation: 'horizontal',
        },
        {
          sourceText: '自然な行重',
          x: 360,
          y: 625,
          width: 250,
          height: 20,
          orientation: 'horizontal',
        },
        {
          sourceText: '贈り物をi',
          x: 360,
          y: 650,
          width: 160,
          height: 20,
          orientation: 'horizontal',
        },
        {
          sourceText: '贈り物を適切に活用じている',
          x: 360,
          y: 675,
          width: 320,
          height: 20,
          orientation: 'horizontal',
        },
      ],
      864,
      1200,
    )

    expect(merged).toHaveLength(1)
    expect(merged[0].sourceText).toBe(
      '自然な行動ですし\n贈り物を適切に活用じている',
    )
  })

  it('把同一小气泡中的孤立单字合并成一个区域', () => {
    const merged = groupOcrRegions(
      [
        {
          sourceText: '理',
          x: 399.5,
          y: 900.7,
          width: 17.8,
          height: 21.8,
          orientation: 'horizontal',
        },
        {
          sourceText: 'よ',
          x: 404.5,
          y: 943,
          width: 12.8,
          height: 14.3,
          orientation: 'horizontal',
        },
      ],
      864,
      1200,
    )

    expect(merged).toHaveLength(1)
    expect(merged[0].sourceText).toBe('理\nよ')
    expect(merged[0].orientation).toBe('vertical')
  })

  it('气泡实例内的分离 OCR 行统一合并为一个翻译区域', () => {
    const merged = mergeOcrRegionsWithinBubbles(
      [
        {
          sourceText: '合理',
          x: 399,
          y: 900,
          width: 18,
          height: 18,
          orientation: 'horizontal',
        },
        {
          sourceText: '的よ',
          x: 401,
          y: 950,
          width: 18,
          height: 18,
          orientation: 'horizontal',
        },
      ],
      [
        {
          x: 0.44,
          y: 0.72,
          width: 0.08,
          height: 0.12,
          score: 0.9,
        },
      ],
      864,
      1200,
    )

    expect(merged).toHaveLength(1)
    expect(merged[0].sourceText).toBe('合理\n的よ')
  })
})
