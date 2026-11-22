import { useEffect } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { Capacitor } from '@capacitor/core'
import { StatusBar, Style } from '@capacitor/status-bar'
import { Icon } from './Icon'
import { useProcessing } from '../processing/ProcessingContext'

const mainRoutes = ['/import', '/library', '/settings']

export function AppShell() {
  const location = useLocation()
  const isMainPage = mainRoutes.includes(location.pathname)
  const { progress } = useProcessing()

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    void StatusBar.setStyle({ style: Style.Light }).catch(() => undefined)
    void StatusBar.setBackgroundColor({ color: '#f8f6f2' }).catch(
      () => undefined,
    )
  }, [])

  return (
    <div className={`app-shell ${isMainPage ? '' : 'app-shell--subpage'}`}>
      <header className="app-header">
        <span className="brand-mark">译</span>
        <div>
          <strong>漫译台</strong>
          <small>{isMainPage ? '移动漫画翻译工作台' : 'Android 版'}</small>
        </div>
        <span className="local-pill">本地模式</span>
      </header>
      {progress?.active && (
        <div className="processing-banner" role="status">
          <span className="processing-indicator" />
          <span>
            <strong>
              第 {progress.current}/{progress.total} 页 ·{' '}
              {progress.stage === 'ocr'
                ? '本地识别'
                : progress.stage === 'translate'
                  ? '文本翻译'
                  : '处理中'}
            </strong>
            <small>{progress.message}</small>
          </span>
        </div>
      )}
      <main className="app-main">
        <Outlet />
      </main>
      {isMainPage && (
        <nav className="bottom-nav" aria-label="主导航">
          <NavLink to="/import">
            <Icon name="import" />
            <span>导入</span>
          </NavLink>
          <NavLink to="/library">
            <Icon name="library" />
            <span>书架</span>
          </NavLink>
          <NavLink to="/settings">
            <Icon name="settings" />
            <span>设置</span>
          </NavLink>
        </nav>
      )}
    </div>
  )
}
