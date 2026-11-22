import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { loadApiSettings } from '../data/database'
import {
  getWork,
  newId,
  saveWorkGlossaryAndSync,
  saveWorkProfile,
  type WorkWithPages,
} from '../data/repository'
import type {
  GlossaryCategory,
  GlossaryEntry,
  GlossaryGender,
  WorkProfile,
} from '../domain/types'
import { discoverGlossaryFromPages, mergeGlossaryEntries } from '../platform/glossary'
import { loadSecureApiKey } from '../platform/secureStorage'
import { Icon } from '../components/Icon'
import { useProcessing } from '../processing/ProcessingContext'

const categoryLabels: Record<GlossaryCategory, string> = {
  character: '人物',
  place: '地点',
  organization: '组织',
  term: '专有名词',
}

function newGlossaryEntry(): GlossaryEntry {
  return {
    id: newId(),
    source: '',
    target: '',
    aliases: [],
    category: 'term',
    gender: 'unknown',
    note: '',
    locked: true,
  }
}

export function GlossaryPage() {
  const { workId = '' } = useParams()
  const navigate = useNavigate()
  const [work, setWork] = useState<WorkWithPages | null>(null)
  const [entries, setEntries] = useState<GlossaryEntry[]>([])
  const [profile, setProfile] = useState<WorkProfile | null>(null)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState('')
  const { progress, runExclusive } = useProcessing()

  useEffect(() => {
    void (async () => {
      const loaded = await getWork(workId)
      setWork(loaded)
      setEntries(loaded?.glossary ?? [])
      setProfile(loaded?.workProfile ?? null)
    })()
  }, [workId])

  const updateEntry = (id: string, patch: Partial<GlossaryEntry>) => {
    setEntries((current) =>
      current.map((entry) =>
        entry.id === id ? { ...entry, ...patch } : entry,
      ),
    )
  }

  const save = async () => {
    const valid = entries.filter(
      (entry) => entry.source.trim() && entry.target.trim(),
    )
    setBusy('save')
    setNotice('')
    try {
      await runExclusive(workId, async () => {
        const sync = await saveWorkGlossaryAndSync(workId, valid)
        if (profile) await saveWorkProfile(workId, profile)
        setEntries(valid)
        setNotice(
          `已保存 ${valid.length} 条术语；同步更新 ${sync.updatedRegions} 个旧译文区域。`,
        )
      })
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy('')
    }
  }

  const discover = async () => {
    if (!work) return
    setBusy('discover')
    setNotice('')
    try {
      const [settings, apiKey] = await Promise.all([
        loadApiSettings(),
        loadSecureApiKey(),
      ])
      const discovered = await discoverGlossaryFromPages(
        work.pages,
        settings,
        apiKey,
        work.sourceTags ?? [],
      )
      setEntries((current) =>
        mergeGlossaryEntries(current, discovered.terms),
      )
      setProfile(discovered.profile)
      setNotice(
        discovered.terms.length > 0
          ? `发现 ${discovered.terms.length} 个候选术语，请确认译名后保存。`
          : '没有发现新的专有名词。',
      )
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy('')
    }
  }

  if (!work) {
    return (
      <div className="page">
        <section className="panel">正在加载术语表…</section>
      </div>
    )
  }

  return (
    <div className="page">
      <header className="subpage-header">
        <button type="button" onClick={() => navigate(-1)}>
          <Icon name="back" />
        </button>
        <div>
          <strong>作品术语表</strong>
          <small>{work.title}</small>
        </div>
        <span className="status-badge">{entries.length} 条</span>
      </header>

      {notice && <div className="notice notice--compact">{notice}</div>}

      {(work.sourceTags?.length ?? 0) > 0 && (
        <section className="panel source-tags-card">
          <div className="panel-heading">
            <div>
              <h2>Pixiv 作品标签</h2>
              <p>用于判断题材、人物关系、语气和专有名词。</p>
            </div>
          </div>
          <div className="source-tags">
            {work.sourceTags?.map((tag) => (
              <span key={tag}>#{tag}</span>
            ))}
          </div>
        </section>
      )}

      {profile && (
        <section className="panel work-profile-card">
          <div className="panel-heading">
            <div>
              <h2>作品语境参考</h2>
              <p>用于统一角色称谓、语气和既有译名，不会直接宣称作品身份。</p>
            </div>
          </div>
          <div className="work-profile-grid">
            <div>
              <span>题材</span>
              <strong>{profile.genres.join(' · ') || '未识别'}</strong>
            </div>
            <div>
              <span>场景</span>
              <strong>{profile.setting || '未识别'}</strong>
            </div>
            <div>
              <span>语气</span>
              <strong>{profile.tone || '未识别'}</strong>
            </div>
            <div>
              <span>人物关系</span>
              <strong>
                {profile.characterRelationships.join('；') || '未识别'}
              </strong>
            </div>
          </div>
          {profile.similarWorks.length > 0 && (
            <div className="similar-work-list">
              <span>高相关 ACG 参考</span>
              {profile.similarWorks.map((item) => (
                <p key={item.title}>
                  <strong>{item.title}</strong>
                  <small>
                    匹配度 {Math.round(item.confidence * 100)}% · {item.reason}
                  </small>
                </p>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>统一译名</h2>
            <p>锁定的日文原词会随当前页请求发送，所有页面复用同一个译名。</p>
          </div>
          <button className="text-button" type="button" onClick={() => setEntries((current) => [...current, newGlossaryEntry()])}>
            添加
          </button>
        </div>
        <div className="glossary-list">
          {entries.map((entry, index) => (
            <article className="glossary-entry" key={entry.id}>
              <div className="glossary-entry-head">
                <strong>术语 {index + 1}</strong>
                <label className="glossary-lock">
                  <input
                    type="checkbox"
                    checked={entry.locked}
                    onChange={(event) =>
                      updateEntry(entry.id, { locked: event.target.checked })
                    }
                  />
                  锁定译名
                </label>
              </div>
              <div className="glossary-pair">
                <label className="field">
                  <span>日文原词</span>
                  <input
                    value={entry.source}
                    placeholder="例如：キクル"
                    onChange={(event) =>
                      updateEntry(entry.id, { source: event.target.value })
                    }
                  />
                </label>
                <span className="glossary-arrow">→</span>
                <label className="field">
                  <span>固定译名</span>
                  <input
                    value={entry.target}
                    placeholder="例如：奇库鲁"
                    onChange={(event) =>
                      updateEntry(entry.id, { target: event.target.value })
                    }
                  />
                </label>
              </div>
              <div className="form-grid">
                <label className="field">
                  <span>类别</span>
                  <select
                    value={entry.category}
                    onChange={(event) =>
                      updateEntry(entry.id, {
                        category: event.target.value as GlossaryCategory,
                      })
                    }
                  >
                    {Object.entries(categoryLabels).map(([value, label]) => (
                      <option value={value} key={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>性别/称谓</span>
                  <select
                    value={entry.gender ?? 'unknown'}
                    onChange={(event) =>
                      updateEntry(entry.id, {
                        gender: event.target.value as GlossaryGender,
                      })
                    }
                  >
                    <option value="unknown">未指定</option>
                    <option value="female">女性</option>
                    <option value="male">男性</option>
                  </select>
                </label>
                <label className="field field--wide">
                  <span>别名，用逗号分隔</span>
                  <input
                    value={entry.aliases.join('、')}
                    placeholder="キクル君、キクルさん"
                    onChange={(event) =>
                      updateEntry(entry.id, {
                        aliases: event.target.value
                          .split(/[,，、|]/)
                          .map((alias) => alias.trim())
                          .filter(Boolean),
                      })
                    }
                  />
                </label>
                <label className="field field--wide">
                  <span>身份或关系</span>
                  <input
                    value={entry.note}
                    placeholder="例如：男主角，课长的部下"
                    onChange={(event) =>
                      updateEntry(entry.id, { note: event.target.value })
                    }
                  />
                </label>
              </div>
              <div className="glossary-entry-actions">
                <button
                  className="text-button text-button--danger"
                  type="button"
                  onClick={() =>
                    setEntries((current) =>
                      current.filter((item) => item.id !== entry.id),
                    )
                  }
                >
                  删除
                </button>
              </div>
            </article>
          ))}
          {entries.length === 0 && (
            <p className="muted">还没有术语。可以自动分析，也可以手动添加。</p>
          )}
        </div>
        <div className="button-row">
          <button
            className="secondary-button"
            type="button"
            disabled={Boolean(busy)}
            onClick={() => void discover()}
          >
            {busy === 'discover' ? '分析中…' : '自动分析本章术语'}
          </button>
          <button
            className="primary-button"
            type="button"
            disabled={
              Boolean(busy) ||
              Boolean(progress?.active && progress.workId === workId)
            }
            onClick={() => void save()}
          >
            {busy === 'save' ? '保存中…' : '保存术语表'}
          </button>
        </div>
      </section>
    </div>
  )
}
