import { Capacitor, CapacitorHttp } from '@capacitor/core'
import type {
  ApiSettings,
  GlossaryEntry,
  MangaRegion,
  PageVisualContext,
  RecentTranslation,
  TranslationContext,
  WorkProfile,
} from '../domain/types'
import { newId } from '../data/repository'
import { selectRelevantGlossary } from './glossary'
import {
  normalizeOcrBubbleText,
  normalizeTranslatedBubbleText,
} from '../processing/textNormalization'
import {
  detectTextLanguage,
  sourceLanguageName,
} from '../processing/languageContext'

export interface TranslationPromptContext {
  previousContext?: string
  glossary?: GlossaryEntry[]
  chapterSummary?: string
  recentSegments?: RecentTranslation[]
  visualContext?: PageVisualContext
  workProfile?: WorkProfile
  sourceTags?: string[]
}

export async function translateRegions(
  regions: MangaRegion[],
  settings: ApiSettings,
  apiKey: string,
  context?: TranslationContext,
): Promise<MangaRegion[]> {
  if (!apiKey.trim()) throw new Error('请先在设置中填写 API 密钥')
  const sourceLanguage = detectTextLanguage(
    regions.map((region) => region.sourceText),
  )
  const pending = regions
    .filter((region) => region.sourceText.trim())
    .map((region) => ({
      ...region,
      sourceText: normalizeOcrBubbleText(
        region.sourceText,
        sourceLanguage,
      ),
    }))
  if (pending.length === 0) throw new Error('没有可翻译的原文')
  const translated = new Map<string, string>()
  const chunks = chunkRegions(pending)
  let promptContext: TranslationPromptContext = {
    glossary: selectRelevantGlossary(
      context?.glossary ?? [],
      pending.map((region) => region.sourceText),
    ),
    chapterSummary: context?.memory?.chapterSummary ?? '',
    recentSegments: context?.memory?.recentSegments?.slice(-12) ?? [],
    visualContext: context?.visualContext,
    workProfile: context?.workProfile,
    sourceTags: context?.sourceTags ?? [],
    previousContext: '',
  }
  for (const chunk of chunks) {
    await translateChunk(
      chunk,
      promptContext,
      settings,
      apiKey,
      translated,
    )
    const chunkTranslations = chunk.flatMap((region) => {
      const translatedText = translated.get(region.id)
      return translatedText
        ? [{ sourceText: region.sourceText, translatedText }]
        : []
    })
    promptContext = {
      ...promptContext,
      previousContext: chunk
        .slice(-8)
        .map((region) => region.sourceText)
        .join(' / '),
      recentSegments: [
        ...(promptContext.recentSegments ?? []),
        ...chunkTranslations,
      ].slice(-12),
    }
  }
  return regions.map((region) => {
    const translatedText = translated.get(region.id)
    return translatedText
      ? {
          ...region,
          translatedText: normalizeTranslatedBubbleText(translatedText),
        }
      : region
  })
}

export async function testTranslationConnection(
  settings: ApiSettings,
  apiKey: string,
): Promise<void> {
  if (!apiKey.trim()) throw new Error('请先填写 API 密钥')
  const url = `${settings.baseUrl.replace(/\/+$/, '')}/chat/completions`
  const data = {
    model: settings.model,
    max_tokens: 8,
    temperature: 0,
    messages: [{ role: 'user', content: '只回复 OK' }],
    ...(isDeepSeekBaseUrl(settings.baseUrl)
      ? { thinking: { type: 'disabled' } }
      : {}),
  }
  const response = Capacitor.isNativePlatform()
    ? await CapacitorHttp.request({
        url,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        data,
      })
    : await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(data),
      })
  if (!(response.status >= 200 && response.status < 300)) {
    throw new Error(`模型接口返回 ${response.status}`)
  }
}

export function manualRegion(): MangaRegion {
  return {
    id: newId(),
    sourceText: '',
    translatedText: '',
    x: 0.3,
    y: 0.3,
    width: 0.4,
    height: 0.16,
    orientation: 'horizontal',
    fontSize: 22,
    lineHeight: 1.2,
    fontScale: 1,
    align: 'center',
    color: '#111111',
    backgroundColor: '#ffffff',
    rotation: 0,
    isLocked: false,
  }
}

function parseTranslationJson(
  raw: string,
): Array<{ id: string; text: string }> {
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('模型没有返回可解析的 JSON')
  const parsed = JSON.parse(raw.slice(start, end + 1)) as {
    translations?: Array<{ id?: string; text?: string }>
  }
  return (parsed.translations ?? []).filter(
    (item): item is { id: string; text: string } =>
      typeof item.id === 'string',
  )
}

