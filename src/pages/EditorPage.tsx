import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { loadApiSettings } from '../data/database'
import {
  getPage,
  getTranslationContext,
  observePage,
  saveWorkGlossary,
  saveWorkProfile,
  saveWorkTranslationMemory,
  updatePageRegions,
  updatePageVisualContext,
} from '../data/repository'
import type { ApiSettings, MangaPage, MangaRegion } from '../domain/types'
import { analyzeImage, analyzeVisualContext } from '../platform/localOcr'
import {
  discoverGlossaryFromPages,
  mergeGlossaryEntries,
} from '../platform/glossary'
import { loadSecureApiKey } from '../platform/secureStorage'
import { manualRegion, translateRegions } from '../platform/translation'
import { toMangaRegions } from '../processing/autoPipeline'
import { sourceLanguageName } from '../processing/languageContext'
import { Icon } from '../components/Icon'
import { MobilePageStage } from '../components/MobilePageStage'
import { useProcessing } from '../processing/ProcessingContext'

export function EditorPage() {
  const { pageId = '' } = useParams()
  const navigate = useNavigate()
  const stageRef = useRef<HTMLDivElement>(null)
  const pageRef = useRef<MangaPage | null>(null)
  const [page, setPage] = useState<MangaPage | null>(null)
  const [selectedId, setSelectedId] = useState('')
  const [addMode, setAddMode] = useState(false)
  const [view, setView] = useState<'original' | 'translated'>('translated')
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [settings, setSettings] = useState<ApiSettings | null>(null)
  const [apiKey, setApiKey] = useState('')
  const [savedAt, setSavedAt] = useState('')
  const [localEditVersion, setLocalEditVersion] = useState(0)
  const { progress, runExclusive } = useProcessing()

  useEffect(() => {
    void (async () => {
      setPage(await getPage(pageId))
      setSettings(await loadApiSettings())
      setApiKey(await loadSecureApiKey())
    })()
  }, [pageId])

  useEffect(() => {
    const subscription = observePage(pageId).subscribe({
      next: (latest) => {
        if (latest) {
          setPage((current) =>
            current && current.updatedAt === latest.updatedAt
              ? current
              : latest,
          )
        }
      },
    })
    return () => subscription.unsubscribe()
  }, [pageId])

  useEffect(() => {
    pageRef.current = page
  }, [page])

  useEffect(() => {
    const current = pageRef.current
    if (!current || localEditVersion === 0) return
    const timer = window.setTimeout(() => {
      void updatePageRegions(current.id, current.regions).then(() =>
        setSavedAt(
          new Intl.DateTimeFormat('zh-CN', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }).format(new Date()),
        ),
      )
    }, 450)
    return () => window.clearTimeout(timer)
  }, [localEditVersion])

  const selected = page?.regions.find((region) => region.id === selectedId)

  const updateSelected = (patch: Partial<MangaRegion>) => {
    if (!page || !selectedId) return
    const resolvedPatch =
      patch.sourceText?.trim()
        ? { ...patch, needsReview: false, reviewReason: undefined }
        : patch
    setPage({
      ...page,
      regions: page.regions.map((region) =>
        region.id === selectedId ? { ...region, ...resolvedPatch } : region,
      ),
    })
    setLocalEditVersion((version) => version + 1)
  }

  const addRegion = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!page || !addMode || !stageRef.current) return
    const rect = stageRef.current.getBoundingClientRect()
    const x = Math.min(0.75, Math.max(0.02, (event.clientX - rect.left) / rect.width))
    const y = Math.min(0.78, Math.max(0.02, (event.clientY - rect.top) / rect.height))
    const region = { ...manualRegion(), x, y }
    setPage({ ...page, regions: [...page.regions, region] })
    setSelectedId(region.id)
    setAddMode(false)
    setLocalEditVersion((version) => version + 1)
  }

  const runLocalOcr = async () => {
    if (!page) return
    setBusy('ocr')
    setNotice('')
    try {
      const result = await analyzeImage(page.image, page.width, page.height)
      const regions = toMangaRegions(result, page)
      setPage({
        ...page,
        regions,
        visualContext: result.visualContext,
      })
      if (result.visualContext) {
        await updatePageVisualContext(page.id, result.visualContext)
      }
      setLocalEditVersion((version) => version + 1)
      const visualHint =
        result.visualContext?.sceneHints.slice(0, 2).join('；') ?? ''
      const languageHint = result.sourceLanguage
        ? `语言语境：${sourceLanguageName(result.sourceLanguage)}`
        : ''
      setNotice(
        `本地 ${result.engine} 已完成，识别到 ${regions.length} 个文字区域。` +
          (languageHint ? ` ${languageHint}。` : '') +
          (visualHint ? ` 视觉语境：${visualHint}` : ''),
      )
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy('')
    }
  }

  const runTranslation = async () => {
    if (!page || !settings) return
    setBusy('translate')
    setNotice('')
    try {
      await runExclusive(page.workId, async () => {
        const context = await getTranslationContext(page.workId)
        const visualContext =
          page.visualContext ??
          (await analyzeVisualContext(page.image, page.width, page.height))
        if (visualContext !== page.visualContext) {
          await updatePageVisualContext(page.id, visualContext)
          setPage({ ...page, visualContext })
        }
        let glossary = context.glossary
        let workProfile = context.workProfile
        try {
          const discovered = await discoverGlossaryFromPages(
            [page],
            settings,
            apiKey,
            context.sourceTags,
          )
          if (discovered.terms.length > 0) {
            glossary = mergeGlossaryEntries(glossary, discovered.terms)
            await saveWorkGlossary(page.workId, glossary)
          }
          if (
            discovered.profile.genres.length > 0 ||
            discovered.profile.similarWorks.length > 0 ||
            discovered.profile.characterRelationships.length > 0
          ) {
            workProfile = discovered.profile
            await saveWorkProfile(page.workId, workProfile)
          }
        } catch {
          // Continue with the existing glossary if discovery is unavailable.
        }
        const translatedRegions = await translateRegions(
          page.regions,
          settings,
          apiKey,
          {
            glossary,
            memory: context.memory,
            visualContext,
            workProfile,
            sourceTags: context.sourceTags,
          },
        )
        const memory = {
          chapterSummary: context.memory.chapterSummary,
          recentSegments: [
            ...context.memory.recentSegments,
            ...translatedRegions
              .filter((region) => region.translatedText.trim())
              .map((region) => ({
                sourceText: region.sourceText,
                translatedText: region.translatedText,
              })),
          ].slice(-12),
          updatedAt: new Date().toISOString(),
        }
        await saveWorkTranslationMemory(page.workId, memory)
        setPage({
          ...page,
          visualContext,
          regions: translatedRegions,
          status: 'COMPLETED',
        })
        setLocalEditVersion((version) => version + 1)
        setNotice('翻译完成，结果已自动保存。')
      })
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy('')
    }
  }

  if (!page) {
    return (
      <div className="page">
        <section className="panel">正在加载页面…</section>
      </div>
    )
  }

  return (
    <div className="editor">
      <header className="subpage-header">
        <button type="button" onClick={() => navigate(-1)}>
          <Icon name="back" />
        </button>
        <div>
          <strong>第 {page.position} 页</strong>
          <small>{savedAt ? `已保存 ${savedAt}` : '自动保存已开启'}</small>
        </div>
        <button type="button" onClick={() => setView(view === 'original' ? 'translated' : 'original')}>
          {view === 'original' ? '原文' : '译文'}
        </button>
      </header>

      {notice && <div className="notice notice--compact">{notice}</div>}

      {page.visualContext && (
        <div className="visual-context-strip">
          <strong>本地视觉语境</strong>
          <span>
            {page.visualContext.sceneHints.length > 0
              ? page.visualContext.sceneHints.join(' · ')
              : page.visualContext.labels
                  .slice(0, 4)
                  .map((label) => label.text)
                  .join(' · ')}
          </span>
          <small>识别在手机本地完成，仅将文字提示交给翻译模型。</small>
        </div>
      )}

      <div className="editor-toolbar">
        <button type="button" onClick={runLocalOcr} disabled={Boolean(busy)}>
          {busy === 'ocr' ? '识别中…' : '本地识别'}
        </button>
        <button
          type="button"
          className={addMode ? 'active' : ''}
          onClick={() => setAddMode((value) => !value)}
        >
          {addMode ? '点击图片放置文字框' : '添加文字框'}
        </button>
        <button
          type="button"
          onClick={runTranslation}
          disabled={
            Boolean(busy) ||
            Boolean(progress?.active && progress.workId === page.workId)
          }
        >
          {busy === 'translate' ? '翻译中…' : '翻译本页'}
        </button>
      </div>

      <div className="editor-canvas" onPointerDown={addRegion}>
        <MobilePageStage
          ref={stageRef}
          page={page}
          view={view}
          interactive
          showSourceText
          selectedId={selectedId}
          onSelectRegion={setSelectedId}
        />
      </div>

      <section className="editor-sheet">
        {selected ? (
          <>
            <div className="panel-heading">
              <div>
                <h2>文字属性</h2>
                <p>修改后约半秒自动保存</p>
              </div>
              <button
                className="text-button text-button--danger"
                type="button"
                onClick={() => {
                  setPage({
                    ...page,
                    regions: page.regions.filter(
                      (region) => region.id !== selected.id,
                    ),
                  })
                  setSelectedId('')
                  setLocalEditVersion((version) => version + 1)
                }}
              >
                删除
              </button>
            </div>
            <label className="field">
              <span>原文</span>
              <textarea
                rows={2}
                value={selected.sourceText}
                onChange={(event) =>
                  updateSelected({ sourceText: event.target.value })
                }
              />
            </label>
            <label className="field">
              <span>译文</span>
              <textarea
                rows={2}
                value={selected.translatedText}
                onChange={(event) =>
                  updateSelected({ translatedText: event.target.value })
                }
              />
            </label>
            <div className="form-grid">
              <label className="field">
                <span>字号倍率 %</span>
                <input
                  type="number"
                  min={50}
                  max={150}
                  value={Math.round((selected.fontScale ?? 1) * 100)}
                  onChange={(event) =>
                    updateSelected({
                      fontScale: Number(event.target.value) / 100,
                    })
                  }
                />
              </label>
              <label className="field">
                <span>排版方向</span>
                <select
                  value={selected.orientation}
                  onChange={(event) =>
                    updateSelected({
                      orientation: event.target.value as
                        | 'horizontal'
                        | 'vertical',
                    })
                  }
                >
                  <option value="horizontal">横排</option>
                  <option value="vertical">竖排</option>
                </select>
              </label>
              <label className="field">
                <span>旋转</span>
                <input
                  type="range"
                  min={-45}
                  max={45}
                  value={selected.rotation}
                  onChange={(event) =>
                    updateSelected({ rotation: Number(event.target.value) })
                  }
                />
              </label>
              <label className="field">
                <span>文字颜色</span>
                <input
                  type="color"
                  value={selected.color}
                  onChange={(event) =>
                    updateSelected({ color: event.target.value })
                  }
                />
              </label>
              <label className="field">
                <span>蒙版颜色</span>
                <input
                  type="color"
                  value={selected.backgroundColor}
                  onChange={(event) =>
                    updateSelected({ backgroundColor: event.target.value })
                  }
                />
              </label>
            </div>
          </>
        ) : (
          <p className="muted">
            点击页面上的文字框进行编辑，或使用“添加文字框”补选区。
          </p>
        )}
      </section>
    </div>
  )
}
