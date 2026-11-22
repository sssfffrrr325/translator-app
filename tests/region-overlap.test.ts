import { describe, expect, it } from 'vitest'
import { collapseDuplicateRegions } from '../src/layout/regionOverlap'

describe('区域重叠保护', () => {
  it('丢弃同一气泡的重复 OCR 区域并保留更完整的译文', () => {
    const regions = collapseDuplicateRegions([
      {
        id: 'fragment',
        x: 0.2922,
        y: 0.2746,
        width: 0.0891,
        height: 0.0738,
        sourceText: '收到\n很普通\n对吧\n方式',
        translatedText: '收到\n很普通\n对吧\n方式',
        isLocked: false,
      },
      {
        id: 'complete',
        x: 0.2917,
        y: 0.2748,
        width: 0.0897,
        height: 0.0913,
        sourceText: '責った方\nですよね\n…普通に',
        translatedText: '是责备的那方\n对吧\n……普通来说',
        isLocked: false,
      },
    ])

    expect(regions).toHaveLength(1)
    expect(regions[0].id).toBe('complete')
  })

  it('不会合并位置明显不同的独立文字框', () => {
    const regions = collapseDuplicateRegions([
      {
        id: 'left',
        x: 0.12,
        y: 0.2,
        width: 0.14,
        height: 0.08,
      },
      {
        id: 'right',
        x: 0.7,
        y: 0.2,
        width: 0.14,
        height: 0.08,
      },
    ])

    expect(regions.map((region) => region.id)).toEqual(['left', 'right'])
  })
})
