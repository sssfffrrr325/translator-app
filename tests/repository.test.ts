import { beforeEach, describe, expect, it } from 'vitest'
import {
  defaultApiSettings,
  loadApiSettings,
  mobileDb,
  saveApiSettings,
} from '../src/data/database'
import {
  addPages,
  createWork,
  deleteWork,
  getChapterPages,
  getTranslationContext,
  listWorks,
  saveWorkGlossary,
  saveWorkGlossaryAndSync,
  saveWorkTranslationMemory,
  updatePageRegions,
} from '../src/data/repository'
import { manualRegion } from '../src/platform/translation'

beforeEach(async () => {
  mobileDb.close()
  await mobileDb.delete()
  await mobileDb.open()
})

describe('Android 本地书架', () => {
  it('按顺序保存作品和页面', async () => {
    const work = await createWork('测试漫画')
    const blob = new Blob(['page'], { type: 'image/png' })
    await addPages(work.id, [
      { image: blob, title: '第一页', width: 850, height: 1200 },
      { image: blob, title: '第二页', width: 850, height: 1200 },
    ])

    const works = await listWorks()
    expect(works).toHaveLength(1)
    expect(works[0].pages.map((page) => page.position)).toEqual([1, 2])
    expect((await getChapterPages(work.id))[1].title).toBe('第二页')
  })

  it('删除作品时同时删除页面', async () => {
    const work = await createWork('待删除')
    await addPages(work.id, [
      {
        image: new Blob(['page'], { type: 'image/png' }),
        title: '页面',
        width: 600,
        height: 900,
      },
    ])
    await deleteWork(work.id)
    expect(await listWorks()).toEqual([])
    expect(await mobileDb.pages.count()).toBe(0)
  })

  it('手动文字框具有可编辑属性', () => {
    const region = manualRegion()
    expect(region.sourceText).toBe('')
    expect(region.width).toBeGreaterThan(0)
    expect(region.color).toBe('#111111')
  })

  it('目标语言为空时保存为简体中文默认值', async () => {
    await saveApiSettings({
      ...defaultApiSettings,
      targetLanguage: '   ',
    })
    expect((await loadApiSettings()).targetLanguage).toBe('简体中文')
  })

  it('按作品持久化术语表和最近译文记忆', async () => {
    const work = await createWork('术语测试', ['漫画', '职场'])
    await saveWorkGlossary(work.id, [
      {
        id: 'term-1',
        source: '課長',
        target: '课长',
        aliases: ['惡長'],
        category: 'character',
        gender: 'unknown',
        note: '上司',
        locked: true,
      },
    ])
    await saveWorkTranslationMemory(work.id, {
      chapterSummary: '办公室对话',
      recentSegments: [
        { sourceText: '課長', translatedText: '课长' },
      ],
      updatedAt: new Date().toISOString(),
    })

    const context = await getTranslationContext(work.id)
    expect(context.sourceTags).toEqual(['漫画', '职场'])
    expect(context.glossary[0].target).toBe('课长')
    expect(context.memory.recentSegments[0].translatedText).toBe('课长')
  })

  it('修改术语后同步更新已有页面中的旧译名', async () => {
    const work = await createWork('同步测试')
    const [page] = await addPages(work.id, [
      {
        image: new Blob(['page'], { type: 'image/png' }),
        title: '第1页',
        width: 600,
        height: 900,
      },
    ])
    await updatePageRegions(page.id, [
      {
        ...manualRegion(),
        sourceText: 'キクル、おはよう',
        translatedText: '基库鲁，早上好',
      },
    ])
    await saveWorkGlossary(work.id, [
      {
        id: 'term-old',
        source: 'キクル',
        target: '基库鲁',
        aliases: [],
        category: 'character',
        gender: 'unknown',
        note: '',
        locked: true,
      },
    ])

    const result = await saveWorkGlossaryAndSync(work.id, [
      {
        id: 'term-new',
        source: 'キクル',
        target: '奇库鲁',
        aliases: [],
        category: 'character',
        gender: 'unknown',
        note: '',
        locked: true,
      },
    ])
    expect(result.updatedRegions).toBe(1)
    expect((await mobileDb.pages.get(page.id))?.regions[0].translatedText).toBe(
      '奇库鲁，早上好',
    )
  })
})
