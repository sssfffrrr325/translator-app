import { beforeEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_BROWSER_URL,
  loadLastBrowserUrl,
  saveLastBrowserUrl,
} from '../src/data/browserSettings'

describe('网址栏持久化', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('保存后重新读取最后输入的网址', async () => {
    await saveLastBrowserUrl('https://example.com/artworks/1')
    expect(await loadLastBrowserUrl()).toBe(
      'https://example.com/artworks/1',
    )
  })

  it('没有保存值时回退到默认漫画站点', async () => {
    expect(await loadLastBrowserUrl()).toBe(DEFAULT_BROWSER_URL)
  })
})
