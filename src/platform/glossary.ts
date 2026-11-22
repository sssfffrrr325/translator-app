import { Capacitor, CapacitorHttp } from '@capacitor/core'
import type {
  ApiSettings,
  GlossaryCategory,
  GlossaryEntry,
  MangaPage,
  SimilarWorkReference,
  WorkProfile,
} from '../domain/types'
import { newId } from '../data/repository'
import {
  detectTextLanguage,
  sourceLanguageName,
} from '../processing/languageContext'

interface GlossarySource {
  page: number
  sourceText: string
}

interface DiscoveredGlossaryTerm {
  source: string
  target: string
  aliases?: string[]
  category?: GlossaryCategory
  gender?: GlossaryEntry['gender']
  note?: string
}

export interface GlossaryDiscoveryResult {
  terms: GlossaryEntry[]
  profile: WorkProfile
}

interface DiscoveredWorkProfile {
  genres?: unknown[]
  setting?: unknown
  tone?: unknown
  characterRelationships?: unknown[]
  similarWorks?: Array<{
    title?: unknown
    reason?: unknown
    confidence?: unknown
  }>
}

function isDeepSeekBaseUrl(baseUrl: string): boolean {
  try {
    const hostname = new URL(baseUrl.trim()).hostname.toLowerCase()
    return hostname === 'api.deepseek.com' || hostname.endsWith('.deepseek.com')
  } catch {
    return false
  }
}

function normalizeSearch(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase()
}

function validCategory(value: unknown): GlossaryCategory {
  return ['character', 'place', 'organization', 'term'].includes(
    String(value),
  )
    ? (value as GlossaryCategory)
    : 'term'
}

function sanitizeEntry(
  term: DiscoveredGlossaryTerm,
): GlossaryEntry | null {
  const source = String(term.source ?? '').trim()
  const target = String(term.target ?? '').trim()
  if (!source || !target || source.length > 40 || target.length > 40) {
    return null
  }
  return {
    id: newId(),
    source,
    target,
    aliases: Array.isArray(term.aliases)
      ? term.aliases
          .map((alias) => String(alias).trim())
          .filter(Boolean)
          .slice(0, 8)
      : [],
    category: validCategory(term.category),
    gender:
      term.gender === 'male' ||
      term.gender === 'female' ||
      term.gender === 'unknown'
        ? term.gender
        : 'unknown',
    note: String(term.note ?? '').trim().slice(0, 160),
    locked: false,
  }
}

export function mergeGlossaryEntries(
  existing: GlossaryEntry[],
  discovered: GlossaryEntry[],
): GlossaryEntry[] {
  const merged = new Map<string, GlossaryEntry>()
  for (const entry of existing) {
    if (entry.source.trim() && entry.target.trim()) {
      merged.set(normalizeSearch(entry.source), {
        ...entry,
        aliases: entry.aliases ?? [],
        note: entry.note ?? '',
      })
    }
  }
  for (const entry of discovered) {
    const key = normalizeSearch(entry.source)
    if (!merged.has(key)) merged.set(key, entry)
  }
  return Array.from(merged.values())
}

export function selectRelevantGlossary(
  glossary: GlossaryEntry[],
  sourceTexts: string[],
  maximumEntries = 40,
): GlossaryEntry[] {
  const source = normalizeSearch(sourceTexts.join('\n'))
  const matched: GlossaryEntry[] = []
  const fallbackCharacters: GlossaryEntry[] = []
  for (const entry of glossary) {
    if (!entry.source.trim() || !entry.target.trim()) continue
    const names = [entry.source, ...(entry.aliases ?? [])]
    const matches = names.some((name) =>
      source.includes(normalizeSearch(name)),
    )
    if (matches) matched.push(entry)
    else if (entry.category === 'character' && entry.locked) {
      fallbackCharacters.push(entry)
    }
  }
  return [...matched, ...fallbackCharacters].slice(0, maximumEntries)
}

