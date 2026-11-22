import { describe, expect, it } from 'vitest'
import {
  detectTextLanguage,
  japanesePlausibilityScore,
  normalizeOcrTextForLanguage,
} from '../src/processing/languageContext'
import {
  buildTranslationRequestBody,
  manualRegion,
} from '../src/platform/translation'
import { buildGlossaryDiscoveryBody } from '../src/platform/glossary'

describe('漫画源语言语境', () => {
  it('从假名识别日语页面', () => {
    expect(
      detectTextLanguage(['好きだなあ', 'Nの番り', 'その香り']),
    ).toBe('japanese')
  })

  it('日语上下文中清除误识别的孤立拉丁字符', () => {
    expect(normalizeOcrTextForLanguage('Nの番り', 'japanese')).toBe(
      'その香り',
    )
    expect(normalizeOcrTextForLanguage('1on1で話す', 'japanese')).toBe(
      '1on1で話す',
    )
    expect(normalizeOcrTextForLanguage('Nの番り', 'japanese')).toBe(
      'その香り',
    )
    expect(normalizeOcrTextForLanguage('女きだなあ', 'japanese')).toBe(
      '好きだなあ',
    )
  })

  it('日语词形比孤立拉丁字符更可信', () => {
    expect(japanesePlausibilityScore('その香り')).toBeGreaterThan(
      japanesePlausibilityScore('Nの番り'),
    )
  })

  it('翻译请求携带日语语境并禁止无依据的英文插入', () => {
    const settings = {
      baseUrl: 'https://api.deepseek.com',
      model: 'deepseek-flash',
      targetLanguage: '简体中文',
      translationInstructions: '',
    }
    const body = buildTranslationRequestBody(
      [{ ...manualRegion(), sourceText: '好きだなあ' }],
      {},
      settings,
    )
    const messages = body.messages as Array<{ content: string }>
    expect(messages[0].content).toContain('sourceLanguage')
    expect(messages[0].content).toContain('日语')
    expect(messages[0].content).toContain('禁止引入原文中没有依据的英文字母')
    expect(messages[1].content).toContain('"sourceLanguage":"japanese"')
  })

  it('术语发现同样携带源语言语境', () => {
    const body = buildGlossaryDiscoveryBody(
      [{ page: 1, sourceText: 'その香り' }],
      {
        baseUrl: 'https://api.deepseek.com',
        model: 'deepseek-flash',
        targetLanguage: '简体中文',
        translationInstructions: '',
      },
    )
    const messages = body.messages as Array<{ content: string }>
    expect(messages[0].content).toContain('源语言语境：日语')
    expect(messages[1].content).toContain('"sourceLanguage":"japanese"')
  })
})
