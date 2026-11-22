import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  deleteWork,
  listWorks,
  observeWorks,
  type WorkWithPages,
} from '../data/repository'
import { LocalImage } from '../components/LocalImage'
import { useProcessing } from '../processing/ProcessingContext'

export function LibraryPage() {
  const [works, setWorks] = useState<WorkWithPages[]>([])
  const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState('')
  const [expandedWorks, setExpandedWorks] = useState<Set<string>>(new Set())
  const { progress, startWork } = useProcessing()

  const refresh = async () => {
    setWorks(await listWorks('work'))
    setLoading(false)
  }

  useEffect(() => {
    const subscription = observeWorks('work').subscribe({
      next: (items) => {
        setWorks(items)
        setLoading(false)
      },
      error: (error) => {
        setNotice(error instanceof Error ? error.message : String(error))
        setLoading(false)
      },
    })
    return () => subscription.unsubscribe()
  }, [])

  const remove = async (work: WorkWithPages) => {
    if (!window.confirm(`确定删除“${work.title}”及其中所有页面吗？`)) return
    try {
      await deleteWork(work.id)
      await refresh()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error))
    }
  }

  const toggleWork = (workId: string) => {
    setExpandedWorks((current) => {
      const next = new Set(current)
      if (next.has(workId)) next.delete(workId)
      else next.add(workId)
      return next
    })
  }

  return (
    <div className="page">
      <header className="page-title library-title-row">
        <div className="library-title-copy">
          <p className="eyebrow">LIBRARY</p>
          <h1>书架</h1>
          <p>作品、页面和编辑结果全部保存在 Android 应用私有空间。</p>
        </div>
        <Link className="short-library-entry" to="/short">
          <span>短篇</span>
          <small>独立批次书架</small>
        </Link>
      </header>
      {notice && <div className="notice">{notice}</div>}
      {loading ? (
        <section className="panel">正在读取本地书架…</section>
      ) : works.length === 0 ? (
        <section className="empty-card">
          <h2>书架还是空的</h2>
          <p>先导入本地图片，或在网页翻译中扫描一话漫画。</p>
          <Link className="primary-button" to="/import">
            前往导入
          </Link>
        </section>
      ) : (
        <div className="work-list">
          {works.map((work) => {
            const expanded = expandedWorks.has(work.id)
            const completed = work.pages.filter(
              (page) => page.status === 'COMPLETED',
            ).length
            return (
              <section
                className={`panel work-card ${
                  expanded ? 'work-card--expanded' : ''
                }`}
                key={work.id}
              >
                <button
                  className="work-stack-trigger"
                  type="button"
                  aria-expanded={expanded}
                  aria-controls={`work-detail-${work.id}`}
                  aria-label={`${expanded ? '收起' : '展开'}《${work.title}》详情`}
                  onClick={() => toggleWork(work.id)}
                >
                  <span className="work-stack-frame" aria-hidden="true">
                    {work.pages.slice(0, 3).map((page, index) => (
                      <span
                        className={`work-stack-sheet work-stack-sheet--${index}`}
                        key={page.id}
                      >
                        <LocalImage
                          blob={page.image}
                          alt={`${work.title} 第 ${page.position} 页预览`}
                        />
                      </span>
                    ))}
                    {work.pages.length === 0 && (
                      <span className="work-stack-empty">
                        {work.title.slice(0, 1)}
                      </span>
                    )}
                  </span>
                  <span className="work-stack-copy">
                    <span className="work-stack-kicker">
                      WORK · {work.pages.length} 页
                    </span>
                    <strong>{work.title}</strong>
                    <small>
                      {completed}/{work.pages.length} 页已翻译
                    </small>
                    <span className="work-stack-action">
                      {expanded ? '收起作品详情' : '点击展开作品详情'}
                    </span>
                  </span>
                </button>

                {expanded && (
                  <div
                    className="work-detail"
                    id={`work-detail-${work.id}`}
                  >
                    <div className="library-work-actions">
                      <Link
                        className="text-button"
                        to={`/glossary/${work.id}`}
                      >
                        术语表
                      </Link>
                      {work.pages.some(
                        (page) => page.status !== 'COMPLETED',
                      ) && (
                        <button
                          className="text-button"
                          type="button"
                          disabled={
                            progress?.active && progress.workId === work.id
                          }
                          onClick={() => void startWork(work.id)}
                        >
                          {progress?.active && progress.workId === work.id
                            ? '翻译进行中'
                            : '翻译待处理页'}
                        </button>
                      )}
                      <button
                        className="text-button text-button--danger"
                        type="button"
                        onClick={() => void remove(work)}
                      >
                        删除作品
                      </button>
                    </div>
                    <div className="page-grid">
                      {work.pages.map((page) => (
                        <article className="page-tile" key={page.id}>
                          <Link
                            to={`/reader/${page.id}`}
                            className="page-thumb"
                          >
                            <LocalImage
                              blob={page.image}
                              alt={`第 ${page.position} 页`}
                            />
                          </Link>
                          <div className="page-tile-copy">
                            <strong>第 {page.position} 页</strong>
                            <small>
                              {page.status === 'COMPLETED'
                                ? '已翻译'
                                : '待处理'}{' '}
                              · {page.regions.length} 个文字框
                            </small>
                          </div>
                          <div className="page-actions">
                            <Link to={`/reader/${page.id}`}>阅读</Link>
                            <Link to={`/editor/${page.id}`}>编辑</Link>
                          </div>
                        </article>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