async function translateChunk(
  chunk: MangaRegion[],
  context: TranslationPromptContext,
  settings: ApiSettings,
  apiKey: string,
  translated: Map<string, string>,
): Promise<void> {
  let pending = chunk
  for (let attempt = 0; attempt < 2 && pending.length > 0; attempt += 1) {
    const response = await requestTranslation(
      pending,
      context,
      settings,
      apiKey,
    )
    const finishReason = String(
      response.choices?.[0]?.finish_reason ?? '',
    )
    if (finishReason === 'length' || finishReason === 'max_tokens') {
      if (pending.length <= 1) {
        const parts = splitTextForTranslation(pending[0].sourceText)
        if (parts.length > 1) {
          const partRegions = parts.map((sourceText, index) => ({
            ...pending[0],
            id: `${pending[0].id}::part-${index}`,
            sourceText,
          }))
          await translateChunk(
            partRegions,
            context,
            settings,
            apiKey,
            translated,
          )
          const partTranslations = partRegions.map((region) =>
            translated.get(region.id),
          )
          const combined = partTranslations.filter(
            (text): text is string => Boolean(text),
          )
          if (combined.length === partRegions.length) {
            translated.set(
              pending[0].id,
              normalizeTranslatedBubbleText(combined.join('')),
            )
            for (const region of partRegions) translated.delete(region.id)
            return
          }
        }
        throw new Error(
          `单个文字区域仍超过模型输出长度（原文 ${pending[0].sourceText.length} 字符）`,
        )
      }
      const midpoint = Math.ceil(pending.length / 2)
      await translateChunk(
        pending.slice(0, midpoint),
        context,
        settings,
        apiKey,
        translated,
      )
      await translateChunk(
        pending.slice(midpoint),
        {
          ...context,
          previousContext: [
            context.previousContext,
            ...pending
              .slice(0, midpoint)
              .map((region) => region.sourceText),
          ]
            .filter(Boolean)
            .slice(-8)
            .join(' / '),
        },
        settings,
        apiKey,
        translated,
      )
      return
    }
    const parsed = parseTranslationJson(
      String(response.choices?.[0]?.message?.content ?? ''),
    )
    for (const item of parsed) {
      if (item.text.trim()) {
        translated.set(
          item.id,
          normalizeTranslatedBubbleText(item.text),
        )
      }
    }
    pending = pending.filter((region) => !translated.has(region.id))
  }
  if (pending.length > 0) {
    throw new Error(`模型漏掉 ${pending.length} 个文字区域的译文`)
  }
}

async function requestTranslation(
  pending: MangaRegion[],
  context: TranslationPromptContext | string,
  settings: ApiSettings,
  apiKey: string,
): Promise<{
  choices?: Array<{
    finish_reason?: string
    message?: { content?: string }
  }>
}> {
  const body = buildTranslationRequestBody(
    pending,
    context,
    settings,
  )
  const url = `${settings.baseUrl.replace(/\/+$/, '')}/chat/completions`
  const response = Capacitor.isNativePlatform()
    ? await CapacitorHttp.request({
        url,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        data: body,
      })
    : await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
      })
  if (!(response.status >= 200 && response.status < 300)) {
    throw new Error(`模型接口返回 ${response.status}`)
  }
  return 'data' in response ? response.data : await response.json()
}

export function isDeepSeekBaseUrl(baseUrl: string): boolean {
  try {
    const hostname = new URL(baseUrl.trim()).hostname.toLowerCase()
    return hostname === 'api.deepseek.com' || hostname.endsWith('.deepseek.com')
  } catch {
    return false
  }
}

export function translationOutputLimit(regions: MangaRegion[]): number {
  const estimated = Math.ceil(
    48 +
      regions.length * 22 +
      regions.reduce(
        (total, region) => total + region.sourceText.length * 1.15,
        0,
      ),
  )
  if (regions.length <= 1) {
    return Math.min(4096, Math.max(1200, Math.ceil(estimated * 1.2)))
  }
  return Math.min(1200, Math.max(360, Math.ceil(estimated * 1.2)))
}

