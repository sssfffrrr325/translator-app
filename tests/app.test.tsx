import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { mobileDb } from '../src/data/database'
import {
  addPages,
  createWork,
  updatePageRegions,
} from '../src/data/repository'
import { manualRegion } from '../src/platform/translation'

beforeEach(async () => {
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  window.location.hash = '#/import'
  mobileDb.close()
  await mobileDb.delete()
  await mobileDb.open()
})

describe('Android 首版界面', () => {
  it('启动后显示对象导入首页和三项底部导航', async () => {
    render(<App />)
    expect(
      await screen.findByText('今天，从哪一页开始？', {}, { timeout: 3000 }),
    ).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: '主导航' })).toBeInTheDocument()
    expect(screen.getByText('导入')).toBeInTheDocument()
    expect(screen.getByText('书架')).toBeInTheDocument()
    expect(screen.getByText('设置')).toBeInTheDocument()
  })

  it('译文为空时不会把日文原文伪装成译文', async () => {
    const work = await createWork('未翻译作品')
    const [page] = await addPages(work.id, [
      {
        image: new Blob(['image'], { type: 'image/png' }),
        title: '第1页',
        width: 600,
        height: 900,
      },
    ])
    await updatePageRegions(page.id, [
      {
        ...manualRegion(),
        sourceText: 'がんばってね',
        translatedText: '',
      },
    ])
    window.location.hash = `#/reader/${page.id}`
    render(<App />)
    expect(
      await screen.findByText('本页尚未完成翻译。点击“编辑”后可重新执行翻译管线。'),
    ).toBeInTheDocument()
    expect(screen.getByText('待翻译')).toBeInTheDocument()
  })
})
