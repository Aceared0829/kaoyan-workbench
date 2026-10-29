import type { Mistake, SessionLog, TodayProgress, KaoyanConfig } from './types.js'
import { isDue } from './review.js'
import { todayString } from './phase.js'

/** 今日进度：从会话记录累加，从错题算待复习数 */
export function computeToday(
  sessions: SessionLog[],
  mistakes: Mistake[],
  cfg: KaoyanConfig,
  now = new Date(),
): TodayProgress {
  const today = todayString(now)
  const bySubject: Record<string, number> = {}
  let totalMin = 0

  for (const s of sessions) {
    if (!s.ts.startsWith(today)) continue
    bySubject[s.subjectId] = (bySubject[s.subjectId] ?? 0) + s.durationMin
    totalMin += s.durationMin
  }

  const hours: Record<string, number> = {}
  for (const [k, v] of Object.entries(bySubject)) hours[k] = Math.round((v / 60) * 10) / 10

  const dow = now.getDay()
  const isWeekend = dow === 0 || dow === 6
  const targetHours = isWeekend ? cfg.budget.weekend : cfg.budget.weekday

  return {
    date: today,
    bySubject: hours,
    totalHours: Math.round((totalMin / 60) * 10) / 10,
    targetHours,
    mistakesCount: mistakes.filter((m) => m.created.startsWith(today)).length,
    dueReviewCount: mistakes.filter((m) => isDue(m, today)).length,
  }
}

/** 按科目统计掌握度：已掌握 / 总数 */
export function masteryBySubject(mistakes: Mistake[]): Record<string, { total: number; mastered: number }> {
  const out: Record<string, { total: number; mastered: number }> = {}
  for (const m of mistakes) {
    const e = out[m.subjectId] ?? { total: 0, mastered: 0 }
    e.total += 1
    if (m.mastered) e.mastered += 1
    out[m.subjectId] = e
  }
  return out
}

/** 按章节统计错题数，用于找薄弱章节 */
export function mistakesByChapter(mistakes: Mistake[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const m of mistakes) {
    const key = `${m.subjectId}/${m.chapterId ?? 'unknown'}`
    out[key] = (out[key] ?? 0) + 1
  }
  return out
}

/** 找 N 个最薄弱的章节（错题最多） */
export function weakestChapters(mistakes: Mistake[], topN = 5): Array<{ key: string; count: number }> {
  return Object.entries(mistakesByChapter(mistakes))
    .sort((a, b) => b[1] - a[1])
    .slice(0, topN)
    .map(([key, count]) => ({ key, count }))
}
