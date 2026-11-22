import { liveQuery, type Observable } from 'dexie'
import { mobileDb } from './database'
import type {
  GlossaryEntry,
  MangaPage,
  MangaRegion,
  MangaWork,
  MangaWorkKind,
  PageVisualContext,
  TranslationContext,
  TranslationMemory,
  WorkProfile,
  WorkWithPages,
} from '../domain/types'

export type { WorkWithPages } from '../domain/types'

export const emptyTranslationMemory: TranslationMemory = {
  chapterSummary: '',
  recentSegments: [],
  updatedAt: '',
}

export const emptyWorkProfile: WorkProfile = {
  genres: [],
  setting: '',
  tone: '',
  characterRelationships: [],
  similarWorks: [],
  updatedAt: '',
}

export function normalizeTranslationMemory(
  memory?: TranslationMemory,
): TranslationMemory {
  return {
    chapterSummary: memory?.chapterSummary ?? '',
    recentSegments: memory?.recentSegments ?? [],
    updatedAt: memory?.updatedAt ?? '',
  }
}

function normalizeWork(work: MangaWork): MangaWork {
  return {
    ...work,
    kind: work.kind ?? 'work',
    sourceTags: work.sourceTags ?? [],
    glossary: work.glossary ?? [],
    translationMemory: normalizeTranslationMemory(work.translationMemory),
    workProfile: work.workProfile ?? emptyWorkProfile,
  }
}

export function newId(): string {
  return crypto.randomUUID()
}

