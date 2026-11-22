import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { LocalImage } from '../components/LocalImage'
import { Icon } from '../components/Icon'
import {
  deletePage,
  deleteWork,
  importFiles,
  listWorks,
  observeWorks,
  type WorkWithPages,
} from '../data/repository'
import { useProcessing } from '../processing/ProcessingContext'

export function ShortLibraryPage() {
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<File[]>([])
  const [title, setTitle] = useState('')
  const [works, setWorks] = useState<WorkWithPages[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const { progress, startWork } = useProcessing()

  const refresh = async () => {
    setWorks(await listWorks('short'))
    setLoading(false)
  }

  useEffect(() => {
    const subscription = observeWorks('short').subscribe({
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

  const appendFiles = (incoming: FileList | File[]) => {
    const allowed = Array.from(incoming).filter((file) =>
      ['image/jpeg', 'image/png', 'image/webp'].includes(file.type),
    )
    setFiles((current) => [...current, ...allowed])
    if (allowed.length !== incoming.length) {
      setNotice('已忽略不支持的文件，仅接受 JPG、PNG 和 WebP。')
    }
  }

  const importShort = async () => {
    if (files.length === 0) {
      setNotice('请先选择短篇漫画图片。')
      return
    }
    setBusy(true)
    setNotice('')
    try {
      const work = await importFiles(
        title || `短篇 ${new Date().toLocaleDateString('zh-CN')}`,
        files,
        'short',
      )
      void startWork(work.id)
      setFiles([])
      setTitle('')
      await refresh()
      setNotice(
        `已创建短篇批次“${work.title}”，本批页面共用作品标签、术语表和跨页上下文。`,
      )
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const removeWork = async (work: WorkWithPages) => {
    if (!window.confirm(`确定删除短篇“${work.title}”及其中所有页面吗？`)) {
      return
    }
    try {
      await deleteWork(work.id)
      await refresh()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error))
    }
  }

  const removePage = async (pageId: string) => {
    if (!window.confirm('确定从当前短篇中删除这一页吗？')) return
    try {
      await deletePage(pageId)
      await refresh()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error))
    }
  }

  return (
    <div className="page short-library-page">
      <header className="subpage-header">
        <button type="button" onClick={() => navigate('/library')}>
          <Icon name="back" />
        </button>
        <div>
          <strong>短篇书架</strong>
          <small>每个导入批次共用标签、术语与跨页上下文</small>
        </div>
        <span className="local-pill">短篇</span>
      </header>

      <section className="short-hero">
        <div>
          <p className="eyebrow">SHORT STORIES</p>
          <h1>短篇</h1>
          <p>
            一次导入的页面归入同一个短篇作品。页面始终完整展示，
            不折叠为层叠封面。
          </p>
        </div>
        <span className="short-batch-badge">按批次归档</span>
      </section>

      {notice && <div className="notice">{notice}</div>}

      <section className="panel short-import-panel">
        <div className="panel-heading">
          <div>
            <h2>导入新短篇</h2>
            <p>本次选择的全部图片将共用一份 Pixiv 标签参考和术语表。</p>
          </div>
        </div>
        <div className="short-import-actions">
          <button
            className="primary-button"
            type="button"
            onClick={() => inputRef.current?.click()}
          >
            <Icon name="import" size={18} />
            选择本地图片
          </button>
          <Link
            className="secondary-button"
            to="/browser?mode=short"
          >
            <Icon name="browser" size={18} />
            从网页导入
          </Link>
        </div>
        <input
          ref={inputRef}
          hidden
          multiple
          type="file"
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          onChange={(event) => {
            if (event.target.files) appendFiles(event.target.files)
            event.target.value = ''
          }}
        />
        <label className="field short-title-field">
          <span>短篇名称</span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="例如：今天的特别篇"
          />
        </label>
        <div className="file-list">
          {files.map((file, index) => (
            <div className="file-row" key={`${file.name}-${index}`}>
              <span className="file-index">{index + 1}</span>
              <span>{file.name}</span>
              <button
                type="button"
                onClick={() =>
                  setFiles((current) =>
                    current.filter((_, itemIndex) => itemIndex !== index),
                  )
                }
              >
                删除
              </button>
            </div>
          ))}
          {files.length === 0 && (
            <p className="muted">尚未选择图片。可一次选择多页后作为同一批次导入。</p>
          )}
        </div>
        <button
          className="primary-button"
          type="button"
          disabled={busy || files.length === 0}
          onClick={() => void importShort()}
        >
          {busy
            ? '正在导入…'
            : files.length > 0
              ? `导入 ${files.length} 页为同一短篇`
              : '导入短篇'}
        </button>
      </section>

      {loading ? (
        <section className="panel">正在读取短篇书架…</section>
      ) : works.length === 0 ? (
        <section className="empty-card">
          <h2>还没有短篇</h2>
          <p>选择一组图片或从网页导入，应用会按批次建立独立短篇作品。</p>
        </section>
      ) : (
        <div className="work-list">
          {works.map((work) => (
            <section className="panel work-card short-work-card" key={work.id}>
              <div className="short-work-heading">
                <div>
                  <p className="eyebrow">SHORT BATCH</p>
                  <h2>{work.title}</h2>
                  <p>
                    {work.pages.length} 页 · 共用术语表、Pixiv
                    标签和跨页翻译上下文
                  </p>
                </div>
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
                    onClick={() => void removeWork(work)}
                  >
                    删除短篇
                  </button>
                </div>
              </div>

              {work.sourceTags && work.sourceTags.length > 0 && (
                <div className="short-source-tags">
                  {work.sourceTags.map((tag) => (
                    <span key={tag}>#{tag}</span>
                  ))}
                </div>
              )}

              <div className="page-grid short-page-grid">
                {work.pages.map((page) => (
                  <article className="page-tile short-page-tile" key={page.id}>
                    <button
                      className="page-quick-delete"
                      type="button"
                      aria-label={`删除第 ${page.position} 页`}
                      title={`删除第 ${page.position} 页`}
                      disabled={
                        progress?.active && progress.workId === work.id
                      }
                      onClick={() => void removePage(page.id)}
                    >
                      ×
                    </button>
                    <Link to={`/reader/${page.id}`} className="page-thumb">
                      <LocalImage
                        blob={page.image}
                        alt={`第 ${page.position} 页`}
                      />
                    </Link>
                    <div className="page-tile-copy">
                      <strong>第 {page.position} 页</strong>
                      <small>
                        {page.status === 'COMPLETED' ? '已翻译' : '待处理'} ·{' '}
                        {page.regions.length} 个文字框
                      </small>
                    </div>
                    <div className="page-actions">
                      <Link to={`/reader/${page.id}`}>阅读</Link>
                      <Link to={`/editor/${page.id}`}>编辑</Link>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
