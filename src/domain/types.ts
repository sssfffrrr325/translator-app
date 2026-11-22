export type PageStatus =
  | 'PENDING'
  | 'RUNNING'
  | 'FAILED'
  | 'COMPLETED'

export type MangaWorkKind = 'work' | 'short'

export type TextLanguage =
  | 'japanese'
  | 'chinese'
  | 'latin'
  | 'mixed'
  | 'unknown'

export interface MangaRegion {
  id: string
  sourceText: string
  translatedText: string
  x: number
  y: number
  width: number
  height: number
  orientation: 'horizontal' | 'vertical'
  fontSize: number
  lineHeight: number
  fontScale: number
  align: 'left' | 'center' | 'right'
  color: string
  backgroundColor: string
  rotation: number
  isLocked: boolean
  needsReview?: boolean
  reviewReason?: string
}

export interface MangaPage {
  id: string
  workId: string
  title: string
  position: number
  image: Blob
  width: number
  height: number
  status: PageStatus
  regions: MangaRegion[]
  visualContext?: PageVisualContext
  error?: string | null
  sourceUrl?: string
  createdAt: string
  updatedAt: string
}

export interface MangaWork {
  id: string
  title: string
  kind?: MangaWorkKind
  sourceTags?: string[]
  glossary?: GlossaryEntry[]
  translationMemory?: TranslationMemory
  workProfile?: WorkProfile
  createdAt: string
  updatedAt: string
}

export interface WorkWithPages extends MangaWork {
  pages: MangaPage[]
}

export interface ApiSettings {
  baseUrl: string
  model: string
  targetLanguage: string
  translationInstructions: string
}

export type GlossaryCategory =
  | 'character'
  | 'place'
  | 'organization'
  | 'term'

export type GlossaryGender = 'male' | 'female' | 'unknown'

export interface GlossaryEntry {
  id: string
  source: string
  target: string
  aliases: string[]
  category: GlossaryCategory
  gender?: GlossaryGender
  note: string
  locked: boolean
}

export interface RecentTranslation {
  sourceText: string
  translatedText: string
}

export interface TranslationMemory {
  chapterSummary: string
  recentSegments: RecentTranslation[]
  updatedAt: string
}

export interface TranslationContext {
  sourceTags: string[]
  glossary: GlossaryEntry[]
  memory: TranslationMemory
  visualContext?: PageVisualContext
  workProfile?: WorkProfile
}

export interface SimilarWorkReference {
  title: string
  reason: string
  confidence: number
}

export interface WorkProfile {
  genres: string[]
  setting: string
  tone: string
  characterRelationships: string[]
  similarWorks: SimilarWorkReference[]
  updatedAt: string
}

export interface VisualLabel {
  text: string
  confidence: number
}

export interface VisualFace {
  x: number
  y: number
  width: number
  height: number
  smilingProbability?: number
  leftEyeOpenProbability?: number
  rightEyeOpenProbability?: number
}

export interface PageVisualContext {
  labels: VisualLabel[]
  faces: VisualFace[]
  sceneHints: string[]
  vocabularyHints: string[]
  analyzedAt: string
}

export interface BrowserCandidate {
  id: string
  url: string
  width: number
  height: number
  y: number
  pageIndex?: number
  subjectId?: string
  title?: string
}

export interface BrowserScanResult {
  pageUrl: string
  pageTitle: string
  tags: string[]
  candidates: BrowserCandidate[]
}

export interface LocalOcrRegion {
  sourceText: string
  x: number
  y: number
  width: number
  height: number
  orientation?: 'horizontal' | 'vertical'
  blockId?: string
  needsReview?: boolean
  reviewReason?: string
  bubbleId?: string
}

export interface DetectedBubble {
  x: number
  y: number
  width: number
  height: number
  score: number
}

export interface LocalOcrResult {
  engine: string
  regions: LocalOcrRegion[]
  sourceLanguage?: TextLanguage
  bubbles?: DetectedBubble[]
  bubbleError?: string
  visualContext?: PageVisualContext
}
