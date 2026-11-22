import { describe, expect, it } from 'vitest'
import { WorkJobQueue } from '../src/processing/jobQueue'

describe('作品翻译任务互斥', () => {
  it('同一作品不能同时启动两个任务', async () => {
    const queue = new WorkJobQueue()
    let release: (() => void) | null = null
    const first = queue.enqueue(
      'work-1',
      () =>
        new Promise<void>((resolve) => {
          release = resolve
        }),
    )
    await expect(
      queue.enqueue('work-1', async () => undefined),
    ).rejects.toThrow('已有翻译任务')
    release?.()
    await first
  })

  it('不同作品的后续任务会排队执行', async () => {
    const queue = new WorkJobQueue()
    const order: string[] = []
    const first = queue.enqueue('work-1', async () => {
      await new Promise((resolve) => setTimeout(resolve, 10))
      order.push('work-1')
    })
    const second = queue.enqueue('work-2', async () => {
      order.push('work-2')
    })
    await Promise.all([first, second])
    expect(order).toEqual(['work-1', 'work-2'])
  })
})
