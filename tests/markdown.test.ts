import { describe, it, expect } from 'vitest'
import { splitGenuiFences, hasGenuiFence, isComponent } from '../src/client/markdown.js'

describe('genUI 围栏切分', () => {
  it('纯 Markdown 只有一个文本段', () => {
    const segs = splitGenuiFences('# 标题\n\n正文 **加粗**')
    expect(segs).toHaveLength(1)
    expect(segs[0]!.kind).toBe('md')
  })

  it('围栏被切出来，前后文本各成一段', () => {
    const src = [
      '前面的话',
      '',
      '```dsh-ui',
      '{"title":"示例"}',
      '```',
      '',
      '后面的话',
    ].join('\n')
    const segs = splitGenuiFences(src)
    expect(segs.map((s) => s.kind)).toEqual(['md', 'genui', 'md'])
    expect((segs[1] as any).raw.trim()).toBe('{"title":"示例"}')
  })

  it('围栏在开头时不留空文本段', () => {
    const src = '```dsh-ui\n{"a":1}\n```\n后文'
    const segs = splitGenuiFences(src)
    expect(segs.map((s) => s.kind)).toEqual(['genui', 'md'])
  })

  it('围栏在结尾时不留空文本段', () => {
    const src = '前文\n\n```dsh-ui\n{"a":1}\n```'
    const segs = splitGenuiFences(src)
    expect(segs.map((s) => s.kind)).toEqual(['md', 'genui'])
  })

  it('多个围栏按顺序编号', () => {
    const src = '```dsh-ui\n{"a":1}\n```\n中间\n```dsh-ui\n{"b":2}\n```'
    const segs = splitGenuiFences(src)
    expect(segs.map((s) => s.kind)).toEqual(['genui', 'md', 'genui'])
    expect((segs[0] as any).index).toBe(0)
    expect((segs[2] as any).index).toBe(1)
  })

  it('普通代码围栏不会被误当成 dsh-ui', () => {
    const src = '```ts\nconst a = 1\n```'
    const segs = splitGenuiFences(src)
    expect(segs).toHaveLength(1)
    expect(segs[0]!.kind).toBe('md')
  })

  it('大小写不匹配不算围栏（语言标记是严格的小写 dsh-ui）', () => {
    const src = '```DSH-UI\n{}\n```'
    const segs = splitGenuiFences(src)
    expect(segs.every((s) => s.kind === 'md')).toBe(true)
  })

  it('空字符串返回空数组', () => {
    expect(splitGenuiFences('')).toHaveLength(0)
    expect(splitGenuiFences('   \n  ')).toHaveLength(0)
  })

  it('hasGenuiFence 能正确判断', () => {
    expect(hasGenuiFence('```dsh-ui\n{}\n```')).toBe(true)
    expect(hasGenuiFence('```ts\nx\n```')).toBe(false)
    expect(hasGenuiFence('# 纯文本')).toBe(false)
  })

  it('连续调用 hasGenuiFence 不受上一次 lastIndex 影响', () => {
    const withFence = '```dsh-ui\n{"a":1}\n```'
    expect(hasGenuiFence(withFence)).toBe(true)
    expect(hasGenuiFence(withFence)).toBe(true)
    expect(hasGenuiFence('无围栏')).toBe(false)
    expect(hasGenuiFence(withFence)).toBe(true)
  })

  it('围栏里有换行和缩进的 JSON 也能取出原文', () => {
    const src = '```dsh-ui\n{\n  "title": "x",\n  "items": []\n}\n```'
    const segs = splitGenuiFences(src)
    expect(segs).toHaveLength(1)
    expect((segs[0] as any).raw).toContain('"title": "x"')
  })
})

describe('组件识别（React.memo 是 object 不是 function）', () => {
  it('普通函数组件可识别', () => {
    expect(isComponent(function F() {})).toBe(true)
    expect(isComponent(() => null)).toBe(true)
    expect(isComponent(class C {})).toBe(true)
  })

  it('React.memo 包装的组件可识别——这正是 MarkdownText 的形态', () => {
    expect(isComponent({ $$typeof: Symbol.for('react.memo'), type: () => null })).toBe(true)
  })

  it('forwardRef / lazy 可识别', () => {
    expect(isComponent({ $$typeof: Symbol.for('react.forward_ref'), render: () => null })).toBe(true)
    expect(isComponent({ $$typeof: Symbol.for('react.lazy'), _payload: {} })).toBe(true)
  })

  it('非组件一律拒绝', () => {
    expect(isComponent(undefined)).toBe(false)
    expect(isComponent(null)).toBe(false)
    expect(isComponent(42)).toBe(false)
    expect(isComponent('MarkdownText')).toBe(false)
    expect(isComponent({ foo: 1 })).toBe(false)
    expect(isComponent([1, 2])).toBe(false)
  })
})
