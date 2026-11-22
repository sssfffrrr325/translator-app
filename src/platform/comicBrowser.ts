import { Capacitor, registerPlugin } from '@capacitor/core'
import type { BrowserScanResult } from '../domain/types'

interface ComicBrowserPlugin {
  open(options: { url: string }): Promise<BrowserScanResult>
  fetchImage(options: {
    url: string
    pageUrl: string
  }): Promise<{ base64: string; mimeType: string }>
}

export const ComicBrowser = registerPlugin<ComicBrowserPlugin>('ComicBrowser')

export async function openComicBrowser(
  url: string,
): Promise<BrowserScanResult> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('内置浏览器仅能在 Android 应用中打开')
  }
  return ComicBrowser.open({ url })
}

export async function fetchBrowserImage(
  url: string,
  pageUrl: string,
): Promise<Blob> {
  const image = await ComicBrowser.fetchImage({ url, pageUrl })
  const binary = Uint8Array.from(atob(image.base64), (character) =>
    character.charCodeAt(0),
  )
  return new Blob([binary], { type: image.mimeType })
}
