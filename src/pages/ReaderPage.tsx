import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { getChapterPages, getPage } from '../data/repository'
import type { MangaPage } from '../domain/types'
import { Icon } from '../components/Icon'
import { MobilePageStage } from '../components/MobilePageStage'

export function ReaderPage() {
  const { pageId = '' } = useParams()
  const navigate = useNavigate()
  const [page, setPage] = useState<MangaPage | null>(null)
  const [pages, setPages] = useState<MangaPage[]>([])
  const [view, setView] = useState<'original' | 'translated'>('translated')

  useEffect(() => {
    void (async () => {
      const current = await getPage(pageId)
      setPage(current)
      if (current) setPages(await getChapterPages(current.workId))
    })()
  }, [pageId])

  if (!page) {
    return (
      <div className="page">
        <section className="panel">正在加载页面…</section>
      </div>
    )
  }
  const index = pages.findIndex((item) => item.id === page.id)
  const previous = index > 0 ? pages[index - 1] : null
  const next = index >= 0 && index < pages.length - 1 ? pages[index + 1] : null
  const hasTranslations = page.regions.some((region) =>
    region.translatedText.trim(),
  )

  return (
    <div className="reader">
      <header className="subpage-header">
        <button type="button" onClick={() => navigate('/library')}>
          <Icon name="back" />
        </button>
        <div>
          <strong>第 {page.position} 页</strong>
          <small>
            {index + 1}/{pages.length}
          </small>
        </div>
        <Link to={`/editor/${page.id}`}>编辑</Link>
      </header>
      <div className="reader-actions">
        <button
          type="button"
          className={view === 'original' ? 'active' : ''}
          onClick={() => setView('original')}
        >
          原文
        </button>
        <button
          type="button"
          className={view === 'translated' ? 'active' : ''}
          onClick={() => setView('translated')}
        >
          译文
        </button>
      </div>
      {view === 'translated' && !hasTranslations && (
        <div className="notice notice--compact">
          本页尚未完成翻译。点击“编辑”后可重新执行翻译管线。
        </div>
      )}
      <div className="reader-canvas">
        <MobilePageStage page={page} view={view} />
      </div>
      <footer className="reader-pager">
        <button
          type="button"
          disabled={!previous}
          onClick={() => previous && navigate(`/reader/${previous.id}`)}
        >
          ← 上一页
        </button>
        <span>
          {index + 1} / {pages.length}
        </span>
        <button
          type="button"
          disabled={!next}
          onClick={() => next && navigate(`/reader/${next.id}`)}
        >
          下一页 →
        </button>
      </footer>
    </div>
  )
}
