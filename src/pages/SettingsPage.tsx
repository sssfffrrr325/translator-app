import { useEffect, useState } from 'react'
import {
  defaultApiSettings,
  loadApiSettings,
  saveApiSettings,
} from '../data/database'
import type { ApiSettings } from '../domain/types'
import { testTranslationConnection } from '../platform/translation'
import {
  loadSecureApiKey,
  saveSecureApiKey,
} from '../platform/secureStorage'

export function SettingsPage() {
  const [settings, setSettings] = useState<ApiSettings>(defaultApiSettings)
  const [apiKey, setApiKey] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState('')

  useEffect(() => {
    void (async () => {
      setSettings(await loadApiSettings())
      setApiKey(await loadSecureApiKey())
    })()
  }, [])

  const save = async () => {
    setBusy('save')
    setNotice('')
    try {
      await Promise.all([
        saveApiSettings(settings),
        saveSecureApiKey(apiKey),
      ])
      setNotice('设置已保存，API 密钥已写入 Android 安全存储。')
    } finally {
      setBusy('')
    }
  }

  const test = async () => {
    setBusy('test')
    setNotice('')
    try {
      await testTranslationConnection(settings, apiKey)
      setNotice('接口连接成功。')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="page">
      <header className="page-title">
        <p className="eyebrow">CONFIGURATION</p>
        <h1>数据与设置</h1>
        <p>配置 OpenAI 兼容文本模型，图片处理保持在手机本地。</p>
      </header>
      {notice && <div className="notice">{notice}</div>}
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>接口与模型</h2>
            <p>翻译阶段只发送文字，不发送漫画整图。</p>
          </div>
          <span className="status-badge">文本模式</span>
        </div>
        <div className="form-grid">
          <label className="field field--wide">
            <span>API 地址</span>
            <input
              inputMode="url"
              value={settings.baseUrl}
              onChange={(event) =>
                setSettings((current) => ({
                  ...current,
                  baseUrl: event.target.value,
                }))
              }
            />
          </label>
          <label className="field">
            <span>模型名称</span>
            <input
              value={settings.model}
              onChange={(event) =>
                setSettings((current) => ({
                  ...current,
                  model: event.target.value,
                }))
              }
            />
          </label>
          <label className="field">
            <span>目标语言</span>
            <select
              value={settings.targetLanguage}
              onChange={(event) =>
                setSettings((current) => ({
                  ...current,
                  targetLanguage: event.target.value,
                }))
              }
            >
              {![
                '简体中文',
                '繁體中文',
                'English',
                '日本語',
                '한국어',
              ].includes(settings.targetLanguage) && (
                <option value={settings.targetLanguage}>
                  {settings.targetLanguage || '请选择语言'}
                </option>
              )}
              <option value="简体中文">简体中文</option>
              <option value="繁體中文">繁體中文</option>
              <option value="English">English</option>
              <option value="日本語">日本語</option>
              <option value="한국어">한국어</option>
            </select>
          </label>
          <label className="field field--wide">
            <span>API 密钥</span>
            <input
              type="password"
              autoComplete="off"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder="输入模型接口密钥"
            />
          </label>
          <label className="field field--wide">
            <span>翻译要求</span>
            <textarea
              rows={3}
              value={settings.translationInstructions}
              onChange={(event) =>
                setSettings((current) => ({
                  ...current,
                  translationInstructions: event.target.value,
                }))
              }
            />
          </label>
        </div>
        <div className="button-row">
          <button
            className="primary-button"
            type="button"
            disabled={Boolean(busy)}
            onClick={() => void save()}
          >
            {busy === 'save' ? '保存中…' : '保存设置'}
          </button>
          <button
            className="secondary-button"
            type="button"
            disabled={Boolean(busy) || !apiKey}
            onClick={() => void test()}
          >
            {busy === 'test' ? '测试中…' : '测试连接'}
          </button>
        </div>
        <p className="warning-box">
          API 密钥使用 Android Keystore 加密保存，不写入页面本地存储或普通数据库。
        </p>
      </section>

      <section className="panel">
        <h2>本地处理状态</h2>
        <div className="status-list">
          <div>
            <span>图片和书架</span>
            <strong>已启用 · IndexedDB</strong>
          </div>
          <div>
            <span>本地 OCR</span>
            <strong>ML Kit 日文识别已启用</strong>
          </div>
          <div>
            <span>本地视觉语境</span>
            <strong>场景标签和脸部提示 · 常态触发</strong>
          </div>
          <div>
            <span>内置浏览器</span>
            <strong>Android WebView</strong>
          </div>
          <div>
            <span>文本翻译</span>
            <strong>OpenAI 兼容接口</strong>
          </div>
        </div>
      </section>

      <section className="panel">
        <h2>移动端说明</h2>
        <p className="hint">
          BubblePop ONNX 已用于气泡检测和气泡内补识别。当前视觉语境由本机场景标签和脸部检测生成，
          不会上传漫画图片。
        </p>
      </section>
    </div>
  )
}
