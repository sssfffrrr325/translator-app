import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import type { BrowserCandidate, BrowserScanResult } from '../domain/types'
import {
  createWork,
  addPages,
  inspectImage,
} from '../data/repository'
import {
  DEFAULT_BROWSER_URL,
  loadLastBrowserUrl,
  saveLastBrowserUrl,
} from '../data/browserSettings'
import {
  fetchBrowserImage,
  openComicBrowser,
} from '../platform/comicBrowser'
import { Icon } from '../components/Icon'
import { useProcessing } from '../processing/ProcessingContext'

export function BrowserPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const shortMode = searchParams.get('mode') === 'short'
  const [url, setUrl] = useState(DEFAULT_BROWSER_URL)
  const [scan, setScan] = useState<BrowserScanResult | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [previews, setPreviews] = useState<Record<string, string>>({})
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const previewUrlsRef = useRef<string[]>([])
  const imageCacheRef = useRef(new Map<string, Blob>())
  const { startWork } = useProcessing()

  useEffect(
    () => () => {
      for (const previewUrl of previewUrlsRef.current) {
        URL.revokeObjectURL(previewUrl)
      }
    },
    [],
  )

  useEffect(() => {
    let active = true
    // oxlint-disable-next-line react/set-state-in-effect
    void loadLastBrowserUrl().then((storedUrl) => {
      if (active) setUrl(storedUrl)
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!scan) return
    let canceled = false
    void (async () => {
      for (const candidate of scan.candidates) {
        if (canceled) return
        try {
          const blob = await fetchBrowserImage(candidate.url, scan.pageUrl)
          imageCacheRef.current.set(candidate.id, blob)
          const previewUrl = URL.createObjectURL(blob)
          previewUrlsRef.current.push(previewUrl)
          if (!canceled) {
            setPreviews((current) => ({
              ...current,
              [candidate.id]: previewUrl,
            }))
          }
        } catch {
          // A candidate can still be selected; import will retry its download.
        }
      }
    })()
    return () => {
      canceled = true
    }
  }, [scan])

  const openBrowser = async () => {
    setBusy('browser')
    setNotice('')
    try {
      await saveLastBrowserUrl(url)
      const result = await openComicBrowser(url)
      setScan(result)
      setUrl(result.pageUrl)
      await saveLastBrowserUrl(result.pageUrl)
      setSelected(new Set(result.candidates.map((candidate) => candidate.id)))
      setTitle(result.pageTitle.replace(/\s*[-|｜].*$/, '').trim())
      setNotice(
        result.candidates.length
          ? `扫描完成，共 ${result.candidates.length} 张漫画图片。`
          : '扫描完成，但没有找到符合漫画尺寸的图片。',
      )
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy('')
    }
  }

  const allSelected =
    Boolean(scan?.candidates.length) &&
    scan!.candidates.every((candidate) => selected.has(candidate.id))

  const importSelected = async () => {
    if (!scan || selected.size === 0) return
    setBusy('import')
    setNotice('')
    try {
      const chosen = scan.candidates.filter((candidate) =>
        selected.has(candidate.id),
      )
      const work = await createWork(
        title || scan.pageTitle || '网页漫画',
        scan.tags,
        shortMode ? 'short' : 'work',
      )
      const inputs = []
      for (const [index, candidate] of chosen.entries()) {
        let blob = imageCacheRef.current.get(candidate.id)
        if (!blob) {
          blob = await fetchBrowserImage(candidate.url, scan.pageUrl)
          imageCacheRef.current.set(candidate.id, blob)
        }
        inputs.push({
          image: blob,
          title: `网页图片 ${index + 1}`,
          ...(await inspectImage(blob)),
          sourceUrl: candidate.url,
        })
      }
      const pages = await addPages(work.id, inputs)
      void startWork(work.id)
      setNotice(`已将 ${pages.length} 张图片分别导入为漫画页。`)
      navigate(shortMode ? '/short' : '/library')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="page browser-page">
      <header className="subpage-header">
        <button
          type="button"
          onClick={() => navigate(shortMode ? '/short' : '/import')}
        >
          <Icon name="back" />
        </button>
        <div>
          <strong>内置网页浏览器</strong>
          <small>
            {shortMode
              ? '扫描内容将作为同一短篇批次导入'
              : '保留登录状态与扫描顺序'}
          </small>
        </div>
        <span className="local-pill">Android</span>
      </header>

      <section className="panel">
        <label className="field">
          <span>起始网址</span>
          <input
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            onBlur={() => void saveLastBrowserUrl(url)}
          />
        </label>
        <button
          className="primary-button"
          type="button"
          disabled={busy === 'browser'}
          onClick={() => void openBrowser()}
        >
          {busy === 'browser' ? '正在打开…' : '打开内置浏览器并扫描'}
        </button>
        <p className="hint">
          浏览器使用 Android WebView 与桌面模式 UA，登录 Cookie
          会持久保存。Pixiv 作品页会通过数据接口读取完整页序。
        </p>
      </section>

      {notice && <div className="notice">{notice}</div>}

      {scan && scan.tags.length > 0 && (
        <div className="source-tag-list" aria-label="Pixiv 作品标签">
          <strong>作品标签</strong>
          <div>
            {scan.tags.map((tag) => (
              <span key={tag}>#{tag}</span>
            ))}
          </div>
          <small>标签会作为作品语境和术语分析的文字参考，不会发送图片。</small>
        </div>
      )}

      {scan && (
        <>
          <div className="selection-bar">
            <span>
              已选择 {selected.size}/{scan.candidates.length} 张
            </span>
            <button
              type="button"
              onClick={() =>
                setSelected(
                  allSelected
                    ? new Set()
                    : new Set(
                        scan.candidates.map((candidate) => candidate.id),
                      ),
                )
              }
            >
              {allSelected ? '取消全选' : '全选所有图片'}
            </button>
          </div>
          <div className="candidate-grid">
            {scan.candidates.map((candidate: BrowserCandidate, index) => (
              <label
                className={`candidate-card ${
                  selected.has(candidate.id) ? 'selected' : ''
                }`}
                key={candidate.id}
              >
                <input
                  type="checkbox"
                  checked={selected.has(candidate.id)}
                  onChange={(event) =>
                    setSelected((current) => {
                      const next = new Set(current)
                      if (event.target.checked) next.add(candidate.id)
                      else next.delete(candidate.id)
                      return next
                    })
                  }
                />
                <span className="candidate-thumb">
                  {previews[candidate.id] ? (
                    <img src={previews[candidate.id]} alt="" />
                  ) : (
                    <small>正在读取预览…</small>
                  )}
                </span>
                <small>
                  图片 {index + 1} · {candidate.width} × {candidate.height}
                  {candidate.pageIndex !== undefined
                    ? ` · 作品页 ${candidate.pageIndex + 1}`
                    : ''}
                </small>
              </label>
            ))}
          </div>
          <section className="panel">
            <label className="field">
              <span>作品名称</span>
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <button
              className="primary-button"
              type="button"
              disabled={busy === 'import' || selected.size === 0}
              onClick={() => void importSelected()}
            >
              {busy === 'import'
                ? '正在导入…'
                : shortMode
                  ? `导入为同一短篇（${selected.size} 张）`
                  : `导入勾选图片（${selected.size} 张）`}
            </button>
          </section>
        </>
      )}
    </div>
  )
}
