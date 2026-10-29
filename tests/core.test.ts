import { describe, it, expect } from 'vitest'
import { KaoyanStore } from '../src/core/store.js'
import { createDefaultConfig } from '../src/core/defaults.js'
import { MemoryFs } from '../src/core/memory-fs.js'
import { validateConfig, validateMistake } from '../src/core/validate.js'
import { computePhase, todayString, daysBetweenDates } from '../src/core/phase.js'
import { isDue, initialReviewDate } from '../src/core/review.js'
import { computeToday, masteryBySubject } from '../src/core/stats.js'

function storeWith() {
  const fs = new MemoryFs()
  const store = new KaoyanStore({ dataRoot: '/ws/.kaoyan', fs })
  return { fs, store }
}

describe('配置', () => {
  it('默认配置带四科，届数可自定义', () => {
    const cfg = createDefaultConfig(28)
    expect(cfg.profile.cohort).toBe(28)
    expect(cfg.subjects.length).toBe(4)
    expect(cfg.subjects.map((s) => s.id)).toEqual(['math2', 'c408', 'eng2', 'pol'])
  })

  it('届数改变会带动考试日期推算', () => {
    const a = createDefaultConfig(27)
    const b = createDefaultConfig(28)
    expect(a.profile.examDate).not.toBe(b.profile.examDate)
  })

  it('换一届重算日期，不是写死', () => {
    // 28 届考研一般在 2027 年 12 月，29 届在 2028 年 12 月
    const c28 = createDefaultConfig(28)
    const c29 = createDefaultConfig(29)
    expect(c28.profile.examDate).toContain('2027')
    expect(c29.profile.examDate).toContain('2028')
  })

  it('校验拒绝缺字段的配置', () => {
    expect(validateConfig({}).ok).toBe(false)
    expect(validateConfig(createDefaultConfig(28)).ok).toBe(true)
  })
})

describe('错题', () => {
  it('错因必填——这是错题本唯一有价值的信息', () => {
    const bad = validateMistake({ subjectId: 'math2', wrongReason: '' })
    expect(bad.ok).toBe(false)
    const good = validateMistake({ subjectId: 'math2', wrongReason: '只想到罗尔定理' })
    expect(good.ok).toBe(true)
  })

  it('写入后能读回，落成 Markdown', async () => {
    const { fs, store } = storeWith()
    const cfg = createDefaultConfig(28)
    const m = await store.createMistake(
      { subjectId: 'math2', source: '660题 P23', tags: [], question: '', wrongReason: '构造辅助函数没想到', correctApproach: '', blocker: '' },
      cfg,
    )
    const all = await store.listMistakes()
    expect(all.length).toBe(1)
    expect(all[0].id).toBe(m.id)
    expect(all[0].wrongReason).toBe('构造辅助函数没想到')

    const raw = await fs.read(`/ws/.kaoyan/mistakes/${m.id}.md`)
    expect(raw?.startsWith('---')).toBe(true)
  })

  it('标记已掌握后不再安排复习', async () => {
    const { store } = storeWith()
    const cfg = createDefaultConfig(28)
    const m = await store.createMistake(
      { subjectId: 'c408', source: '', tags: [], question: '', wrongReason: 'x', correctApproach: '', blocker: '' },
      cfg,
    )
    const done = await store.markReviewed(m.id, cfg, true)
    expect(done?.mastered).toBe(true)
    expect(done?.nextReview).toBeNull()
  })

  it('删除后就查不到', async () => {
    const { store } = storeWith()
    const cfg = createDefaultConfig(28)
    const m = await store.createMistake(
      { subjectId: 'pol', source: '', tags: [], question: '', wrongReason: 'x', correctApproach: '', blocker: '' },
      cfg,
    )
    expect(await store.deleteMistake(m.id)).toBe(true)
    expect((await store.listMistakes()).length).toBe(0)
  })
})

describe('答题记录与统计', () => {
  it('追加记录按月归档成 jsonl', async () => {
    const { fs, store } = storeWith()
    await store.appendSession({ ts: '2026-10-28T10:00:00.000Z', subjectId: 'math2', total: 10, correct: 7, durationMin: 30 })
    const raw = await fs.read('/ws/.kaoyan/sessions/2026-10.jsonl')
    expect(raw?.trim().split('\n').length).toBe(1)
    expect((await store.listSessions()).length).toBe(1)
  })

  it('掌握度按科目聚合', () => {
    const M = (subjectId: string, mastered: boolean) =>
      ({ id: Math.random().toString(36), subjectId, mastered, tags: [] }) as any
    // masteryBySubject 返回 { [subjectId]: { total, mastered } }
    const rows = masteryBySubject([M('math2', true), M('math2', false), M('c408', true)])
    expect(rows.math2?.total).toBe(2)
    expect(rows.math2?.mastered).toBe(1)
    expect(rows.c408?.total).toBe(1)
    expect(rows.pol).toBeUndefined()
  })
})

describe('阶段与到期', () => {
  it('距考试 416 天属于基础期', () => {
    // computePhase(examDate, now: Date)
    const phase = computePhase('2027-12-25', new Date(2026, 10, 4))
    expect(phase.daysLeft).toBe(416)
    expect(phase.phase).toBe('foundation')
  })

  it('临近考试进入冲刺期', () => {
    expect(computePhase('2027-12-25', new Date(2027, 11, 1)).phase).toBe('sprint')
  })

  it('日期差按自然日算，跨月跨年都对', () => {
    expect(daysBetweenDates('2026-12-31', '2027-01-01')).toBe(1)
  })

  it('今日到期判断用当天日期', () => {
    const due = { nextReview: todayString(), mastered: false } as any
    expect(isDue(due, todayString())).toBe(true)
    const future = { nextReview: '2999-01-01', mastered: false } as any
    expect(isDue(future, todayString())).toBe(false)
    const mastered = { nextReview: null, mastered: true } as any
    expect(isDue(mastered, todayString())).toBe(false)
  })

  it('首次复习定在次日', () => {
    expect(initialReviewDate({ intervals: [1, 2, 4, 7, 15, 30] }, '2026-10-28')).toBe('2026-10-29')
  })
})

describe('今日进度', () => {
  it('没有记录时不报错，时长按 0 算', () => {
    const cfg = createDefaultConfig(28)
    const today = computeToday([], [], cfg)
    expect(today.totalHours).toBe(0)
    expect(today.mistakesCount).toBe(0)
  })
})
