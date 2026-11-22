import { describe, expect, it } from 'vitest'
import { buildVisualContext } from '../src/platform/visualContext'

describe('本地视觉语境提示', () => {
  it('把办公室标签转换为场景和词汇参考', () => {
    const context = buildVisualContext({
      labels: [
        { text: 'Office', confidence: 0.91 },
        { text: 'Cartoon', confidence: 0.87 },
      ],
      faces: [],
      analyzedAt: '',
    })
    expect(context.sceneHints).toContain('办公室或职场环境')
    expect(context.sceneHints).toContain('黑白漫画或插画')
    expect(context.vocabularyHints.join('')).toContain('职场')
  })

  it('多人微笑和闭眼会形成语气提示', () => {
    const context = buildVisualContext({
      labels: [],
      faces: [
        {
          x: 0.1,
          y: 0.2,
          width: 0.1,
          height: 0.1,
          smilingProbability: 0.9,
          leftEyeOpenProbability: 0.1,
          rightEyeOpenProbability: 0.1,
        },
        {
          x: 0.6,
          y: 0.2,
          width: 0.1,
          height: 0.1,
          smilingProbability: 0.1,
          leftEyeOpenProbability: 0.9,
          rightEyeOpenProbability: 0.9,
        },
      ],
      analyzedAt: '',
    })
    expect(context.sceneHints).toContain('画面中检测到 2 张人物面部')
    expect(context.sceneHints).toContain('1 张面部呈现微笑表情')
    expect(context.sceneHints).toContain('1 张面部可能闭眼或低头')
    expect(context.sceneHints).toContain(
      '多人同框时注意说话人、代词指向和人物关系',
    )
  })

  it('视觉模型无结果时仍返回稳定的空上下文', () => {
    const context = buildVisualContext(undefined)
    expect(context.labels).toEqual([])
    expect(context.faces).toEqual([])
    expect(context.sceneHints).toEqual([])
    expect(context.analyzedAt).not.toBe('')
  })
})