export function buildGlossaryDiscoveryBody(
  sources: GlossarySource[],
  settings: ApiSettings,
  visualHints: string[] = [],
  sourceTags: string[] = [],
): Record<string, unknown> {
  const sourceLanguage = detectTextLanguage(
    sources.map((source) => source.sourceText),
  )
  return {
    model: settings.model,
    temperature: 0,
    response_format: { type: 'json_object' },
    max_tokens: 1600,
    ...(isDeepSeekBaseUrl(settings.baseUrl)
      ? { thinking: { type: 'disabled' } }
      : {}),
    messages: [
      {
        role: 'system',
        content:
          '你是漫画本地化编辑与作品语境分析员。先分析整章文本的题材、场景、语气和人物关系，再找出需要全作品统一译法的人名、地名、组织名和专有名词。' +
          `输出 JSON：{"workProfile":{"genres":[],"setting":"","tone":"","characterRelationships":[],"similarWorks":[{"title":"","reason":"","confidence":0.0}]},"terms":[{"source":"原文","target":"${settings.targetLanguage || '简体中文'}固定译名","aliases":[],"category":"character|place|organization|term","gender":"male|female|unknown","note":"关系或身份"}]}。` +
          '仅当作品特征与某部知名 ACG 作品高度吻合且置信度不低于 0.82 时，才可参考该作品已有中文译名；不能仅凭相似氛围宣称是同一作品。高置信参考时人物名优先采用已确立的中文译法，否则采用稳定、自然且适合角色身份的规范音译。' +
          'sourceTags 是来源网站提供的作品标签，可作为题材、关系、氛围和既有译名的高优先级参考，但不得把标签中未出现在正文的内容强行写入译文。' +
          `sourceLanguage 是本地识别的源语言语境：${sourceLanguageName(sourceLanguage)}。日文漫画中的孤立拉丁字符可能是字体形近造成的 OCR 误读，不应据此提取英文术语或改写日语称谓。` +
          '只提取明确出现且值得统一的术语；普通动词、语气词和完整句子不要提取。source 必须逐字来自输入。',
      },
      {
        role: 'user',
        content: JSON.stringify({
          targetLanguage: settings.targetLanguage,
          sourceLanguage,
          instructions: settings.translationInstructions,
          visualHints,
          sourceTags,
          segments: sources,
        }),
      },
    ],
  }
}

export function parseDiscoveredGlossary(
  raw: string,
): GlossaryEntry[] {
  return parseGlossaryDiscoveryResponse(raw).terms
}

export function parseGlossaryDiscoveryResponse(
  raw: string,
): GlossaryDiscoveryResult {
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start < 0 || end <= start) {
    throw new Error('术语分析没有返回可解析的 JSON')
  }
  const parsed = JSON.parse(raw.slice(start, end + 1)) as {
    terms?: DiscoveredGlossaryTerm[]
    workProfile?: DiscoveredWorkProfile
  }
  const terms = (parsed.terms ?? [])
    .map(sanitizeEntry)
    .filter((entry): entry is GlossaryEntry => Boolean(entry))
  return {
    terms,
    profile: sanitizeWorkProfile(parsed.workProfile),
  }
}

function stringList(value: unknown[] | undefined, maximum: number): string[] {
  return Array.isArray(value)
    ? value
        .map((item) => String(item).trim())
        .filter(Boolean)
        .slice(0, maximum)
    : []
}

function sanitizeSimilarWorks(
  values: DiscoveredWorkProfile['similarWorks'],
): SimilarWorkReference[] {
  if (!Array.isArray(values)) return []
  return values
    .map((item) => {
      const confidence = Number(item.confidence)
      return {
        title: String(item.title ?? '').trim(),
        reason: String(item.reason ?? '').trim().slice(0, 160),
        confidence: Number.isFinite(confidence)
          ? Math.max(0, Math.min(1, confidence))
          : 0,
      }
    })
    .filter(
      (item) => item.title && item.confidence >= 0.5,
    )
    .sort((left, right) => right.confidence - left.confidence)
    .slice(0, 5)
}

