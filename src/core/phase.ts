import type { PhaseInfo, Phase } from './types.js'

/**
 * 阶段阈值（天）。这三个数是「学习节奏」而不是「考试规则」，
 * 换届数、换目标分数时可以调，所以集中在常量里。
 */
export const PHASE_THRESHOLD = {
  /** ≥ 该天数算基础期 */
  foundation: 200,
  /** ≥ 该天数算强化期，低于则进入冲刺期 */
  intensive: 90,
} as const

/**
 * 时区约定（踩过坑，写在这里防止再犯）：
 * - 所有 YYYY-MM-DD 字符串在内部一律当成「UTC 零点的日期」处理，
 *   用 Date.UTC 构造、用 getUTC* 读回，格式与解析严格对称。
 * - 「今天」是本地概念（用户在北京时间 23:50 记的错题算今天），
 *   所以取今天必须用本地 getFullYear/getMonth/getDate。
 * 两者混用会产生「明明今天记的，复习日期却是昨天」这种差一天 bug。
 */

/** 今天的本地日期串 YYYY-MM-DD */
export function todayString(now = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** 把 YYYY-MM-DD 解析成 UTC 零点的 Date；无效则抛错 */
export function parseDate(iso: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) throw new Error(`日期格式应为 YYYY-MM-DD，收到：${iso}`)
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  if (Number.isNaN(d.getTime())) throw new Error(`无效日期：${iso}`)
  if (d.getUTCMonth() !== Number(m[2]) - 1 || d.getUTCDate() !== Number(m[3])) {
    throw new Error(`无效日期（月日越界）：${iso}`)
  }
  return d
}

/** 把 UTC 零点的 Date 格式化回 YYYY-MM-DD（与 parseDate 对称） */
export function formatDate(d: Date): string {
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** 日期串加减天数，全程在 UTC 域里算，不受夏令时影响 */
export function addDays(iso: string, days: number): string {
  const d = parseDate(iso)
  d.setUTCDate(d.getUTCDate() + days)
  return formatDate(d)
}

/** 两个日期串相差的天数（to - from） */
export function daysBetweenDates(fromIso: string, toIso: string): number {
  return Math.round((parseDate(toIso).getTime() - parseDate(fromIso).getTime()) / 86400000)
}

/** 两个 Date 之间相差的整天数（按本地日历日算） */
export function daysBetween(from: Date, to: Date): number {
  const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())
  const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate())
  return Math.round((b - a) / 86400000)
}

/**
 * 推算默认考试日期：12 月倒数第二个周六。
 * 这是国内考研初试的惯例规律，不是官方承诺，所以 UI 上必须标注「已推算」。
 */
export function inferExamDate(cohort: number, today = new Date()): string {
  const graduateYear = 2000 + cohort
  const examYear = graduateYear - 1
  const dec1 = new Date(Date.UTC(examYear, 11, 1))
  const dow = dec1.getUTCDay()
  const firstSaturday = 1 + ((6 - dow + 7) % 7)
  const saturdays: number[] = []
  for (let d = firstSaturday; d <= 31; d += 7) saturdays.push(d)
  const pick = saturdays[saturdays.length - 2] ?? saturdays[saturdays.length - 1] ?? 25
  return `${examYear}-12-${String(pick).padStart(2, '0')}`
}

export function computePhase(examDate: string, now = new Date()): PhaseInfo {
  const daysLeft = daysBetweenDates(todayString(now), examDate)
  let phase: Phase
  let label: string
  if (daysLeft >= PHASE_THRESHOLD.foundation) {
    phase = 'foundation'
    label = '基础期'
  } else if (daysLeft >= PHASE_THRESHOLD.intensive) {
    phase = 'intensive'
    label = '强化期'
  } else {
    phase = 'sprint'
    label = '冲刺期'
  }
  return { phase, label, week: 1, daysLeft }
}
