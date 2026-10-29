import type { KaoyanConfig, Mistake, SessionLog } from './types.js'
import { parseMistake, serializeMistake, makeMistakeId } from './markdown.js'
import { initialReviewDate, nextReviewDate } from './review.js'
import { todayString } from './phase.js'
import { type Note, type NoteStatus, parseNote, serializeNote, makeNoteId } from './notes.js'

/**
 * 文件系统适配器。核心库不直接 import node:fs——
 * 一是为了能在浏览器/测试环境跑，二是为了测试时能塞内存实现。
 */
export interface FileAdapter {
  read(path: string): Promise<string | null>
  write(path: string, content: string): Promise<void>
  list(dir: string, ext?: string): Promise<string[]>
  exists(path: string): Promise<boolean>
  mkdir(path: string): Promise<void>
  remove(path: string): Promise<void>
}

export interface StoreOptions {
  /** 数据根目录（即 .kaoyan 的绝对路径） */
  dataRoot: string
  fs: FileAdapter
  now?: () => Date
}

const CONFIG_FILE = 'config.json'
const MISTAKE_DIR = 'mistakes'
const SESSION_DIR = 'sessions'
const NOTE_DIR = 'notes'
const META_FILE = 'meta.json'

/** 当前数据格式版本，升级时用于迁移 */
export const DATA_VERSION = 1

export class KaoyanStore {
  private readonly root: string
  private readonly fs: FileAdapter
  private readonly now: () => Date

  constructor(opts: StoreOptions) {
    this.root = opts.dataRoot.replace(/[\\/]+$/, '')
    this.fs = opts.fs
    this.now = opts.now ?? (() => new Date())
  }

  private p(...parts: string[]): string {
    return [this.root, ...parts].join('/')
  }

  // ── 配置 ──

  async readConfig(): Promise<KaoyanConfig | null> {
    const raw = await this.fs.read(this.p(CONFIG_FILE))
    if (raw === null) return null
    return JSON.parse(raw) as KaoyanConfig
  }

  async writeConfig(cfg: KaoyanConfig): Promise<void> {
    await this.fs.mkdir(this.root)
    await this.fs.write(this.p(CONFIG_FILE), JSON.stringify(cfg, null, 2) + '\n')
  }

  async ensureConfig(factory: () => KaoyanConfig): Promise<KaoyanConfig> {
    const existing = await this.readConfig()
    if (existing) return existing
    const fresh = factory()
    await this.writeConfig(fresh)
    await this.writeMeta({ dataVersion: DATA_VERSION, createdAt: this.now().toISOString() })
    return fresh
  }

  // ── 错题 ──

  async listMistakes(): Promise<Mistake[]> {
    const dir = this.p(MISTAKE_DIR)
    const files = await this.fs.list(dir, '.md')
    const out: Mistake[] = []
    for (const f of files) {
      const raw = await this.fs.read(`${dir}/${f}`)
      if (raw === null) continue
      try {
        out.push(parseMistake(raw, f.replace(/\.md$/, '')))
      } catch {
        // 单文件坏了不能拖垮整个列表——跳过
      }
    }
    out.sort((a, b) => (a.created < b.created ? 1 : a.created > b.created ? -1 : 0))
    return out
  }

  async saveMistake(m: Mistake): Promise<string> {
    const dir = this.p(MISTAKE_DIR)
    await this.fs.mkdir(dir)
    await this.fs.write(`${dir}/${m.id}.md`, serializeMistake(m))
    return m.id
  }

  async createMistake(
    input: Omit<Mistake, 'id' | 'created' | 'wrongCount' | 'reviewCount' | 'lastReview' | 'nextReview' | 'mastered'>,
    cfg: KaoyanConfig,
  ): Promise<Mistake> {
    const now = this.now()
    const today = todayString(now)
    const existing = await this.fs.list(this.p(MISTAKE_DIR), '.md')
    const seq = existing.filter((f) => f.startsWith(`${today}-`)).length + 1
    const mistake: Mistake = {
      ...input,
      id: makeMistakeId(input.subjectId, now, seq),
      created: now.toISOString(),
      wrongCount: 1,
      reviewCount: 0,
      lastReview: null,
      nextReview: initialReviewDate(cfg.review, today),
      mastered: false,
    }
    await this.saveMistake(mistake)
    return mistake
  }

  async markReviewed(id: string, cfg: KaoyanConfig, mastered = false): Promise<Mistake | null> {
    const all = await this.listMistakes()
    const target = all.find((m) => m.id === id)
    if (!target) return null
    const today = todayString(this.now())
    const updated: Mistake = {
      ...target,
      reviewCount: target.reviewCount + 1,
      lastReview: today,
      mastered,
      nextReview: mastered ? null : nextReviewDate({ ...target, reviewCount: target.reviewCount + 1 }, cfg.review, today),
    }
    await this.saveMistake(updated)
    return updated
  }