export function buildTranslationRequestBody(
  pending: MangaRegion[],
  contextOrPrevious: TranslationPromptContext | string,
  settings: ApiSettings,
): Record<string, unknown> {
  const targetLanguage =
    settings.targetLanguage.trim() || '简体中文'
  const context: TranslationPromptContext =
    typeof contextOrPrevious === 'string'
      ? { previousContext: contextOrPrevious }
      : contextOrPrevious
  const glossary = context.glossary ?? []
  const sourceLanguage = detectTextLanguage(
    pending.map((region) => region.sourceText),
  )
  return {
    model: settings.model,
    temperature: 0,
    response_format: { type: 'json_object' },
    max_tokens: translationOutputLimit(pending),
    ...(isDeepSeekBaseUrl(settings.baseUrl)
      ? { thinking: { type: 'disabled' } }
      : {}),
    messages: [
      {
        role: 'system',
        content:
          `你是专业漫画本地化译者。将漫画原文翻译为${targetLanguage}。` +
          '只输出 JSON：{"translations":[{"id":"原 id","text":"目标语言译文"}]}。' +
          `text 字段必须使用${targetLanguage}，不得原样返回日文原文。` +
          'glossary 中的 source 或 aliases 出现时，target 是锁定译名，必须逐字使用，不得自行改写人名。' +
          'visualContext 是本地图像识别得到的场景、人物数量和表情提示，仅用于判断语气、称谓和代词指向，不得自行补写画面中不存在的事实。' +
          'workProfile 是整章题材、语气、人物关系和相似作品参考。只有 similarWorks 的 confidence 不低于 0.82 时，才可采用其中已经确立的中文专名；否则使用规范且稳定的音译。' +
          'sourceTags 是来源网站的官方作品标签，可辅助确定题材、人物关系、语气和专有名词；不得据此编造正文不存在的信息。' +
          `sourceLanguage 是本地识别的源语言语境：${sourceLanguageName(sourceLanguage)}。` +
          (sourceLanguage === 'japanese'
            ? '日文漫画字体可能把假名误识别成孤立拉丁字母。应依据周围日语语义还原对白，禁止引入原文中没有依据的英文字母或英文词；只有明确的外来语、缩写、数字或专名才可保留拉丁字符。'
            : '不要把字体形近字符误判成其他语言，也不要在译文中引入原文没有的语言内容。') +
          '同一段 sourceText 中的换行可能来自 OCR 分行或重复扫描。请按语义合并成自然对白，不要机械保留换行、碎片或重复短句；只有说话停顿或明确分段时才输出换行。' +
          '保留 id，不要输出解释。',
      },
      {
        role: 'user',
        content: JSON.stringify({
          targetLanguage,
          sourceLanguage,
          instructions: settings.translationInstructions,
          glossary: glossary.length > 0 ? glossary : undefined,
          chapterSummary: context.chapterSummary || undefined,
          recentTranslations:
            context.recentSegments && context.recentSegments.length > 0
              ? context.recentSegments
              : undefined,
          visualContext: context.visualContext,
          workProfile: context.workProfile,
          sourceTags:
            context.sourceTags && context.sourceTags.length > 0
              ? context.sourceTags
              : undefined,
          previousContext: context.previousContext || undefined,
          segments: pending.map((region) => ({
            id: region.id,
            sourceText: region.sourceText,
          })),
        }),
      },
    ],
  }
}

export function splitTextForTranslation(
  text: string,
  maximumCharacters = 180,
): string[] {
  if (text.length <= maximumCharacters) return [text]
  const pieces =
    text.match(/[^\n。！？!?]+[。！？!?]?|\n/g)?.filter(Boolean) ?? [text]
  const chunks: string[] = []
  let current = ''
  const pushCurrent = () => {
    if (current) chunks.push(current)
    current = ''
  }
  for (const piece of pieces) {
    if (piece.length > maximumCharacters) {
      pushCurrent()
      for (let index = 0; index < piece.length; index += maximumCharacters) {
        chunks.push(piece.slice(index, index + maximumCharacters))
      }
      continue
    }
    if (current.length + piece.length > maximumCharacters) pushCurrent()
    current += piece
  }
  pushCurrent()
  return chunks.length > 0 ? chunks : [text]
}

function chunkRegions(regions: MangaRegion[]): MangaRegion[][] {
  const chunks: MangaRegion[][] = []
  let current: MangaRegion[] = []
  let characters = 0
  for (const region of regions) {
    const estimated = region.sourceText.length + 40
    if (
      current.length > 0 &&
      (current.length >= 12 || characters + estimated > 1400)
    ) {
      chunks.push(current)
      current = []
      characters = 0
    }
    current.push(region)
    characters += estimated
  }
  if (current.length > 0) chunks.push(current)
  return chunks
}
