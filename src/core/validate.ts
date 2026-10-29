import type { KaoyanConfig, Mistake } from './types.js'

/** 校验结果：错误可累积，一次报全，不让用户修一个跑一次 */
export interface ValidationResult {
  ok: boolean
  errors: string[]
}

function chk(cond: unknown, msg: string, errors: string[]): void {
  if (!cond) errors.push(msg)
}

export function validateConfig(cfg: unknown): ValidationResult {
  const errors: string[] = []
  if (!cfg || typeof cfg !== 'object') {
    return { ok: false, errors: ['配置不是一个对象'] }
  }
  const c = cfg as Partial<KaoyanConfig>

  chk(c.schema === 'kaoyan.config.v1', `schema 应为 kaoyan.config.v1，收到：${String(c.schema)}`, errors)

  const p = c.profile
  if (!p || typeof p !== 'object') {
    errors.push('缺少 profile')
  } else {
    // 届数写成 28（2028 年毕业），不是 2028
    chk(
      typeof p.cohort === 'number' && Number.isInteger(p.cohort) && p.cohort >= 20 && p.cohort <= 99,
      'profile.cohort 应为两位数届数（28 届写 28，不是 2028）',
      errors,
    )
    chk(typeof p.examDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.examDate), 'profile.examDate 应为 YYYY-MM-DD', errors)
    if (p.examDate) {
      const y = Number(String(p.examDate).slice(0, 4))
      const expExamYear = (typeof p.cohort === 'number' ? 2000 + p.cohort : 0) - 1
      if (expExamYear && y !== expExamYear) {
        errors.push(`考试日期年份 ${y} 与届数 ${p.cohort} 不符（${p.cohort} 届应在 ${expExamYear} 年 12 月考试）`)
      }
    }
  }

  const subs = c.subjects
  if (!Array.isArray(subs) || subs.length === 0) {
    errors.push('subjects 至少要有 1 个科目')
  } else {
    const ids = new Set<string>()
    const colors = new Set<string>()
    for (const [i, s] of subs.entries()) {
      if (!s || typeof s !== 'object') {
        errors.push(`subjects[${i}] 不是对象`)
        continue
      }
      chk(typeof s.id === 'string' && s.id.length > 0, `subjects[${i}].id 不能为空`, errors)
      if (ids.has(s.id)) errors.push(`subjects 里 id 重复：${s.id}`)
      ids.add(s.id)
      chk(typeof s.name === 'string' && s.name.length > 0, `subjects[${i}].name 不能为空`, errors)
      chk(typeof s.fullScore === 'number' && s.fullScore > 0, `subjects[${i}].fullScore 应为正数`, errors)
      chk(/^#[0-9A-Fa-f]{6}$/.test(s.color ?? ''), `subjects[${i}].color 应为 #RRGGBB`, errors)
      if (s.color) {
        if (colors.has(s.color)) errors.push(`科目颜色重复：${s.color}，建议每科不同色`)
        colors.add(s.color)
      }
      if (!Array.isArray(s.groups)) errors.push(`subjects[${i}].groups 应为数组`)
      else {
        const chIds = new Set<string>()
        for (const g of s.groups) {
          if (!g.id || !g.name) errors.push(`subjects[${i}] 的分组缺 id 或 name`)
          for (const ch of g.chapters ?? []) {
            if (!ch.id || !ch.name) errors.push(`科目 ${s.id} 的章节缺 id 或 name`)
            if (chIds.has(ch.id)) errors.push(`科目 ${s.id} 内章节 id 重复：${ch.id}`)
            chIds.add(ch.id)
          }
        }
      }
    }
  }

  if (c.review) {
    chk(Array.isArray(c.review.intervals) && c.review.intervals.length > 0, 'review.intervals 应为非空数组', errors)
    if (Array.isArray(c.review.intervals)) {
      for (const v of c.review.intervals) {
        if (!Number.isInteger(v) || v <= 0) errors.push(`复习间隔必须是正整数，收到：${v}`)
      }
    }
  }

  return { ok: errors.length === 0, errors }
}

export function validateMistake(m: Partial<Mistake>): ValidationResult {
  const errors: string[] = []
  chk(typeof m.subjectId === 'string' && m.subjectId.length > 0, 'subjectId 不能为空', errors)
  // 错因必填：这是错题本唯一有价值的信息，不填等于白记
  chk(typeof m.wrongReason === 'string' && m.wrongReason.trim().length > 0, '错因（wrongReason）必填——写清「我错在哪」', errors)
  chk(typeof m.wrongReason === 'string' && m.wrongReason.length <= 500, '错因不要超过 500 字，写要点即可', errors)
  return { ok: errors.length === 0, errors }
}
