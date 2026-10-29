/**
 * 知识库：把「知识点」做成可检索的条目，和错题双向关联。
 *
 * 和错题的分工：
 * - 错题（mistake）记录**一次具体的失误**：什么时候、在哪本书、我当时怎么想错的。
 * - 知识库（note）记录**一个知识点本身**：定义、要点、易错、例题。
 *
 * 两者是多对多：一个知识点可以关联多道错题，一道错题也可以挂多个知识点。
 * 关联用错了多少次，决定了这个知识点是不是真薄弱——这比「错题数最多的章节」
 * 精确得多，因为章节粒度太粗。
 *
 * 存储同样走纯文本：.kaoyan/notes/<id>.md
 */

import type { KaoyanConfig } from './types.js'

/** 知识点分类：和错题区分开，这里描述的是「掌握程度」 */
export type NoteStatus = 'new' | 'learning' | 'familiar' | 'mastered'

export interface Note {
  id: string
  subjectId: string
  chapterId?: string
  /** 标题，一句话说清这个知识点是什么 */
  title: string
  /** 正文（Markdown），定义 / 要点 / 推导都可以写 */
  body: string
  /** 易错点，单独拎出来，因为这是最值得反复看的部分 */
  pitfalls: string
  /** 标签 */
  tags: string[]
  /** 掌握程度 */
  status: NoteStatus
  /** 关联的错题 id */
  mistakeIds: string[]
  created: string
  updated: string
  /** 复习次数 */
  reviewCount: number
  /** 上次复习日期 */
  lastReview: string | null
}

export const NOTE_STATUS_LABEL: Record<NoteStatus, string> = {
  new: '未学',
  learning: '在学',
  familiar: '眼熟',
  mastered: '已掌握',
}

/** 生成人类可读的 id：日期 + 科目 + 序号，和错题一致 */
export function makeNoteId(subjectId: string, now: Date, seq: number): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}-${subjectId}-n${String(seq).padStart(3, '0')}`
}

/** 序列化为 Markdown（带 frontmatter），保证用户能直接手改 */
export function serializeNote(n: Note): string {
  const fm = [
    '---',
    `id: ${n.id}`,
    `subject: ${n.subjectId}`,
    ...(n.chapterId ? [`chapter: ${n.chapterId}`] : []),
    `status: ${n.status}`,
    `tags: ${n.tags.join(', ')}`,
    `created: ${n.created}`,
    `updated: ${n.updated}`,
    `reviewCount: ${n.reviewCount}`,
    `lastReview: ${n.lastReview ?? ''}`,
    `mistakes: ${n.mistakeIds.join(', ')}`,
    '---',
    '',
    `# ${n.title}`,
    '',
    n.body.trim(),
    '',
    '## 易错点',
    '',
    n.pitfalls.trim() || '（暂无）',
    '',
  ]
  return fm.join('\n')
}

/** 从 Markdown 反序列化；坏数据返回 null 而不是抛错，避免一条坏记录拖垮整个列表 */
export function parseNote(raw: string, fallbackId: string): Note | null {
  try {
    const text = raw.replace(/\r\n/g, '\n')
    if (!text.startsWith('---\n')) return null
    const end = text.indexOf('\n---', 4)
    if (end < 0) return null
    const head = text.slice(4, end)
    const rest = text.slice(end + 4).replace(/^\n+/, '')

    const meta: Record<string, string> = {}
    for (const line of head.split('\n')) {
      const i = line.indexOf(':')
      if (i < 0) continue
      meta[line.slice(0, i).trim()] = line.slice(i + 1).trim()
    }

    // 标题取第一个 # 行，正文是标题之后到「## 易错点」之前
    const lines = rest.split('\n')
    const titleIdx = lines.findIndex((l) => l.startsWith('# '))
    const title = titleIdx >= 0 ? lines[titleIdx]!.slice(2).trim() : '(无标题)'
    const pitIdx = lines.findIndex((l) => l.trim() === '## 易错点')
    const bodyEnd = pitIdx >= 0 ? pitIdx : lines.length
    const body = lines.slice(titleIdx >= 0 ? titleIdx + 1 : 0, bodyEnd).join('\n').trim()
    const pitfalls = pitIdx >= 0 ? lines.slice(pitIdx + 1).join('\n').trim() : ''

    const split = (v: string | undefined) =>
      (v ?? '').split(',').map((x) => x.trim()).filter((x) => x !== '')

    const status = meta.status as NoteStatus | undefined
    return {
      id: meta.id && meta.id !== '' ? meta.id : fallbackId,
      subjectId: meta.subject ?? '',
      chapterId: meta.chapter && meta.chapter !== '' ? meta.chapter : undefined,
      title,
      body: body === '（暂无）' ? '' : body,
      pitfalls: pitfalls === '（暂无）' ? '' : pitfalls,
      tags: split(meta.tags),
      status: status && status in NOTE_STATUS_LABEL ? status : 'new',
      mistakeIds: split(meta.mistakes),
      created: meta.created ?? '',
      updated: meta.updated ?? '',
      reviewCount: Number(meta.reviewCount) || 0,
      lastReview: meta.lastReview && meta.lastReview !== '' ? meta.lastReview : null,
    }
  } catch {
    return null
  }
}

/** 章节 id → 名字，用于展示 */
export function chapterName(cfg: KaoyanConfig, subjectId: string, chapterId?: string): string {
  if (!chapterId) return ''
  const s = cfg.subjects.find((x) => x.id === subjectId)
  for (const g of s?.groups ?? []) {
    const c = g.chapters.find((x) => x.id === chapterId)
    if (c) return c.name
  }
  return chapterId
}

/** 知识点掌握度打分：0-100，用于展示与排序 */
export function noteScore(n: Note, mistakeCount: number): number {
  const base = { new: 0, learning: 35, familiar: 70, mastered: 100 }[n.status]
  // 每挂一道错题，扣 12 分，最低扣到 0
  return Math.max(0, Math.min(100, base - mistakeCount * 12))
}
