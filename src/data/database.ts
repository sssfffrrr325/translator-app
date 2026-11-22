import Dexie, { type EntityTable } from 'dexie'
import type { ApiSettings, MangaPage, MangaWork } from '../domain/types'

export interface StoredSetting {
  key: string
  value: string
}

class TranslatorDatabase extends Dexie {
  works!: EntityTable<MangaWork, 'id'>
  pages!: EntityTable<MangaPage, 'id'>
  settings!: EntityTable<StoredSetting, 'key'>

  constructor() {
    super('manyitai-mobile')
    this.version(1).stores({
      works: 'id, updatedAt',
      pages: 'id, workId, position, updatedAt',
      settings: 'key',
    })
  }
}

export const mobileDb = new TranslatorDatabase()

export const defaultApiSettings: ApiSettings = {
  baseUrl: 'https://api.deepseek.com',
  model: 'deepseek-flash',
  targetLanguage: '简体中文',
  translationInstructions:
    '忠实原文，符合漫画语境，人物称谓和术语保持整章一致。',
}

export async function loadApiSettings(): Promise<ApiSettings> {
  const entries = await mobileDb.settings.toArray()
  const stored = Object.fromEntries(
    entries.map((entry) => [entry.key, entry.value]),
  )
  return {
    ...defaultApiSettings,
    ...(stored.apiSettings
      ? (JSON.parse(stored.apiSettings) as Partial<ApiSettings>)
      : {}),
  }
}

export async function saveApiSettings(
  settings: ApiSettings,
): Promise<void> {
  const normalized: ApiSettings = {
    ...settings,
    targetLanguage:
      settings.targetLanguage.trim() || defaultApiSettings.targetLanguage,
  }
  await mobileDb.settings.bulkPut([
    { key: 'apiSettings', value: JSON.stringify(normalized) },
  ])
}
