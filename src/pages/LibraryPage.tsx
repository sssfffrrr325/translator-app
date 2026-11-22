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
  const { progress, startWork } = useProcessing()

  const refresh = async () => {
    setWorks(await listWorks())
    setLoading(false)
  }

  useEffect(() => {
    const subscription = observeWorks().subscribe({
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

  return (
    <div className="page">
      <header className="page-title">
        <p className="eyebrow">LIBRARY</p>
        <h1>书架</h1>
        <p>作品、页面和编辑结果全部保存在 Android 应用私有空间。</p>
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
          {works.map((work) => (
            <section className="panel work-card" key={work.id}>
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">WORK</p>
                  <h2>{work.title}</h2>
                  <p>{work.pages.length} 页</p>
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
                    onClick={() => void remove(work)}
                  >
                    删除
                  </button>
                </div>
              </div>
              <div className="page-grid">
                {work.pages.map((page) => (
                  <article className="page-tile" key={page.id}>
                    <Link to={`/reader/${page.id}`} className="page-thumb">
                      <LocalImage blob={page.image} alt={`第 ${page.position} 页`} />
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
