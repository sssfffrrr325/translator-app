import { useEffect, useRef, useState } from 'react'
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera'
import { Capacitor } from '@capacitor/core'
import { Link, useNavigate } from 'react-router-dom'
import {
  getWork,
  importFiles,
  listWorks,
  type WorkWithPages,
} from '../data/repository'
import { LocalImage } from '../components/LocalImage'
import { Icon } from '../components/Icon'
import { useProcessing } from '../processing/ProcessingContext'

export function ImportPage() {
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<File[]>([])
  const [title, setTitle] = useState('')
  const [works, setWorks] = useState<WorkWithPages[]>([])
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const { startWork } = useProcessing()

  const refresh = async () => setWorks(await listWorks())

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void refresh()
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

  const takePhoto = async () => {
    try {
      const photo = await Camera.getPhoto({
        quality: 92,
        allowEditing: false,
        resultType: CameraResultType.Uri,
        source: CameraSource.Prompt,
      })
      if (!photo.webPath) return
      const blob = await (await fetch(photo.webPath)).blob()
      appendFiles([
        new File([blob], `camera-${Date.now()}.${photo.format}`, {
          type: blob.type || `image/${photo.format}`,
        }),
      ])
    } catch (error) {
      if (String(error).toLowerCase().includes('cancel')) return
      setNotice(error instanceof Error ? error.message : String(error))
    }
  }

  const importCurrentFiles = async () => {
    if (files.length === 0) {
      setNotice('请先选择漫画图片。')
      return
    }
    setBusy(true)
    setNotice('')
    try {
      const work = await importFiles(title || '未命名作品', files)
      void startWork(work.id)
      setFiles([])
      setTitle('')
      await refresh()
      const stored = await getWork(work.id)
      if (stored?.pages[0]) navigate(`/editor/${stored.pages[0].id}`)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <section className="hero-card">
        <p className="eyebrow">START HERE</p>
        <h1 className="hero-question-title">今天，从哪一页开始？</h1>
        <p>图片保存在手机本地，翻译阶段只向文本模型发送识别文字。</p>
      </section>

      {notice && <div className="notice">{notice}</div>}

      <div className="action-grid">
        <button
          className="action-card action-card--primary"
          type="button"
          onClick={() => inputRef.current?.click()}
        >
          <span className="action-icon">
            <Icon name="import" size={26} />
          </span>
          <strong>导入漫画图片</strong>
          <small>从相册或文件选择 JPG、PNG、WebP</small>
        </button>
        <button
          className="action-card action-card--dark"
          type="button"
          onClick={() => navigate('/browser')}
        >
          <span className="action-icon">
            <Icon name="browser" size={26} />
          </span>
          <strong>打开网页翻译</strong>
          <small>在应用内置浏览器中登录并扫描</small>
        </button>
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

      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>本地图片批次</h2>
            <p>图片顺序将与选择顺序一致。</p>
          </div>
          <button className="text-button" type="button" onClick={takePhoto}>
            <Icon name="camera" size={18} /> 拍照
          </button>
        </div>
        <label className="field">
          <span>作品名称</span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="例如：ブルーアーカイブ"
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
            <p className="muted">尚未选择图片，可直接使用手机相册。</p>
          )}
        </div>
        <button
          className="primary-button"
          type="button"
          disabled={busy || files.length === 0}
          onClick={() => void importCurrentFiles()}
        >
          {busy
            ? '正在导入…'
            : files.length > 0
              ? `导入 ${files.length} 张图片`
              : '导入图片'}
        </button>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>最近书架</h2>
            <p>继续阅读或进入页面编辑。</p>
          </div>
          <Link className="text-button" to="/library">
            查看全部
          </Link>
        </div>
        <div className="recent-list">
          {works.slice(0, 3).map((work) => (
            <Link
              className="recent-row"
              to={work.kind === 'short' ? '/short' : '/library'}
              key={work.id}
            >
              <span className="recent-cover">
                {work.pages[0] ? (
                  <LocalImage blob={work.pages[0].image} alt="" />
                ) : (
                  <strong>{work.title.slice(0, 1)}</strong>
                )}
              </span>
              <span>
                <strong>{work.title}</strong>
                <small>
                  {work.kind === 'short' ? '短篇 · ' : ''}
                  {work.pages.length} 页 · 本地保存
                </small>
              </span>
            </Link>
          ))}
          {works.length === 0 && (
            <p className="muted">书架还是空的，导入第一组漫画后会显示在这里。</p>
          )}
        </div>
      </section>

      {!Capacitor.isNativePlatform() && (
        <div className="notice">
          当前是浏览器预览。Android 专属相机、内置网页浏览器和本地 OCR
          需要通过 Android Studio 安装到手机后使用。
        </div>
      )}
    </div>
  )
}
