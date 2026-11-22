import { describe, expect, it, vi } from 'vitest'
import type { ApiSettings, MangaPage } from '../src/domain/types'
import {
  processWorkPages,
  type AutoPipelineDependencies,
} from '../src/processing/autoPipeline'

const settings: ApiSettings = {
  baseUrl: 'https://api.deepseek.com',
  model: 'deepseek-flash',
  targetLanguage: '简体中文',
  translationInstructions: '保持术语一致',
}

function page(id = 'page-1', position = 1): MangaPage {
  return {
    id,
    workId: 'work-1',
    title: String(position),
    position,
    image: new Blob(['image'], { type: 'image/png' }),
    width: 600,
    height: 900,
    status: 'PENDING',
    regions: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
}

function dependencies(apiKey: string): AutoPipelineDependencies {
  const discoveredGlossary = [
    {
      id: 'term-1',
      source: 'キクル',
      target: '奇库鲁',
      aliases: [],
      category: 'character' as const,
      gender: 'male' as const,
      note: '男主角',
      locked: false,
    },
  ]
  return {
    getPages: async () => [page()],
    loadSettings: async () => settings,
    loadApiKey: async () => apiKey,
    loadTranslationContext: async () => ({
      sourceTags: ['漫画', '职场'],
      glossary: [],
      memory: {
        chapterSummary: '男女主角在办公室交谈',
        recentSegments: [],
        updatedAt: '',
      },
    }),
    discoverGlossary: vi.fn(async () => ({
      terms: discoveredGlossary,
      profile: {
        genres: ['职场恋爱'],
        setting: '办公室',
        tone: '暧昧',
        characterRelationships: ['奇库鲁是课长的部下'],
        similarWorks: [
          {
            title: '同类职场恋爱漫画',
            reason: '办公室上下级关系',
            confidence: 0.9,
          },
        ],
        updatedAt: new Date().toISOString(),
      },
    })),
    saveGlossary: vi.fn(async () => undefined),
    saveWorkProfile: vi.fn(async () => undefined),
    saveTranslationMemory: vi.fn(async () => undefined),
    saveVisualContext: vi.fn(async () => undefined),
    analyze: async () => ({
      engine: 'mock-ocr',
      visualContext: {
        labels: [{ text: 'Office', confidence: 0.91 }],
        faces: [
          {
            x: 0.2,
            y: 0.2,
            width: 0.1,
            height: 0.1,
            smilingProbability: 0.8,
          },
        ],
        sceneHints: ['办公室或职场环境', '画面中检测到 1 张人物面部'],
        vocabularyHints: ['使用自然职场表达'],
        analyzedAt: new Date().toISOString(),
      },
      regions: [
        {
          sourceText: '测试台词',
          x: 20,
          y: 30,
          width: 200,
          height: 100,
        },
      ],
    }),
    translate: vi.fn(async (regions) => {
      return regions.map((region) => ({
        ...region,
        translatedText: '测试译文',
      }))
    }),
    updateRegions: vi.fn(async () => undefined),
    updateStatus: vi.fn(async () => undefined),
  }
}

describe('导入后自动处理管线', () => {
  it('配置 API 后自动执行 OCR 和翻译', async () => {
    const deps = dependencies('test-key')
    const stages: string[] = []
    const result = await processWorkPages('work-1', deps, (progress) =>
      stages.push(progress.stage),
    )
    expect(result.completed).toBe(1)
    expect(deps.translate).toHaveBeenCalledOnce()
    expect(deps.translate).toHaveBeenCalledWith(
      expect.any(Array),
      settings,
      'test-key',
      expect.objectContaining({
        glossary: expect.arrayContaining([
          expect.objectContaining({ source: 'キクル', target: '奇库鲁' }),
        ]),
        visualContext: expect.objectContaining({
          sceneHints: expect.arrayContaining(['办公室或职场环境']),
        }),
        workProfile: expect.objectContaining({
          genres: expect.arrayContaining(['职场恋爱']),
        }),
        sourceTags: expect.arrayContaining(['漫画', '职场']),
      }),
    )
    expect(deps.saveVisualContext).toHaveBeenCalledWith(
      'page-1',
      expect.objectContaining({
        sceneHints: expect.arrayContaining(['办公室或职场环境']),
      }),
    )
    expect(deps.discoverGlossary).toHaveBeenCalledOnce()
    expect(deps.saveGlossary).toHaveBeenCalledWith(
      'work-1',
      expect.arrayContaining([
        expect.objectContaining({ source: 'キクル', target: '奇库鲁' }),
      ]),
    )
    expect(deps.saveWorkProfile).toHaveBeenCalledWith(
      'work-1',
      expect.objectContaining({ setting: '办公室' }),
    )
    expect(deps.saveTranslationMemory).toHaveBeenCalledWith(
      'work-1',
      expect.objectContaining({
        recentSegments: [
          { sourceText: '测试台词', translatedText: '测试译文' },
        ],
      }),
    )
    expect(deps.updateRegions).toHaveBeenLastCalledWith(
      'page-1',
      expect.any(Array),
      'COMPLETED',
    )
    expect(stages).toContain('ocr')
    expect(stages).toContain('translate')
    expect(stages).toContain('complete')
  })

  it('未配置 API 时仍完成本地 OCR 并保留待翻译状态', async () => {
    const deps = dependencies('')
    const result = await processWorkPages('work-1', deps, () => undefined)
    expect(result.completed).toBe(1)
    expect(result.failed).toBe(0)
    expect(deps.translate).not.toHaveBeenCalled()
    expect(deps.discoverGlossary).not.toHaveBeenCalled()
    expect(deps.updateRegions).toHaveBeenLastCalledWith(
      'page-1',
      expect.any(Array),
      'PENDING',
    )
  })

  it('后续页面会收到前一页已经确认的译文上下文', async () => {
    const deps = dependencies('test-key')
    deps.getPages = async () => [
      page('page-1', 1),
      page('page-2', 2),
    ]
    await processWorkPages('work-1', deps, () => undefined)

    const calls = vi.mocked(deps.translate).mock.calls
    expect(calls).toHaveLength(2)
    expect(calls[0][3]?.memory.recentSegments).toHaveLength(0)
    expect(calls[1][3]?.memory.recentSegments).toEqual([
      { sourceText: '测试台词', translatedText: '测试译文' },
    ])
  })
})
