import { Preferences } from '@capacitor/preferences'

const LAST_BROWSER_URL = 'manyitai.browser.lastUrl'

export const DEFAULT_BROWSER_URL = 'https://www.pixiv.net/'

export async function loadLastBrowserUrl(): Promise<string> {
  const stored = await Preferences.get({ key: LAST_BROWSER_URL })
  return stored.value?.trim() || DEFAULT_BROWSER_URL
}

export async function saveLastBrowserUrl(value: string): Promise<void> {
  const normalized = value.trim() || DEFAULT_BROWSER_URL
  await Preferences.set({ key: LAST_BROWSER_URL, value: normalized })
}
