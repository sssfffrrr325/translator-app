import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { BrowserPage } from './pages/BrowserPage'
import { EditorPage } from './pages/EditorPage'
import { GlossaryPage } from './pages/GlossaryPage'
import { ImportPage } from './pages/ImportPage'
import { LibraryPage } from './pages/LibraryPage'
import { ReaderPage } from './pages/ReaderPage'
import { SettingsPage } from './pages/SettingsPage'
import { ShortLibraryPage } from './pages/ShortLibraryPage'
import { ProcessingProvider } from './processing/ProcessingContext'

export default function App() {
  return (
    <HashRouter>
      <ProcessingProvider>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/import" element={<ImportPage />} />
            <Route path="/library" element={<LibraryPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/browser" element={<BrowserPage />} />
            <Route path="/short" element={<ShortLibraryPage />} />
            <Route path="/reader/:pageId" element={<ReaderPage />} />
            <Route path="/editor/:pageId" element={<EditorPage />} />
            <Route path="/glossary/:workId" element={<GlossaryPage />} />
          </Route>
          <Route path="/" element={<Navigate to="/import" replace />} />
          <Route path="*" element={<Navigate to="/import" replace />} />
        </Routes>
      </ProcessingProvider>
    </HashRouter>
  )
}
