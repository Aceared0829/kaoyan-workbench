import type { Mistake, ReviewConfig } from './types.js'
import { todayString, addDays, daysBetweenDates } from './phase.js'

/**
 * 复习调度：按复习次数推进间隔档位。
 *
 * 逻辑很朴素——第一次错过 → 明天复习；复习通过 → 隔 2 天；再通过 → 4 天。
 * 不引入 SM-2 之类复杂算法：你的错题量级（几百道）用固定间隔完全够，
 * 复杂算法带来的收益远小于维护与调试成本。
 *
 * 全部用 YYYY-MM-DD 字符串 + UTC 日运算，不做本地/UTC 混算。
 */

/** 下一次复习日期（基于复习次数取档位） */
export function nextReviewDate(mistake: Mistake, cfg: ReviewConfig, today = todayString()): string {
  const { intervals } = cfg
  if (intervals.length === 0) return today
  const idx = Math.min(mistake.reviewCount, intervals.length - 1)
  const days = intervals[idx] ?? intervals[intervals.length - 1] ?? 1
  return addDays(today, days)
}

/** 新记错题的首次复习日期 */
export function initialReviewDate(cfg: ReviewConfig, today = todayString()): string {
  return addDays(today, cfg.intervals[0] ?? 1)
}

/** 是否该复习了（nextReview ≤ 今天 且未掌握） */
export function isDue(mistake: Mistake, today = todayString()): boolean {
  if (mistake.mastered) return false
  if (!mistake.nextReview) return true
  return daysBetweenDates(mistake.nextReview, today) >= 0
}

/** 距下次复习还有几天（负数表示已过期） */
export function daysUntilReview(mistake: Mistake, today = todayString()): number | null {
  if (!mistake.nextReview) return null
  return daysBetweenDates(today, mistake.nextReview)
}

/** 按科目分组统计待复习数量 */
export function countDueBySubject(mistakes: Mistake[], today = todayString()): Record<string, number> {
  const out: Record<string, number> = {}
  for (const m of mistakes) {
    if (!isDue(m, today)) continue
    out[m.subjectId] = (out[m.subjectId] ?? 0) + 1
  }
  return out
}