  async deleteMistake(id: string): Promise<boolean> {
    const path = `${this.p(MISTAKE_DIR)}/${id}.md`
    if (!(await this.fs.exists(path))) return false
    await this.fs.remove(path)
    return true
  }

  // ── 答题记录 ──

  async appendSession(log: SessionLog): Promise<void> {
    const dir = this.p(SESSION_DIR)
    await this.fs.mkdir(dir)
    const month = log.ts.slice(0, 7)
    const file = `${dir}/${month}.jsonl`
    const prev = (await this.fs.read(file)) ?? ''
    await this.fs.write(file, prev + JSON.stringify(log) + '\n')
  }

  async listSessions(month?: string): Promise<SessionLog[]> {
    const dir = this.p(SESSION_DIR)
    const files = await this.fs.list(dir, '.jsonl')
    const out: SessionLog[] = []
    for (const f of files) {
      if (month && !f.startsWith(month)) continue
      const raw = await this.fs.read(`${dir}/${f}`)
      if (!raw) continue
      for (const line of raw.split('\n')) {
        if (!line.trim()) continue
        try {
          out.push(JSON.parse(line) as SessionLog)
        } catch {
          /* 单行坏了跳过 */
        }
      }
    }
    return out.sort((a, b) => (a.ts < b.ts ? -1 : 1))
  }

  // ── meta ──

  async readMeta(): Promise<{ dataVersion: number; createdAt: string } | null> {
    const raw = await this.fs.read(this.p(META_FILE))
    if (!raw) return null
    try {
      return JSON.parse(raw)
    } catch {
      return null
    }
  }

  async writeMeta(meta: { dataVersion: number; createdAt: string }): Promise<void> {
    await this.fs.mkdir(this.root)
    await this.fs.write(this.p(META_FILE), JSON.stringify(meta, null, 2) + '\n')
  }

  // ── 知识库 ──

  async listNotes(): Promise<Note[]> {
    const dir = this.p(NOTE_DIR)
    const files = await this.fs.list(dir, '.md')
    const out: Note[] = []
    for (const f of files) {
      const raw = await this.fs.read(`${dir}/${f}`)
      if (raw === null) continue
      const n = parseNote(raw, f.replace(/\.md$/, ''))
      if (n) out.push(n)
    }
    out.sort((a, b) => (a.updated < b.updated ? 1 : a.updated > b.updated ? -1 : 0))
    return out
  }

  async getNote(id: string): Promise<Note | null> {
    const raw = await this.fs.read(`${this.p(NOTE_DIR)}/${id}.md`)
    return raw === null ? null : parseNote(raw, id)
  }

  async saveNote(n: Note): Promise<void> {
    const dir = this.p(NOTE_DIR)
    await this.fs.mkdir(dir)
    await this.fs.write(`${dir}/${n.id}.md`, serializeNote(n))
  }

  async createNote(
    input: {
      subjectId: string
      chapterId?: string
      title: string
      body?: string
      pitfalls?: string
      tags?: string[]
      status?: NoteStatus
      mistakeIds?: string[]
    },
  ): Promise<Note> {
    const now = this.now()
    const today = todayString(now)
    const existing = await this.fs.list(this.p(NOTE_DIR), '.md')
    const seq = existing.filter((f) => f.startsWith(`${today}-${input.subjectId}-n`)).length + 1
    const note: Note = {
      id: makeNoteId(input.subjectId, now, seq),
      subjectId: input.subjectId,
      ...(input.chapterId ? { chapterId: input.chapterId } : {}),
      title: input.title.trim(),
      body: input.body ?? '',
      pitfalls: input.pitfalls ?? '',
      tags: input.tags ?? [],
      status: input.status ?? 'new',
      mistakeIds: input.mistakeIds ?? [],
      created: now.toISOString(),
      updated: now.toISOString(),
      reviewCount: 0,
      lastReview: null,
    }
    await this.saveNote(note)
    return note
  }

  /** 更新知识点：只覆盖传入的字段，updated 自动刷新 */
  async updateNote(
    id: string,
    patch: Partial<Omit<Note, 'id' | 'created'>>,
  ): Promise<Note | null> {
    const current = await this.getNote(id)
    if (!current) return null
    const next: Note = { ...current, ...patch, id: current.id, created: current.created, updated: this.now().toISOString() }
    await this.saveNote(next)
    return next
  }

  /** 标记复习一次：reviewCount +1，日期记今天 */
  async reviewNote(id: string): Promise<Note | null> {
    const current = await this.getNote(id)
    if (!current) return null
    const today = todayString(this.now())
    return this.updateNote(id, { reviewCount: current.reviewCount + 1, lastReview: today })
  }

  async deleteNote(id: string): Promise<boolean> {
    const path = `${this.p(NOTE_DIR)}/${id}.md`
    if (!(await this.fs.exists(path))) return false
    await this.fs.remove(path)
    return true
  }

  get dataRoot(): string {
    return this.root
  }
}
