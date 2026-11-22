import { fireEvent, render, screen, waitFor } from '@testing-library/react'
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

  it('普通作品默认层叠展示，点击后才显示全部页面', async () => {
    const work = await createWork('折叠作品')
    await addPages(work.id, [
      {
        image: new Blob(['page-1'], { type: 'image/png' }),
        title: '第一页',
        width: 600,
        height: 900,
      },
      {
        image: new Blob(['page-2'], { type: 'image/png' }),
        title: '第二页',
        width: 600,
        height: 900,
      },
    ])
    window.location.hash = '#/library'
    render(<App />)

    const trigger = await screen.findByRole('button', {
      name: '展开《折叠作品》详情',
    })
    expect(screen.queryByText('第 1 页')).not.toBeInTheDocument()
    fireEvent.click(trigger)
    expect(await screen.findByText('第 1 页')).toBeInTheDocument()
    expect(screen.getByText('第 2 页')).toBeInTheDocument()
  })

  it('从书架进入短篇书架，并可在页面边角快速删除', async () => {
    const work = await createWork('短篇批次', ['日常'], 'short')
    const [page] = await addPages(work.id, [
      {
        image: new Blob(['page-1'], { type: 'image/png' }),
        title: '第一页',
        width: 600,
        height: 900,
      },
    ])
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    window.location.hash = '#/library'
    render(<App />)

    fireEvent.click(
      await screen.findByRole('link', { name: /短篇.*独立批次书架/ }),
    )
    expect(await screen.findByText('短篇书架')).toBeInTheDocument()
    expect(await screen.findByText('短篇批次')).toBeInTheDocument()
    fireEvent.click(
      screen.getByRole('button', { name: '删除第 1 页' }),
    )
    await waitFor(async () => {
      expect(await mobileDb.pages.get(page.id)).toBeUndefined()
    })
  })
})
