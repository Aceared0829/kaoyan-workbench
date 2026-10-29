import type { Mistake } from './types.js'

/**
 * 错题的 Markdown 序列化 / 反序列化。
 *
 * 为什么用 Markdown + frontmatter 而不是 JSON：
 * 人被逼着读 JSON 就不会去改数据了，而错题本恰恰需要你随手补一句。
 * 用 md，你在任何编辑器里都能看到、能改，插件只是给它加了一层视图。
 */

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/

const PLAIN_SAFE = /^[\w\u4e00-\u9fa5./:+@#%\-]+$/

export function yamlEscape(v: string): string {
  if (v === '') return "''"
  // 看起来像数字/布尔的字面量必须加引号，否则读回来类型会变
  const looksLikeScalar = /^(true|false|null|\d+(\.\d+)?)$/i.test(v)
  if (PLAIN_SAFE.test(v) && !looksLikeScalar) return v
  return "'" + v.replace(/'/g, "''") + "'"
}

export function yamlParseValue(raw: string): string {
  const t = raw.trim()
  if (t.startsWith("'") && t.endsWith("'") && t.length >= 2) {
    return t.slice(1, -1).replace(/''/g, "'")
  }
  if (t.startsWith('"') && t.endsWith('"') && t.length >= 2) {
    return t.slice(1, -1).replace(/\\"/g, '"')
  }
  return t
}


/**
 * 解析 [a, 'b,c', d] 这种 YAML 行内列表。
 * 不能直接 split(',')——带引号的值里可能含逗号（如标签 "a,b"）。
 */
export function parseYamlList(raw: string): string[] {
  const inner = raw.trim().replace(/^\[|\]$/g, '')
  if (inner.trim() === '') return []
  const out: string[] = []
  let buf = ''
  let quote: "'" | '"' | null = null
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i]!
    if (quote) {
      buf += ch
      if (ch === quote) {
        // 处理 '' 转义
        if (quote === "'" && inner[i + 1] === "'") {
          buf += "'"
          i++
        } else {
          quote = null
        }
      }
    } else if (ch === "'" || ch === '"') {
      quote = ch as "'" | '"'
      buf += ch
    } else if (ch === ',') {
      out.push(buf)
      buf = ''
    } else {
      buf += ch
    }
  }
  if (buf.trim() !== '') out.push(buf)
  return out.map((s) => yamlParseValue(s)).filter((s) => s.length > 0)
}

export function serializeMistake(m: Mistake): string {
  const fm: string[] = [`id: ${m.id}`, `subjectId: ${m.subjectId}`]
  if (m.groupId) fm.push(`groupId: ${m.groupId}`)
  if (m.chapterId) fm.push(`chapterId: ${m.chapterId}`)
  fm.push(`source: ${yamlEscape(m.source)}`)
  if (m.questionType) fm.push(`questionType: ${yamlEscape(m.questionType)}`)
  if (typeof m.difficulty === 'number') fm.push(`difficulty: ${m.difficulty}`)
  fm.push(`tags: [${m.tags.map((t) => yamlEscape(t)).join(', ')}]`)
  fm.push(`created: ${m.created}`)
  fm.push(`wrongCount: ${m.wrongCount}`)
  fm.push(`reviewCount: ${m.reviewCount}`)
  fm.push(`lastReview: ${m.lastReview ?? 'null'}`)
  fm.push(`nextReview: ${m.nextReview ?? 'null'}`)
  fm.push(`mastered: ${m.mastered}`)

  return [
    '---',
    ...fm,
    '---',
    '',
    '## 题目',
    '',
    m.question.trim() || '（未填写）',
    '',
    '## 我的错误',
    '',
    m.wrongReason.trim() || '（未填写）',
    '',
    '## 正确思路',
    '',
    m.correctApproach.trim() || '（未填写）',
    '',
    '## 卡点',
    '',
    m.blocker.trim() || '（未填写）',
    '',
  ].join('\n')
}

export function parseMistake(text: string, fallbackId = ''): Mistake {
  const m = FRONTMATTER_RE.exec(text)
  if (!m) throw new Error('缺少 YAML frontmatter（文件应以 --- 开头）')
  const fmRaw = m[1] ?? ''
  const body = m[2] ?? ''

  const fm: Record<string, string> = {}
  for (const line of fmRaw.split(/\r?\n/)) {
    const idx = line.indexOf(':')
    if (idx <= 0) continue
    fm[line.slice(0, idx).trim()] = line.slice(idx + 1).trim()
  }

  // 按 ## 小节切正文
  const sections: Record<string, string> = {}
  const parts = body.split(/^##\s+/m).slice(1)
  for (const p of parts) {
    const nl = p.indexOf('\n')
    const title = (nl < 0 ? p : p.slice(0, nl)).trim()
    const content = (nl < 0 ? '' : p.slice(nl + 1)).trim()
    sections[title] = content === '（未填写）' ? '' : content
  }

  const tags = parseYamlList(fm['tags'] ?? '[]')

  const pickStr = (k: string): string | undefined => {
    const v = fm[k]
    if (v === undefined) return undefined
    const parsed = yamlParseValue(v)
    return parsed === '' ? undefined : parsed
  }
  const pickNum = (k: string): number | undefined => {
    const v = fm[k]
    if (v === undefined) return undefined
    const n = Number(yamlParseValue(v))
    return Number.isFinite(n) ? n : undefined
  }
  const pickDate = (k: string): string | null => {
    const v = fm[k]
    if (v === undefined) return null
    const p = yamlParseValue(v)
    return p === 'null' || p === '' ? null : p
  }

  return {
    id: pickStr('id') ?? fallbackId,
    subjectId: pickStr('subjectId') ?? '',
    groupId: pickStr('groupId'),
    chapterId: pickStr('chapterId'),
    source: pickStr('source') ?? '',
    questionType: pickStr('questionType'),
    difficulty: pickNum('difficulty'),
    tags,
    created: pickStr('created') ?? new Date().toISOString(),
    wrongCount: pickNum('wrongCount') ?? 1,
    reviewCount: pickNum('reviewCount') ?? 0,
    lastReview: pickDate('lastReview'),
    nextReview: pickDate('nextReview'),
    mastered: yamlParseValue(fm['mastered'] ?? 'false') === 'true',
    question: sections['题目'] ?? '',
    wrongReason: sections['我的错误'] ?? '',
    correctApproach: sections['正确思路'] ?? '',
    blocker: sections['卡点'] ?? '',
  }
}

/** 生成 id：日期-科目-序号，天然按时间排序，且人能看懂 */
export function makeMistakeId(subjectId: string, date: Date, seq: number): string {
  const y = date.getFullYear()
  const mo = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${mo}-${d}-${subjectId}-${String(seq).padStart(3, '0')}`
}
