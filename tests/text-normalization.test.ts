import { describe, expect, it } from 'vitest'
import {
  normalizeOcrBubbleText,
  normalizeTranslatedBubbleText,
} from '../src/processing/textNormalization'

describe('气泡文本规范化', () => {
  it('清除 OCR 前缀并合并同一文字的重复读数', () => {
    const normalized = normalizeOcrBubbleText(
      [
        '|だって…:',
        ':…「その人から貰った物を、',
        ':自然な行動ですし:',
        ':自然な行重',
        ':贈り物をi',
        ':贈り物を適切に活用じている',
      ].join('\n'),
    )

    expect(normalized).toBe(
      [
        'だって…',
        '…「その人から貰った物を、',
        '自然な行動ですし',
        '贈り物を適切に活用じている',
      ].join('\n'),
    )
  })

  it('中文分行不再插入空格，并清除重复译文碎片', () => {
    const normalized = normalizeTranslatedBubbleText(
      [
        '因为……',
        '“……在见那个人的场合，',
        '使用从那个人那里收到的东西”',
        '是……',
        '和那个人……',
        '自然的行为，',
        '……自然的行为',
        '把礼物',
        '把礼物恰当地活用起来',
        '是合理的',
        '可以说是合理的选择',
      ].join('\n'),
    )

    expect(normalized).toContain('是……和那个人……自然的行为')
    expect(normalized).toContain('把礼物恰当地活用起来')
    expect(normalized).not.toContain('自然的行为……自然的行为')
    expect(normalized).not.toContain('把礼物把礼物')
    expect(normalized).not.toContain(' ')
  })

  it('保留英文单词之间的空格', () => {
    expect(
      normalizeTranslatedBubbleText('Hello\nworld\nGoodbye'),
    ).toBe('Hello world Goodbye')
  })

  it('短标签保留更完整的 OCR 读数', () => {
    expect(
      normalizeTranslatedBubbleText('脑内里奥\n脑内里'),
    ).toBe('脑内里奥')
  })
})
