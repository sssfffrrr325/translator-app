export class WorkJobQueue {
  private readonly active = new Map<string, Promise<unknown>>()
  private tail: Promise<void> = Promise.resolve()

  has(workId: string): boolean {
    return this.active.has(workId)
  }

  enqueue<T>(workId: string, task: () => Promise<T>): Promise<T> {
    if (this.has(workId)) {
      return Promise.reject(
        new Error('本作品已有翻译任务正在运行，请等待当前任务完成。'),
      )
    }
    const promise = this.tail.catch(() => undefined).then(task)
    this.active.set(workId, promise)
    this.tail = promise.then(
      () => undefined,
      () => undefined,
    )
    const cleanup = () => {
      if (this.active.get(workId) === promise) {
        this.active.delete(workId)
      }
    }
    void promise.then(cleanup, cleanup)
    return promise
  }
}
