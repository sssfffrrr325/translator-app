import type {
  ApiSettings,
  GlossaryEntry,
  LocalOcrResult,
  MangaPage,
  MangaRegion,
  PageVisualContext,
  TranslationContext,
  TranslationMemory,
  WorkProfile,
} from '../domain/types'
import { manualRegion } from '../platform/translation'
import {
  mergeGlossaryEntries,
  type GlossaryDiscoveryResult,
} from '../platform/glossary'
import { groupOcrRegions } from './ocrGrouping'
import { normalizeOcrBubbleText } from './textNormalization'

export type PipelineStage = 'ocr' | 'translate' | 'complete' | 'failed'

export interface PipelineProgress {
  active: boolean
  workId: string
  current: number
  total: number
  pageId: string | null
  stage: PipelineStage
  message: string
  completed: number
  failed: number
}

export interface AutoPipelineDependencies {
  getPages(workId: string): Promise<MangaPage[]>
  loadSettings(): Promise<ApiSettings>
  loadApiKey(): Promise<string>
  loadTranslationContext(workId: string): Promise<TranslationContext>
  discoverGlossary(
    pages: MangaPage[],
    settings: ApiSettings,
    apiKey: string,
    sourceTags: string[],
  ): Promise<GlossaryDiscoveryResult>
  saveGlossary(workId: string, glossary: GlossaryEntry[]): Promise<void>
  saveWorkProfile(workId: string, profile: WorkProfile): Promise<void>
  saveTranslationMemory(
    workId: string,
    memory: TranslationMemory,
  ): Promise<void>
  saveVisualContext(
    pageId: string,
    visualContext: PageVisualContext,
  ): Promise<void>
  analyze(
    image: Blob,
    width: number,
    height: number,
  ): Promise<LocalOcrResult>
  translate(
    regions: MangaRegion[],
    settings: ApiSettings,
    apiKey: string,
    context?: TranslationContext,
  ): Promise<MangaRegion[]>
  updateRegions(
    pageId: string,
    regions: MangaRegion[],
    status?: MangaPage['status'],
  ): Promise<void>
  updateStatus(
    pageId: string,
    status: MangaPage['status'],
    error?: string | null,
  ): Promise<void>
}

export async function processWorkPages(
  workId: string,
  dependencies: AutoPipelineDependencies,
  onProgress: (progress: PipelineProgress) => void,
): Promise<PipelineProgress> {
  const [pages, settings, apiKey, translationContext] = await Promise.all([
    dependencies.getPages(workId),
    dependencies.loadSettings(),
    dependencies.loadApiKey(),
    dependencies.loadTranslationContext(workId),
  ])
  let completed = 0
  let failed = 0
  const analyzedPages: MangaPage[] = []
  for (const [index, page] of pages.entries()) {
    onProgress({
      active: true,
      workId,
      current: index + 1,
      total: pages.length,
      pageId: page.id,
      stage: 'ocr',
      message: `正在识别第 ${page.position} 页文字`,
      completed,
      failed,
    })
    try {
      await dependencies.updateStatus(page.id, 'RUNNING')
      const analysis = await dependencies.analyze(
        page.image,
        page.width,
        page.height,
      )
      let regions = toMangaRegions(analysis, page)
      await dependencies.updateRegions(page.id, regions, 'PENDING')
      if (analysis.visualContext) {
        await dependencies.saveVisualContext(
          page.id,
          analysis.visualContext,
        )
      }
      analyzedPages.push({
        ...page,
        regions,
        visualContext: analysis.visualContext,
      })
    } catch (error) {
      failed += 1
      const message = error instanceof Error ? error.message : String(error)
      await dependencies.updateStatus(page.id, 'FAILED', message)
    }
  }

  if (!apiKey.trim()) {
    completed = analyzedPages.length
  } else if (analyzedPages.length > 0) {
    let glossary = translationContext.glossary
    let workProfile = translationContext.workProfile
    try {
      const discovered = await dependencies.discoverGlossary(
        analyzedPages,
        settings,
        apiKey,
        translationContext.sourceTags,
      )
      if (discovered.terms.length > 0) {
        glossary = mergeGlossaryEntries(glossary, discovered.terms)
        await dependencies.saveGlossary(workId, glossary)
      }
      if (
        discovered.profile.genres.length > 0 ||
        discovered.profile.similarWorks.length > 0 ||
        discovered.profile.characterRelationships.length > 0
      ) {
        workProfile = discovered.profile
        await dependencies.saveWorkProfile(workId, workProfile)
      }
    } catch {
      // Term discovery is an enhancement; translation can continue without it.
    }

    let memory: TranslationMemory = translationContext.memory
    for (const [index, page] of analyzedPages.entries()) {
      onProgress({
        active: true,
        workId,
        current: index + 1,
        total: analyzedPages.length,
        pageId: page.id,
        stage: 'translate',
        message: `正在翻译第 ${page.position} 页（已应用统一术语）`,
        completed,
        failed,
      })
      try {
        const translatedRegions = await dependencies.translate(
          page.regions,
          settings,
          apiKey,
          {
            glossary,
            memory,
            visualContext: page.visualContext,
            workProfile,
            sourceTags: translationContext.sourceTags,
          },
        )
        const pageNeedsReview = translatedRegions.some(
          (region) => region.needsReview,
        )
        await dependencies.updateRegions(
          page.id,
          translatedRegions,
          pageNeedsReview ? 'PENDING' : 'COMPLETED',
        )
        memory = {
          chapterSummary: memory.chapterSummary,
          recentSegments: [
            ...memory.recentSegments,
            ...translatedRegions
              .filter((region) => region.translatedText.trim())
              .map((region) => ({
                sourceText: region.sourceText,
                translatedText: region.translatedText,
              })),
          ].slice(-12),
          updatedAt: new Date().toISOString(),
        }
        await dependencies.saveTranslationMemory(workId, memory)
        if (!pageNeedsReview) completed += 1
      } catch (error) {
        failed += 1
        const message = error instanceof Error ? error.message : String(error)
        await dependencies.updateStatus(page.id, 'FAILED', message)
      }
    }
  }

  const result: PipelineProgress = {
    active: false,
    workId,
    current: pages.length,
    total: pages.length,
    pageId: null,
    stage: failed > 0 ? 'failed' : 'complete',
    completed,
    failed,
    message:
      pages.length === 0
        ? '作品中没有可处理页面'
        : failed > 0
          ? `处理结束：成功 ${completed} 页，失败 ${failed} 页`
          : apiKey.trim()
            ? `全部 ${completed} 页已完成识别和翻译`
            : `已完成 ${completed} 页本地识别；配置 API 密钥后即可翻译`,
  }
  onProgress(result)
  return result
}

export function toMangaRegions(
  analysis: LocalOcrResult,
  page: Pick<MangaPage, 'width' | 'height'>,
): MangaRegion[] {
  return groupOcrRegions(
    analysis.regions,
    page.width,
    page.height,
  ).map((region) => ({
    ...manualRegion(),
    sourceText: normalizeOcrBubbleText(
      region.sourceText,
      analysis.sourceLanguage,
    ),
    x: region.x / page.width,
    y: region.y / page.height,
    width: region.width / page.width,
    height: region.height / page.height,
    needsReview: region.needsReview,
    reviewReason: region.reviewReason,
    orientation:
      region.orientation ??
      (region.height > region.width * 1.35 ? 'vertical' : 'horizontal'),
  }))
}
