import { describe, expect, it } from 'vitest'
import type { ApiSettings, GlossaryEntry } from '../src/domain/types'
import {
  buildGlossaryDiscoveryBody,
  mergeGlossaryEntries,
  parseDiscoveredGlossary,
  parseGlossaryDiscoveryResponse,
  selectRelevantGlossary,
} from '../src/platform/glossary'

const settings: ApiSettings = {
  baseUrl: 'https://api.deepseek.com',
  model: 'deepseek-flash',
  targetLanguage: '简体中文',
  translationInstructions: '统一人物名',
}

function entry(patch: Partial<GlossaryEntry> = {}): GlossaryEntry {
  return {
    id: 'term-1',
    source: 'キクル',
    target: '奇库鲁',
    aliases: ['キクル君'],
    category: 'character',
    gender: 'male',
    note: '男主角',
    locked: true,
    ...patch,
  }
}

describe('作品级术语优化', () => {
  it('术语分析请求明确要求输出结构化人物和专有名词', () => {
    const body = buildGlossaryDiscoveryBody(
      [{ page: 1, sourceText: 'キクル君、おはよう' }],
      settings,
      ['漫画'],
      ['职场', '恋爱'],
    )
    expect(body.response_format).toEqual({ type: 'json_object' })
    expect(body.thinking).toEqual({ type: 'disabled' })
    const messages = body.messages as Array<{ content: string }>
    const payload = JSON.parse(messages[1].content) as {
      segments: Array<{ sourceText: string }>
      visualHints: string[]
      sourceTags: string[]
    }
    expect(messages[0].content).toContain('人名')
    expect(messages[0].content).toContain('0.82')
    expect(payload.segments[0].sourceText).toBe('キクル君、おはよう')
    expect(payload.visualHints).toEqual(['漫画'])
    expect(payload.sourceTags).toEqual(['职场', '恋爱'])
  })

  it('解析术语响应时会过滤空条目并清理别名', () => {
    const parsed = parseDiscoveredGlossary(
      JSON.stringify({
        terms: [
          {
            source: ' キクル ',
            target: ' 奇库鲁 ',
            aliases: [' キクル君 ', ''],
            category: 'character',
            gender: 'male',
            note: '男主角',
          },
          { source: '', target: '空原文' },
        ],
      }),
    )
    expect(parsed).toHaveLength(1)
    expect(parsed[0]).toMatchObject({
      source: 'キクル',
      target: '奇库鲁',
      aliases: ['キクル君'],
      locked: false,
    })
  })

  it('解析作品语境和高置信 ACG 参考', () => {
    const parsed = parseGlossaryDiscoveryResponse(
      JSON.stringify({
        workProfile: {
          genres: ['职场', '恋爱'],
          setting: '办公室',
          tone: '暧昧、轻喜剧',
          characterRelationships: ['上司与部下'],
          similarWorks: [
            {
              title: '参考作品',
              reason: '人物关系和场景高度相似',
              confidence: 0.88,
            },
            {
              title: '低置信作品',
              reason: '仅氛围相似',
              confidence: 0.3,
            },
          ],
        },
        terms: [],
      }),
    )
    expect(parsed.profile.genres).toEqual(['职场', '恋爱'])
    expect(parsed.profile.similarWorks).toHaveLength(1)
    expect(parsed.profile.similarWorks[0].confidence).toBe(0.88)
  })

  it('已有锁定译名不会被自动分析结果覆盖', () => {
    const merged = mergeGlossaryEntries(
      [entry()],
      [
        entry({
          id: 'term-2',
          target: '基库鲁',
          locked: false,
        }),
        entry({
          id: 'term-3',
          source: 'エノメ',
          target: '艾诺梅',
          aliases: [],
        }),
      ],
    )
    expect(merged).toHaveLength(2)
    expect(merged.find((item) => item.source === 'キクル')?.target).toBe(
      '奇库鲁',
    )
  })

  it('只发送当前页匹配术语和锁定人物，避免整张术语表占用 Token', () => {
    const selected = selectRelevantGlossary(
      [
        entry(),
        entry({
          id: 'term-2',
          source: 'エノメ',
          target: '艾诺梅',
          aliases: [],
          locked: false,
        }),
      ],
      ['キクル君、こっちだ。'],
    )
    expect(selected.map((item) => item.source)).toEqual(['キクル'])
    expect(selectRelevantGlossary([entry()], ['無関係'], 1)).toHaveLength(1)
  })
})