function sanitizeWorkProfile(
  profile: DiscoveredWorkProfile | undefined,
): WorkProfile {
  return {
    genres: stringList(profile?.genres, 6),
    setting: String(profile?.setting ?? '').trim().slice(0, 240),
    tone: String(profile?.tone ?? '').trim().slice(0, 240),
    characterRelationships: stringList(
      profile?.characterRelationships,
      10,
    ),
    similarWorks: sanitizeSimilarWorks(profile?.similarWorks),
    updatedAt: new Date().toISOString(),
  }
}

export function mergeWorkProfiles(
  profiles: WorkProfile[],
): WorkProfile {
  const latest = profiles[profiles.length - 1]
  const similar = new Map<string, SimilarWorkReference>()
  for (const profile of profiles) {
    for (const item of profile.similarWorks) {
      const key = normalizeSearch(item.title)
      if (!similar.has(key) || similar.get(key)!.confidence < item.confidence) {
        similar.set(key, item)
      }
    }
  }
  return {
    genres: Array.from(
      new Set(profiles.flatMap((profile) => profile.genres)),
    ).slice(0, 6),
    setting: latest?.setting ?? '',
    tone: latest?.tone ?? '',
    characterRelationships: Array.from(
      new Set(
        profiles.flatMap((profile) => profile.characterRelationships),
      ),
    ).slice(0, 10),
    similarWorks: Array.from(similar.values())
      .sort((left, right) => right.confidence - left.confidence)
      .slice(0, 5),
    updatedAt: new Date().toISOString(),
  }
}

function buildSourceSegments(pages: Array<
  Pick<MangaPage, 'position' | 'regions'>
>): GlossarySource[] {
  const unique = new Set<string>()
  const segments: GlossarySource[] = []
  for (const page of pages) {
    for (const region of page.regions) {
      const sourceText = region.sourceText.trim()
      if (!sourceText || unique.has(sourceText)) continue
      unique.add(sourceText)
      segments.push({ page: page.position, sourceText })
    }
  }
  return segments
}

function chunkSources(
  sources: GlossarySource[],
  maximumCharacters = 7000,
): GlossarySource[][] {
  const chunks: GlossarySource[][] = []
  let current: GlossarySource[] = []
  let characters = 0
  for (const source of sources) {
    if (
      current.length > 0 &&
      characters + source.sourceText.length > maximumCharacters
    ) {
      chunks.push(current)
      current = []
      characters = 0
    }
    current.push(source)
    characters += source.sourceText.length
  }
  if (current.length > 0) chunks.push(current)
  return chunks
}

export async function discoverGlossaryFromPages(
  pages: Array<Pick<MangaPage, 'position' | 'regions' | 'visualContext'>>,
  settings: ApiSettings,
  apiKey: string,
  sourceTags: string[] = [],
): Promise<GlossaryDiscoveryResult> {
  if (!apiKey.trim()) {
    return { terms: [], profile: sanitizeWorkProfile(undefined) }
  }
  const sources = buildSourceSegments(pages)
  if (sources.length === 0) {
    return { terms: [], profile: sanitizeWorkProfile(undefined) }
  }
  const discovered: GlossaryEntry[] = []
  const profiles: WorkProfile[] = []
  const visualHints = Array.from(
    new Set(
      pages.flatMap(
        (page) => page.visualContext?.sceneHints ?? [],
      ),
    ),
  ).slice(0, 12)
  const url = `${settings.baseUrl.replace(/\/+$/, '')}/chat/completions`
  for (const chunk of chunkSources(sources)) {
    const body = buildGlossaryDiscoveryBody(
      chunk,
      settings,
      visualHints,
      sourceTags,
    )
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
      throw new Error(`术语分析接口返回 ${response.status}`)
    }
    const data =
      'data' in response ? response.data : await response.json()
    const content = String(
      data?.choices?.[0]?.message?.content ?? '',
    )
    const parsed = parseGlossaryDiscoveryResponse(content)
    discovered.push(...parsed.terms)
    profiles.push(parsed.profile)
  }
  return {
    terms: mergeGlossaryEntries([], discovered),
    profile: mergeWorkProfiles(profiles),
  }
}
