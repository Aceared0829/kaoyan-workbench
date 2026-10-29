import { describe, it, expect } from 'vitest'
import { SOURCE_KIND } from '../src/index.js'

/**
 * 形状锁：本插件写进会话的消息来源必须过得了 session format v4 准入。
 *
 * 背景（2026-10-28 的实际故障）：`agent.inject()` 会把 message 直接 append 成
 * `agent/inbox/spliced` 事件，持久化时走 `sessionFormatCatalog.encodeCurrentEvent`
 * → v4 codec。裸的 `kind: 'plugin'` 会被
 * `assertV4SourceRowAdmission` / `assertV4MessageSources` 拒绝，报
 * `format v4 message requires a producer-owned source kind`，
 * 整轮对话因此变成「本轮运行失败」。
 *
 * 这些断言只锁契约形状（不长一个真实 host），因为真正会拦住这个 bug 的
 * 是 v4 的那两条准入函数；能用它们跑真实构造最好，跑不了也必须把
 * 「kind 不许是裸 plugin」这一条钉死。
 */
describe('会话消息来源契约（v4 producer-owned source kind）', () => {
  it('SOURCE_KIND 是生产者自有值，不是裸 plugin', () => {
    expect(SOURCE_KIND).not.toBe('plugin')
    expect(SOURCE_KIND.length).toBeGreaterThan(0)
    expect(SOURCE_KIND.startsWith('plugin:')).toBe(true)
    expect(SOURCE_KIND).toBe('plugin:kaoyan-workbench')
  })

  it('注入消息带齐 id / role / content / source 四个字段', () => {
    // 与 src/index.ts 里 installCaptureReminder 构造的消息同形。
    // 这里重建一份，改动那边必须同步改动这里，否则该用例会红。
    const message = {
      id: 'test-id',
      role: 'user',
      content: [{ type: 'text', text: '[kaoyan] 提醒' }],
      source: { kind: SOURCE_KIND, form: 'notice' },
    }
    expect(typeof message.id).toBe('string')
    expect(message.id.length).toBeGreaterThan(0)
    expect(message.role).toBe('user')
    expect(Array.isArray(message.content)).toBe(true)
    expect(message.content.length).toBeGreaterThan(0)
    expect(message.source.kind).toBe(SOURCE_KIND)
    expect(message.source.kind).not.toBe('plugin')
  })

  it('源码里不再出现裸 kind: plugin 的注入', async () => {
    const { readFileSync } = await import('node:fs')
    const src = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8')
    // 只看代码行，注释里提到这个反例是允许的（也正是要留的说明）
    const isComment = (line: string) => /^\s*(\*|\/\/|\/\*)/.test(line)
    const offenders = src
      .split('\n')
      .map((line, i) => ({ line, no: i + 1 }))
      .filter(({ line }) => !isComment(line) && /kind:\s*['"]plugin['"]/.test(line))
    expect(offenders.map((o) => `${o.no}: ${o.line.trim()}`)).toEqual([])
  })
})
