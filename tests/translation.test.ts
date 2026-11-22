import { describe, expect, it } from 'vitest'
import { manualRegion } from '../src/platform/translation'
import {
  buildTranslationRequestBody,
  isDeepSeekBaseUrl,
  splitTextForTranslation,
  translationOutputLimit,
} from '../src/platform/translation'

describe('移动端翻译请求', () => {
  it('DeepSeek 请求显式关闭思考模式并给单区域更高输出上限', () => {
    const region = {
      ...manualRegion(),
      sourceText: 'これは長い漫画の台詞です。'.repeat(12),
    }
    const body = buildTranslationRequestBody(
      [region],
      '',
      {
        baseUrl: 'https://api.deepseek.com',
        model: 'deepseek-flash',
        targetLanguage: '简体中文',
        translationInstructions: '保持术语一致',
      },
    )
    expect(isDeepSeekBaseUrl('https://api.deepseek.com')).toBe(true)
    expect(body.thinking).toEqual({ type: 'disabled' })
    expect(Number(body.max_tokens)).toBeGreaterThanOrEqual(1200)
    expect(body.response_format).toEqual({ type: 'json_object' })
  })

  it('非 DeepSeek 兼容接口不会收到 DeepSeek 专用参数', () => {
    const body = buildTranslationRequestBody(
      [{ ...manualRegion(), sourceText: 'Hello' }],
      '',
      {
        baseUrl: 'https://example.com/v1',
        model: 'translation-model',
        targetLanguage: '简体中文',
        translationInstructions: '',
      },
    )
    expect(body).not.toHaveProperty('thinking')
  })

  it('目标语言会同时写入系统提示和用户参数', () => {
    const body = buildTranslationRequestBody(
      [{ ...manualRegion(), sourceText: 'こんにちは' }],
      '',
      {
        baseUrl: 'https://api.deepseek.com',
        model: 'deepseek-flash',
        targetLanguage: 'English',
        translationInstructions: '',
      },
    )
    const messages = body.messages as Array<{ content: string }>
    expect(messages[0].content).toContain('English')
    expect(messages[0].content).toContain('不得原样返回日文原文')
    const payload = JSON.parse(messages[1].content) as {
      targetLanguage: string
    }
    expect(payload.targetLanguage).toBe('English')
  })

  it('术语表和上一页译文会进入翻译请求', () => {
    const body = buildTranslationRequestBody(
      [{ ...manualRegion(), sourceText: 'キクル、こっちだ。' }],
      {
        sourceTags: ['漫画', '职场', '恋爱'],
        glossary: [
          {
            id: 'term-1',
            source: 'キクル',
            target: '奇库鲁',
            aliases: ['キクル君'],
            category: 'character',
            gender: 'male',
            note: '男主角',
            locked: true,
          },
        ],
        chapterSummary: '奇库鲁是课长的部下。',
        recentSegments: [
          { sourceText: 'おはよう', translatedText: '早上好' },
        ],
        visualContext: {
          labels: [{ text: 'Office', confidence: 0.9 }],
          faces: [
            {
              x: 0.2,
              y: 0.2,
              width: 0.1,
              height: 0.1,
              smilingProbability: 0.8,
            },
          ],
          sceneHints: ['办公室或职场环境'],
          vocabularyHints: ['使用自然职场表达'],
          analyzedAt: new Date().toISOString(),
        },
        workProfile: {
          genres: ['职场恋爱'],
          setting: '办公室',
          tone: '暧昧轻喜剧',
          characterRelationships: ['奇库鲁是课长的部下'],
          similarWorks: [
            {
              title: '参考作品',
              reason: '职场上下级与秘密关系',
              confidence: 0.88,
            },
          ],
          updatedAt: new Date().toISOString(),
        },
      },
      {
        baseUrl: 'https://api.deepseek.com',
        model: 'deepseek-flash',
        targetLanguage: '简体中文',
        translationInstructions: '保持术语一致',
      },
    )
    const messages = body.messages as Array<{ content: string }>
    expect(messages[0].content).toContain('glossary')
    const payload = JSON.parse(messages[1].content) as {
      glossary: Array<{ target: string }>
      chapterSummary: string
      recentTranslations: Array<{ translatedText: string }>
      visualContext: { sceneHints: string[] }
      workProfile: { similarWorks: Array<{ confidence: number }> }
      sourceTags: string[]
    }
    expect(payload.glossary[0].target).toBe('奇库鲁')
    expect(payload.chapterSummary).toContain('奇库鲁')
    expect(payload.recentTranslations[0].translatedText).toBe('早上好')
    expect(payload.visualContext.sceneHints[0]).toContain('办公室')
    expect(payload.workProfile.similarWorks[0].confidence).toBe(0.88)
    expect(payload.sourceTags).toContain('职场')
  })

  it('超长单区域文本会拆成有序小段且不丢字符', () => {
    const source =
      '最初の台詞です。次の台詞です！まだ続きます？最後の台詞です。'.repeat(8)
    const parts = splitTextForTranslation(source, 60)
    expect(parts.length).toBeGreaterThan(1)
    expect(parts.every((part) => part.length <= 60)).toBe(true)
    expect(parts.join('')).toBe(source)
  })

  it('单区域输出预算始终高于普通批次', () => {
    const short = { ...manualRegion(), sourceText: '短い台詞' }
    expect(translationOutputLimit([short])).toBeGreaterThanOrEqual(1200)
  })
})