export async function inspectImage(
  image: Blob,
): Promise<{ width: number; height: number }> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(image)
    const size = { width: bitmap.width, height: bitmap.height }
    bitmap.close()
    return size
  }
  const url = URL.createObjectURL(image)
  try {
    return await new Promise((resolve, reject) => {
      const element = new Image()
      element.onload = () =>
        resolve({
          width: element.naturalWidth,
          height: element.naturalHeight,
        })
      element.onerror = () => reject(new Error('无法读取图片尺寸'))
      element.src = url
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function listWorks(
  kind?: MangaWorkKind,
): Promise<WorkWithPages[]> {
  const [works, pages] = await Promise.all([
    mobileDb.works.orderBy('updatedAt').reverse().toArray(),
    mobileDb.pages.toArray(),
  ])
  return works
    .filter((work) => kind === undefined || (work.kind ?? 'work') === kind)
    .map((work) => ({
      ...normalizeWork(work),
      pages: pages
        .filter((page) => page.workId === work.id)
        .sort((left, right) => left.position - right.position),
    }))
}

export function observeWorks(
  kind?: MangaWorkKind,
): Observable<WorkWithPages[]> {
  return liveQuery(() => listWorks(kind))
}

export async function createWork(
  title: string,
  sourceTags: string[] = [],
  kind: MangaWorkKind = 'work',
): Promise<MangaWork> {
  const now = new Date().toISOString()
  const work = {
    id: newId(),
    title: title.trim() || '未命名作品',
    kind,
    sourceTags: Array.from(
      new Set(sourceTags.map((tag) => tag.trim()).filter(Boolean)),
    ),
    glossary: [],
    translationMemory: emptyTranslationMemory,
    workProfile: emptyWorkProfile,
    createdAt: now,
    updatedAt: now,
  }
  await mobileDb.works.add(work)
  return work
}

export async function addPages(
  workId: string,
  inputs: Array<{
    image: Blob
    title: string
    width: number
    height: number
    sourceUrl?: string
  }>,
): Promise<MangaPage[]> {
  const existing = await mobileDb.pages
    .where('workId')
    .equals(workId)
    .toArray()
  let position = existing.reduce(
    (maximum, page) => Math.max(maximum, page.position),
    0,
  )
  const now = new Date().toISOString()
  const pages: MangaPage[] = inputs.map((input) => {
    position += 1
    return {
      id: newId(),
      workId,
      title: input.title,
      position,
      image: input.image,
      width: input.width,
      height: input.height,
      status: 'PENDING',
      regions: [],
      sourceUrl: input.sourceUrl,
      createdAt: now,
      updatedAt: now,
    }
  })
  await mobileDb.pages.bulkAdd(pages)
  await mobileDb.works.update(workId, { updatedAt: now })
  return pages
}

export async function importFiles(
  workTitle: string,
  files: File[],
  kind: MangaWorkKind = 'work',
): Promise<MangaWork> {
  const work = await createWork(workTitle, [], kind)
  const inspected = await Promise.all(
    files.map(async (file) => ({
      image: file,
      title: file.name.replace(/\.[^.]+$/, ''),
      ...(await inspectImage(file)),
    })),
  )
  await addPages(work.id, inspected)
  return work
}

export async function getWork(workId: string): Promise<WorkWithPages | null> {
  const work = await mobileDb.works.get(workId)
  if (!work) return null
  const pages = await mobileDb.pages
    .where('workId')
    .equals(workId)
    .toArray()
  return {
    ...normalizeWork(work),
    pages: pages.sort((left, right) => left.position - right.position),
  }
}

export async function getTranslationContext(
  workId: string,
): Promise<TranslationContext> {
  const work = await mobileDb.works.get(workId)
  return {
    sourceTags: work?.sourceTags ?? [],
    glossary: work?.glossary ?? [],
    memory: normalizeTranslationMemory(work?.translationMemory),
    workProfile: work?.workProfile ?? emptyWorkProfile,
  }
}

export async function saveWorkGlossary(
  workId: string,
  glossary: GlossaryEntry[],
): Promise<void> {
  await mobileDb.works.update(workId, {
    glossary,
    updatedAt: new Date().toISOString(),
  })
}

export async function saveWorkGlossaryAndSync(
  workId: string,
  glossary: GlossaryEntry[],
): Promise<{ updatedPages: number; updatedRegions: number }> {
  return mobileDb.transaction(
    'rw',
    mobileDb.works,
    mobileDb.pages,
    async () => {
      const work = await mobileDb.works.get(workId)
      const previous = work?.glossary ?? []
      const replacements = glossary.flatMap((entry) => {
        const old = previous.find(
          (candidate) =>
            normalizeTerm(candidate.source) === normalizeTerm(entry.source),
        )
        return old &&
          old.target.trim() &&
          old.target.trim() !== entry.target.trim()
          ? [
              {
                from: old.target.trim(),
                to: entry.target.trim(),
                source: entry.source,
                aliases: entry.aliases ?? [],
              },
            ]
          : []
      })
      let updatedPages = 0
      let updatedRegions = 0
      if (replacements.length > 0) {
        const pages = await mobileDb.pages
          .where('workId')
          .equals(workId)
          .toArray()
        const updated = pages.map((page) => {
          let pageChanged = false
          const regions = page.regions.map((region) => {
            const sourceText = normalizeTerm(region.sourceText)
            let translatedText = region.translatedText
            for (const replacement of replacements) {
              const names = [replacement.source, ...replacement.aliases]
              const sourceMatches = names.some((name) =>
                sourceText.includes(normalizeTerm(name)),
              )
              if (
                (sourceMatches || translatedText.includes(replacement.from)) &&
                translatedText.includes(replacement.from)
              ) {
                translatedText = translatedText
                  .split(replacement.from)
                  .join(replacement.to)
              }
            }
            if (translatedText !== region.translatedText) {
              pageChanged = true
              updatedRegions += 1
              return { ...region, translatedText }
            }
            return region
          })
          if (!pageChanged) return page
          updatedPages += 1
          return {
            ...page,
            regions,
            updatedAt: new Date().toISOString(),
          }
        })
        if (updatedPages > 0) {
          await mobileDb.pages.bulkPut(updated)
        }
      }
      await mobileDb.works.update(workId, {
        glossary,
        updatedAt: new Date().toISOString(),
      })
      return { updatedPages, updatedRegions }
    },
  )
}

function normalizeTerm(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, '')
}

export async function saveWorkTranslationMemory(
  workId: string,
  memory: TranslationMemory,
): Promise<void> {
  await mobileDb.works.update(workId, {
    translationMemory: memory,
    updatedAt: new Date().toISOString(),
  })
}

export async function saveWorkProfile(
  workId: string,
  workProfile: WorkProfile,
): Promise<void> {
  await mobileDb.works.update(workId, {
    workProfile,
    updatedAt: new Date().toISOString(),
  })
}

export async function getPage(pageId: string): Promise<MangaPage | null> {
  return (await mobileDb.pages.get(pageId)) ?? null
}

export function observePage(pageId: string): Observable<MangaPage | null> {
  return liveQuery(() => getPage(pageId))
}

export async function getChapterPages(
  workId: string,
): Promise<MangaPage[]> {
  const pages = await mobileDb.pages.where('workId').equals(workId).toArray()
  return pages.sort((left, right) => left.position - right.position)
}

export async function updatePageRegions(
  pageId: string,
  regions: MangaRegion[],
  status: MangaPage['status'] = regions.some((region) =>
    region.translatedText.trim(),
  )
    ? 'COMPLETED'
    : 'PENDING',
): Promise<void> {
  await mobileDb.pages.update(pageId, {
    regions,
    updatedAt: new Date().toISOString(),
    status,
    error: status === 'FAILED' ? undefined : null,
  })
}

export async function updatePageVisualContext(
  pageId: string,
  visualContext: PageVisualContext,
): Promise<void> {
  await mobileDb.pages.update(pageId, {
    visualContext,
    updatedAt: new Date().toISOString(),
  })
}

export async function updatePageStatus(
  pageId: string,
  status: MangaPage['status'],
  error: string | null = null,
): Promise<void> {
  await mobileDb.pages.update(pageId, {
    status,
    error,
    updatedAt: new Date().toISOString(),
  })
}

export async function deletePage(pageId: string): Promise<void> {
  await mobileDb.transaction('rw', mobileDb.works, mobileDb.pages, async () => {
    const page = await mobileDb.pages.get(pageId)
    if (!page) return
    await mobileDb.pages.delete(pageId)
    const remaining = await mobileDb.pages
      .where('workId')
      .equals(page.workId)
      .toArray()
    const now = new Date().toISOString()
    remaining.sort((left, right) => left.position - right.position)
    await mobileDb.pages.bulkPut(
      remaining.map((item, index) => ({
        ...item,
        position: index + 1,
        updatedAt: now,
      })),
    )
    await mobileDb.works.update(page.workId, { updatedAt: now })
  })
}

export async function deleteWork(workId: string): Promise<void> {
  await mobileDb.transaction('rw', mobileDb.works, mobileDb.pages, async () => {
    await mobileDb.pages.where('workId').equals(workId).delete()
    await mobileDb.works.delete(workId)
  })
}
