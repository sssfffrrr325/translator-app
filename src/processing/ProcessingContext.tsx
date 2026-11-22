import {
  createContext,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { loadApiSettings } from '../data/database'
import {
  getChapterPages,
  getTranslationContext,
  saveWorkGlossary,
  saveWorkProfile,
  saveWorkTranslationMemory,
  updatePageRegions,
  updatePageStatus,
  updatePageVisualContext,
} from '../data/repository'
import { analyzeImage } from '../platform/localOcr'
import { discoverGlossaryFromPages } from '../platform/glossary'
import { loadSecureApiKey } from '../platform/secureStorage'
import { translateRegions } from '../platform/translation'
import {
  processWorkPages,
  type PipelineProgress,
} from './autoPipeline'
import { WorkJobQueue } from './jobQueue'

interface ProcessingContextValue {
  progress: PipelineProgress | null
  startWork(workId: string): Promise<PipelineProgress>
  runExclusive(workId: string, task: () => Promise<void>): Promise<void>
}

const ProcessingContext = createContext<ProcessingContextValue | null>(null)

const idleProgress: PipelineProgress = {
  active: false,
  workId: '',
  current: 0,
  total: 0,
  pageId: null,
  stage: 'complete',
  message: '',
  completed: 0,
  failed: 0,
}

export function ProcessingProvider({ children }: { children: ReactNode }) {
  const [progress, setProgress] = useState<PipelineProgress | null>(null)
  const jobQueueRef = useRef(new WorkJobQueue())

  const value = useMemo<ProcessingContextValue>(
    () => ({
      progress,
      async startWork(workId: string) {
        if (jobQueueRef.current.has(workId)) {
          return {
            ...idleProgress,
            workId,
            stage: 'failed',
            message: '本作品已有翻译任务正在运行，请等待当前任务完成。',
          }
        }
        return jobQueueRef.current.enqueue(workId, async () => {
          setProgress({ ...idleProgress, active: true, workId })
          return processWorkPages(
            workId,
            {
              getPages: getChapterPages,
              loadSettings: loadApiSettings,
              loadApiKey: loadSecureApiKey,
              loadTranslationContext: getTranslationContext,
              discoverGlossary: discoverGlossaryFromPages,
              saveGlossary: saveWorkGlossary,
              saveWorkProfile,
              saveTranslationMemory: saveWorkTranslationMemory,
              saveVisualContext: updatePageVisualContext,
              analyze: analyzeImage,
              translate: translateRegions,
              updateRegions: updatePageRegions,
              updateStatus: updatePageStatus,
            },
            setProgress,
          )
        })
      },
      async runExclusive(workId, task) {
        if (jobQueueRef.current.has(workId)) {
          throw new Error('本作品已有翻译任务正在运行，请等待当前任务完成。')
        }
        await jobQueueRef.current.enqueue(workId, task)
      },
    }),
    [progress],
  )

  return (
    <ProcessingContext.Provider value={value}>
      {children}
    </ProcessingContext.Provider>
  )
}

// oxlint-disable-next-line react/only-export-components
export function useProcessing(): ProcessingContextValue {
  const context = useContext(ProcessingContext)
  if (!context) {
    throw new Error('处理任务必须在 ProcessingProvider 内使用')
  }
  return context
}
