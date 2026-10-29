import { describe, it, expect } from 'vitest'
import { KaoyanStore } from '../src/core/store.js'
import { MemoryFs } from '../src/core/memory-fs.js'
import { NOTE_STATUS_LABEL, noteScore, parseNote, serializeNote, makeNoteId } from '../src/core/notes.js'
import type { Note } from '../src/core/notes.js'

function storeWith() {
  const fs = new MemoryFs()
  const store = new KaoyanStore({ dataRoot: '/ws/.kaoyan', fs })
  return { fs, store }
}

describe('知识库 · 序列化', () => {
  const sample: Note = {
    id: '2026-10-28-c408-n001',
    subjectId: 'c408',
    chapterId: 'ds05',
    title: '完全二叉树的最小高度',
    body: '高度为 h 的完全二叉树至少有 2^(h-1) 个结点。',
    pitfalls: '别把完全二叉树的最小高度当成所有二叉树的最小高度。',
    tags: ['树', '高度'],
    status: 'learning',
    mistakeIds: ['2026-10-28-c408-001'],
    created: '2026-10-28T10:00:00.000Z',
    updated: '2026-10-28T10:00:00.000Z',
    reviewCount: 2,
    lastReview: '2026-10-28',
  }

  it('序列化再解析能还原全部字段', () => {
    const back = parseNote(serializeNote(sample), 'fallback')
    expect(back).not.toBeNull()
    expect(back!.id).toBe(sample.id)
    expect(back!.subjectId).toBe('c408')
    expect(back!.chapterId).toBe('ds05')
    expect(back!.title).toBe(sample.title)
    expect(back!.body).toBe(sample.body)
    expect(back!.pitfalls).toBe(sample.pitfalls)
    expect(back!.tags).toEqual(['树', '高度'])
    expect(back!.status).toBe('learning')
    expect(back!.mistakeIds).toEqual(['2026-10-28-c408-001'])
    expect(back!.reviewCount).toBe(2)
  })

  it('坏数据返回 null 而不是抛错', () => {
    expect(parseNote('不是 markdown', 'x')).toBeNull()
    expect(parseNote('---\nid: a\n', 'x')).toBeNull()
    expect(parseNote('', 'x')).toBeNull()
  })

  it('缺 status 时回落到 new', () => {
    const raw = '---\nid: t\nsubject: c408\n---\n\n# 标题\n\n正文\n\n## 易错点\n\n（暂无）\n'
    expect(parseNote(raw, 't')!.status).toBe('new')
  })

  it('id 带日期与序号，便于排序', () => {
    const id = makeNoteId('math2', new Date(2026, 9, 28), 3)
    expect(id).toBe('2026-10-28-math2-n003')
  })
})

describe('知识库 · 存储', () => {
  it('新建后能读回，落成 Markdown', async () => {
    const { fs, store } = storeWith()
    const n = await store.createNote({
      subjectId: 'math2',
      chapterId: 'c02',
      title: '罗尔定理的三个条件',
      body: '闭区间连续、开区间可导、端点等值。',
      pitfalls: '漏掉端点等值。',
      tags: ['中值定理'],
    })
    expect(n.id).toBeTruthy()
    expect(n.status).toBe('new')

    const all = await store.listNotes()
    expect(all.length).toBe(1)
    expect(all[0]!.title).toBe('罗尔定理的三个条件')

    const raw = await fs.read(`/ws/.kaoyan/notes/${n.id}.md`)
    expect(raw?.startsWith('---')).toBe(true)
    expect(raw).toContain('# 罗尔定理的三个条件')
    expect(raw).toContain('## 易错点')
  })

  it('更新只改传入字段，并刷新 updated', async () => {
    const { store } = storeWith()
    const n = await store.createNote({ subjectId: 'c408', title: '原题', body: '原正文' })
    const updated = await store.updateNote(n.id, { status: 'mastered' })
    expect(updated!.status).toBe('mastered')
    expect(updated!.body).toBe('原正文')
    expect(updated!.title).toBe('原题')
    expect(updated!.id).toBe(n.id)
  })

  it('复习一次 reviewCount +1 且记今天', async () => {
    const { store } = storeWith()
    const n = await store.createNote({ subjectId: 'pol', title: '新民主主义革命总路线' })
    const r = await store.reviewNote(n.id)
    expect(r!.reviewCount).toBe(1)
    expect(r!.lastReview).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('删除后查不到', async () => {
    const { store } = storeWith()
    const n = await store.createNote({ subjectId: 'eng2', title: '虚拟语气' })
    expect(await store.deleteNote(n.id)).toBe(true)
    expect((await store.listNotes()).length).toBe(0)
    expect(await store.getNote(n.id)).toBeNull()
  })

  it('单条坏文件不影响整个列表', async () => {
    const { fs, store } = storeWith()
    await store.createNote({ subjectId: 'c408', title: '好的' })
    await fs.write('/ws/.kaoyan/notes/broken.md', '这不是合法格式')
    const all = await store.listNotes()
    expect(all.length).toBe(1)
    expect(all[0]!.title).toBe('好的')
  })
})

describe('知识库 · 掌握度打分', () => {
  const base = (status: Note['status']) =>
    ({ status, tags: [], mistakeIds: [], body: '', pitfalls: '' }) as unknown as Note

  it('各状态基础分', () => {
    expect(noteScore(base('new'), 0)).toBe(0)
    expect(noteScore(base('learning'), 0)).toBe(35)
    expect(noteScore(base('familiar'), 0)).toBe(70)
    expect(noteScore(base('mastered'), 0)).toBe(100)
  })

  it('每挂一道错题扣 12 分，最低 0', () => {
    expect(noteScore(base('mastered'), 1)).toBe(88)
    expect(noteScore(base('mastered'), 3)).toBe(64)
    expect(noteScore(base('learning'), 5)).toBe(0)
  })

  it('明明标了「已掌握」但错题一堆，分数会掉下来——这正是要暴露的', () => {
    const selfDeceived = noteScore(base('mastered'), 4)
    expect(selfDeceived).toBeLessThan(60)
  })

  it('状态标签齐全', () => {
    expect(NOTE_STATUS_LABEL.new).toBe('未学')
    expect(NOTE_STATUS_LABEL.mastered).toBe('已掌握')
  })
})
