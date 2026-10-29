import { Component, useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { KaoyanConfig, Mistake, TodayProgress, PhaseInfo, Subject } from '../core/types.js'
import type { Note, NoteStatus } from '../core/notes.js'
import { NOTE_STATUS_LABEL, chapterName, noteScore } from '../core/notes.js'
import { computePhase, todayString, daysBetweenDates } from '../core/phase.js'
import { isDue, daysUntilReview } from '../core/review.js'
import { computeToday, masteryBySubject } from '../core/stats.js'
import { validateMistake } from '../core/validate.js'
import { PANEL_CSS } from './styles.js'
import { useAccountProfile } from './account.js'
import { NoteMarkdown } from './markdown.js'
import type { BindingInfo, BindingRow } from './bridge.js'
import {
  IconPlus, IconGear, IconCalendar, IconList, IconChart, IconBack, IconCheck,
  IconUser, IconFolder, IconClock, IconInfo, IconBook,
} from './icons.js'

/** 面板与宿主的数据桥：由 host 侧注入，实现读写文件 */
export interface KaoyanBridge {
  loadConfig(): Promise<KaoyanConfig | null>
  saveConfig(cfg: KaoyanConfig): Promise<void>
  listMistakes(): Promise<Mistake[]>
  createMistake(input: {
    subjectId: string
    groupId?: string
    chapterId?: string
    source: string
    tags: string[]
    question: string
    wrongReason: string
    correctApproach: string
    blocker: string
  }): Promise<Mistake>
  markReviewed(id: string, mastered: boolean): Promise<void>
  /** 删除一道错题（可选：老 bridge 没实现时面板不显示删除入口） */
  deleteMistake?(id: string): Promise<void>
  listSessions(): Promise<Array<{ ts: string; subjectId: string; total: number; correct: number; durationMin: number }>>
  /** 首次运行：写默认配置 */
  bootstrap(cohort: number, subjectPreset: string): Promise<KaoyanConfig>
  /** 在侧边栏编辑器打开某个错题文件 */
  openMistake(id: string): void

  // ── 知识库（可选：老 bridge 没实现时知识库页签不显示）──
  listNotes?(): Promise<Note[]>
  createNote?(input: {
    subjectId: string
    chapterId?: string
    title: string
    body?: string
    pitfalls?: string
    tags?: string[]
    status?: NoteStatus
    mistakeIds?: string[]
  }): Promise<Note>
  updateNote?(id: string, patch: Partial<Omit<Note, 'id' | 'created'>>): Promise<Note>
  reviewNote?(id: string): Promise<void>
  deleteNote?(id: string): Promise<void>

  // ── 工作区绑定（可选：老 bridge 没实现时设置页不显示绑定区）──
  getBinding?(): Promise<BindingInfo>
  bindWorkspace?(path: string, title?: string): Promise<BindingRow[]>
  unbindWorkspace?(path: string): Promise<BindingRow[]>
}


/** 错误边界：面板内部任何渲染异常都在这里兜住，显示可读信息而不是白屏 */
class KwErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  constructor(props: { children: ReactNode }) {
    super(props)
    this.state = { error: null }
  }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  componentDidCatch(error: Error) {
    console.error('[kaoyan] 面板渲染异常', error)
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 16, fontSize: 12, lineHeight: 1.7, color: 'var(--dsw-alias-label-secondary, #5b616e)' }}>
          <div style={{ fontWeight: 600, marginBottom: 6, color: 'var(--dsw-alias-state-error-primary, #ec1313)' }}>
            面板出错了
          </div>
          <div style={{ marginBottom: 10 }}>{this.state.error.message}</div>
          <button
            className="kw-btn kw-ghost"
            onClick={() => this.setState({ error: null })}
            style={{ width: 'auto', padding: '6px 14px' }}
          >
            重试
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

type TabKey = 'today' | 'notes' | 'all' | 'stats' | 'settings'

function pct(a: number, b: number): number {
  if (b <= 0) return 0
  return Math.max(0, Math.min(100, Math.round((a / b) * 100)))
}

export interface PanelInitialData {
  config?: KaoyanConfig
  mistakes?: Mistake[]
  sessions?: Array<{ ts: string; subjectId: string; total: number; correct: number; durationMin: number }>
  /** 仅静态渲染用：直接给出绑定状态（SSR 下 useEffect 不跑） */
  binding?: BindingInfo
}

export interface PanelProps {
  bridge: KaoyanBridge
  /**
   * 预置数据。给了就不走 bridge 的首屏加载——
   * 静态渲染（SSR / 预览）和组件测试都靠它，避免卡在骨架屏。
   */
  initial?: PanelInitialData
  /** 初始标签页，预览时方便直出某一页 */
  initialTab?: TabKey
}

export function KaoyanPanel({ bridge, initial, initialTab }: PanelProps) {
  const hasInitial = initial !== undefined && initial.config !== undefined
  const [cfg, setCfg] = useState<KaoyanConfig | null>(initial?.config ?? null)
  const [mistakes, setMistakes] = useState<Mistake[]>(initial?.mistakes ?? [])
  const [sessions, setSessions] = useState<Array<{ ts: string; subjectId: string; total: number; correct: number; durationMin: number }>>(initial?.sessions ?? [])
  const [notes, setNotes] = useState<Note[]>([])
  const [tab, setTab] = useState<TabKey>(initialTab ?? 'today')
  const [loading, setLoading] = useState(!hasInitial)
  const [sheet, setSheet] = useState(false)
  const [noteSheet, setNoteSheet] = useState(false)

  /** 知识库能力是否可用：老 bridge 没实现就不显示该页签 */
  const hasNotes = typeof bridge.listNotes === 'function'

  const refresh = useCallback(async () => {
    if (!hasInitial) setLoading(true)
    try {
      const [c, m, s] = await Promise.all([bridge.loadConfig(), bridge.listMistakes(), bridge.listSessions()])
      setCfg(c)
      setMistakes(m)
      setSessions(s)
      if (hasNotes) {
        try {
          setNotes((await bridge.listNotes!()) ?? [])
        } catch {
          // 知识库读失败不影响主流程
          setNotes([])
        }
      }
    } finally {
      setLoading(false)
    }
  }, [bridge, hasInitial, hasNotes])

  useEffect(() => {
    if (hasInitial) return
    void refresh()
  }, [refresh, hasInitial])

  /**
   * 知识点正文里的 genUI 组件被点击时走这里。
   *
   * 面板自己没法「回复」用户——那是聊天的能力。所以这里做两件事：
   * 1. 把这次交互写进知识点的正文尾部（`[genui-action]` 行），持久化到 .kaoyan
   * 2. 提示用户到聊天里说一句，AI 读知识点时就能看到这条记录并接着处理
   *
   * 这样交互不会「点了没反应」，也不会假装面板能自己回答。
   */
  const handleGenuiAction = useCallback(
    async (action: string, payload: Record<string, unknown>) => {
      const line = `[genui-action] ${JSON.stringify({ action, payload, at: new Date().toISOString() })}`
      try {
        const latest = (await bridge.listNotes?.()) ?? []
        // 按 stateKey 无法反查到具体知识点，退化为「第一条含 dsh-ui 围栏的」
        const target = latest.find((n) => n.body.includes('dsh-ui')) ?? latest[0]
        if (target) {
          await bridge.updateNote?.(target.id, { body: `${target.body}\n\n${line}` })
        }
      } catch {
        /* 记录交互失败不影响面板使用 */
      }
      try {
        window.alert(
          `已记录你的选择：${action}\n\n` +
            `在聊天里说「我选了 ${action}，帮我讲讲」就能接着对话——面板本身不负责回答。`,
        )
      } catch {
        /* ignore */
      }
      void refresh()
    },
    [bridge, refresh],
  )

  const phase: PhaseInfo | null = useMemo(
    () => (cfg ? computePhase(cfg.profile.examDate) : null),
    [cfg],
  )
  const today: TodayProgress | null = useMemo(
    () => (cfg ? computeToday(sessions, mistakes, cfg) : null),
    [cfg, sessions, mistakes],
  )

  if (loading) {
    return (
      <>
        <style dangerouslySetInnerHTML={{ __html: PANEL_CSS }} />
        <div className="kw-root">
          <div className="kw-topbar"><span className="kw-title">考研工作台</span></div>
          <div className="kw-body">
            {[0, 1, 2].map((i) => (
              <div key={i} className="kw-card" style={{ height: 58, opacity: 0.5 - i * 0.12 }} />
            ))}
          </div>
        </div>
      </>
    )
  }

  if (!cfg) {
    return (
      <>
        <style dangerouslySetInnerHTML={{ __html: PANEL_CSS }} />
        <div className="kw-root">
          <Onboard
            onDone={async (cohort, preset) => {
              const c = await bridge.bootstrap(cohort, preset)
              setCfg(c)
              void refresh()
            }}
          />
        </div>
      </>
    )
  }

  const brand = cfg.subjects[0]?.color ?? '#4176e6'

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: PANEL_CSS }} />
      <div className="kw-root">
        <div className="kw-topbar">
          <span className="kw-title">考研工作台</span>
          <span className="kw-sp" />
          <button className="kw-iconbtn" title="设置" onClick={() => setTab('settings')}>
            <IconGear />
          </button>
        </div>

        <div className="kw-body">
          {tab === 'today' && (
            <TodayView cfg={cfg} phase={phase!} today={today!} mistakes={mistakes} onOpen={(id) => bridge.openMistake(id)} />
          )}
          {tab === 'notes' && hasNotes && (
            <NotesView
              cfg={cfg}
              notes={notes}
              mistakes={mistakes}
              onAdd={() => setNoteSheet(true)}
              onReview={async (id) => {
                await bridge.reviewNote?.(id)
                void refresh()
              }}
              onStatusChange={async (id, status) => {
                await bridge.updateNote?.(id, { status })
                void refresh()
              }}
              onDelete={async (id) => {
                await bridge.deleteNote?.(id)
                void refresh()
              }}
              onGenuiAction={handleGenuiAction}
            />
          )}
          {tab === 'all' && (
            <AllView cfg={cfg} mistakes={mistakes} onOpen={(id) => bridge.openMistake(id)} onReview={async (id, m) => { await bridge.markReviewed(id, m); void refresh() }} />
          )}
          {tab === 'stats' && <StatsView cfg={cfg} mistakes={mistakes} />}
          {tab === 'settings' && (
            <SettingsView
              cfg={cfg}
              bridge={bridge}
              initialBinding={initial?.binding}
              onChange={async (next) => { await bridge.saveConfig(next); setCfg(next) }}
              mistakesCount={mistakes.length}
            />
          )}
        </div>

        {tab !== 'settings' && (
          <button className="kw-fab" title="记一道错题" onClick={() => setSheet(true)}>
            <IconPlus />
          </button>
        )}

        <div className="kw-tabs">
          <TabBtn on={tab === 'today'} onClick={() => setTab('today')} icon={<IconCalendar />} label="今日" />
          {hasNotes && (
            <TabBtn on={tab === 'notes'} onClick={() => setTab('notes')} icon={<IconBook />} label="知识库" />
          )}
          <TabBtn on={tab === 'all'} onClick={() => setTab('all')} icon={<IconList />} label="错题" />
          <TabBtn on={tab === 'stats'} onClick={() => setTab('stats')} icon={<IconChart />} label="统计" />
          <TabBtn on={tab === 'settings'} onClick={() => setTab('settings')} icon={<IconGear />} label="设置" />
        </div>

        {sheet && (
          <AddMistakeSheet
            cfg={cfg}
            onClose={() => setSheet(false)}
            onSave={async (input) => {
              await bridge.createMistake(input)
              setSheet(false)
              void refresh()
            }}
          />
        )}

        {noteSheet && (
          <AddNoteSheet
            cfg={cfg}
            onClose={() => setNoteSheet(false)}
            onSave={async (input) => {
              await bridge.createNote?.(input)
              setNoteSheet(false)
              void refresh()
            }}
          />
        )}
      </div>
    </>
  )
}

function TabBtn({ on, onClick, icon, label }: { on: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button className={'kw-tab' + (on ? ' kw-on' : '')} onClick={onClick}>
      {icon}
      {label}
    </button>
  )
}

// ─────────────── 今日 ───────────────

function TodayView({ cfg, phase, today, mistakes, onOpen }: {
  cfg: KaoyanConfig
  phase: PhaseInfo
  today: TodayProgress
  mistakes: Mistake[]
  onOpen: (id: string) => void
}) {
  const todayStr = today.date
  const todaysMistakes = mistakes.filter((m) => m.created.startsWith(todayStr))
  const dueList = mistakes.filter((m) => isDue(m, todayStr))
  const totalDays = Math.max(1, daysBetweenDates(todayStr, cfg.profile.examDate))
  const elapsed = Math.max(0, Math.round((1 - totalDays / 423) * 100))

  return (
    <>
      <div className="kw-hero">
        <span className="kw-hero-num">{phase.daysLeft}</span>
        <span className="kw-hero-unit">天后初试</span>
        <div className="kw-hero-stage">
          <i />
          {phase.label} · {cfg.profile.cohort} 届
        </div>
        <div className="kw-track">
          <span style={{ width: Math.min(100, elapsed) + '%' }} />
        </div>
        <div className="kw-hero-foot">
          <span>全程 {Math.min(100, elapsed)}%</span>
          <span>{cfg.profile.examDate}</span>
        </div>
      </div>

      <div className="kw-sec">
        <span className="kw-sec-h">今日</span>
        <span className="kw-sec-sp" />
        <span className="kw-sec-time">
          {today.totalHours} / {today.targetHours} h
        </span>
      </div>

      {cfg.subjects.map((s) => {
        const h = today.bySubject[s.id] ?? 0
        const p = pct(h, today.targetHours / Math.max(1, cfg.subjects.length) || 1)
        return (
          <div className="kw-subj" key={s.id}>
            <span className="kw-dot" style={{ background: s.color }} />
            <span className="kw-subj-name">{s.name}</span>
            <span className="kw-subj-bar">
              <span style={{ width: p + '%', background: s.color }} />
            </span>
            <span className={'kw-subj-val' + (h === 0 ? ' kw-muted' : '')}>{h > 0 ? h + ' h' : '未开始'}</span>
          </div>
        )
      })}

      <div className="kw-sec">
        <span className="kw-sec-h">今日错题</span>
        <span className="kw-badge">{todaysMistakes.length}</span>
        <span className="kw-sec-sp" />
        {dueList.length > 0 && <span className="kw-sec-time">待复习 {dueList.length}</span>}
      </div>

      {todaysMistakes.length === 0 ? (
        <div className="kw-empty">
          <div className="kw-empty-art">✎</div>
          <p>今天还没记错题<br />点右下角 + 开始</p>
        </div>
      ) : (
        todaysMistakes.map((m) => (
          <MistakeCard key={m.id} mistake={m} cfg={cfg} onClick={() => onOpen(m.id)} />
        ))
      )}

      {dueList.length > 0 && (
        <div className="kw-callout" style={{ marginTop: 12 }}>
          <span className="kw-k">复习</span>
          <span>有 {dueList.length} 道到期了，去「错题」页逐个过一遍</span>
        </div>
      )}
    </>
  )
}

// ─────────────── 错题卡 ───────────────

function MistakeCard({ mistake, cfg, onClick }: { mistake: Mistake; cfg: KaoyanConfig; onClick: () => void }) {
  const subject = cfg.subjects.find((s) => s.id === mistake.subjectId)
  const group = subject?.groups.find((g) => g.id === mistake.groupId)
  const chapter = subject?.groups.flatMap((g) => g.chapters).find((c) => c.id === mistake.chapterId)
  const left = daysUntilReview(mistake)

  return (
    <div className="kw-card" onClick={onClick}>
      <span className="kw-stripe" style={{ background: subject?.color ?? 'var(--kw-line-2)' }} />
      <div className="kw-card-meta">
        <span className="kw-sub" style={{ color: subject?.color }}>{subject?.name ?? mistake.subjectId}</span>
        {group && <span>·</span>}
        {group && <span>{group.name}</span>}
        {chapter && <span>·</span>}
        {chapter && <span>{chapter.name}</span>}
      </div>
      <div className="kw-card-q">{mistake.source || '（无题源）'}</div>
      <div className="kw-card-why">{mistake.wrongReason || '（未填错因）'}</div>
      <div className="kw-card-foot">
        {mistake.mastered ? (
          <span className="kw-tag kw-ok">已掌握</span>
        ) : left !== null && left <= 0 ? (
          <span className="kw-tag kw-due">该复习了</span>
        ) : null}
        {mistake.tags.slice(0, 3).map((t) => (
          <span className="kw-tag" key={t}>{t}</span>
        ))}
      </div>
    </div>
  )
}

// ─────────────── 全部错题 ───────────────

function AllView({ cfg, mistakes, onOpen, onReview }: {
  cfg: KaoyanConfig
  mistakes: Mistake[]
  onOpen: (id: string) => void
  onReview: (id: string, mastered: boolean) => void
}) {
  const [filter, setFilter] = useState<string>('all')
  const [onlyDue, setOnlyDue] = useState(false)
  const todayStr = todayString()

  const list = mistakes.filter((m) => {
    if (filter !== 'all' && m.subjectId !== filter) return false
    if (onlyDue && !isDue(m, todayStr)) return false
    return true
  })

  return (
    <>
      <div className="kw-sec" style={{ marginTop: 0 }}>
        <span className="kw-sec-h">错题本</span>
        <span className="kw-badge">{mistakes.length}</span>
        <span className="kw-sec-sp" />
        <button
          className="kw-tab"
          style={{ flex: '0 0 auto', flexDirection: 'row', padding: '2px 8px', gap: 4 }}
          onClick={() => setOnlyDue((v) => !v)}
        >
          <span style={{ color: onlyDue ? 'var(--kw-accent)' : undefined }}>
            {onlyDue ? '只看待复习' : '显示全部'}
          </span>
        </button>
      </div>

      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 10 }}>
        <FilterChip on={filter === 'all'} onClick={() => setFilter('all')} color="var(--kw-ink-3)">
          全部
        </FilterChip>
        {cfg.subjects.map((s) => (
          <FilterChip key={s.id} on={filter === s.id} onClick={() => setFilter(s.id)} color={s.color}>
            {s.name}
          </FilterChip>
        ))}
      </div>

      {list.length === 0 ? (
        <div className="kw-empty">
          <div className="kw-empty-art">◍</div>
          <p>这里还没有错题</p>
        </div>
      ) : (
        list.map((m) => (
          <div key={m.id}>
            <MistakeCard mistake={m} cfg={cfg} onClick={() => onOpen(m.id)} />
            {!m.mastered && (
              <div style={{ display: 'flex', gap: 5, marginTop: -4, marginBottom: 9 }}>
                <button
                  className="kw-tag"
                  style={{ border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
                  onClick={() => onReview(m.id, false)}
                >
                  复习过一次
                </button>
                <button
                  className="kw-tag kw-ok"
                  style={{ border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
                  onClick={() => onReview(m.id, true)}
                >
                  已掌握
                </button>
              </div>
            )}
          </div>
        ))
      )}
    </>
  )
}

function FilterChip({ on, onClick, color, children }: { on: boolean; onClick: () => void; color: string; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      style={{
        border: '1px solid ' + (on ? color : 'var(--kw-line-2)'),
        background: on ? 'color-mix(in srgb, ' + color + ' 12%, transparent)' : 'transparent',
        color: on ? color : 'var(--kw-ink-2)',
        fontSize: 10.5, padding: '3px 9px', borderRadius: 20, cursor: 'pointer',
        fontFamily: 'inherit', transition: 'all .16s',
      }}
    >
      {children}
    </button>
  )
}

// ─────────────── 统计 ───────────────

function StatsView({ cfg, mistakes }: { cfg: KaoyanConfig; mistakes: Mistake[] }) {
  const mastery = masteryBySubject(mistakes)
  const total = mistakes.length

  return (
    <>
      <div className="kw-sec" style={{ marginTop: 0 }}>
        <span className="kw-sec-h">掌握度</span>
        <span className="kw-sec-sp" />
        <span className="kw-sec-time">{total} 道错题</span>
      </div>

      {cfg.subjects.map((s) => {
        const m = mastery[s.id] ?? { total: 0, mastered: 0 }
        const p = pct(m.mastered, m.total)
        return (
          <div key={s.id} style={{ marginBottom: 11 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
              <span className="kw-dot" style={{ background: s.color }} />
              <span style={{ fontSize: 12 }}>{s.name}</span>
              <span className="kw-sec-sp" style={{ flex: 1 }} />
              <span style={{ fontSize: 10.5, color: 'var(--kw-ink-3)', fontVariantNumeric: 'tabular-nums' }}>
                {m.mastered} / {m.total}
              </span>
            </div>
            <div className="kw-subj-bar" style={{ height: 6 }}>
              <span style={{ width: p + '%', background: s.color }} />
            </div>
          </div>
        )
      })}

      <div className="kw-sec">
        <span className="kw-sec-h">薄弱章节</span>
      </div>
      {(() => {
        const counts = new Map<string, { subject?: Subject; group: string; chapter: string; n: number }>()
        for (const m of mistakes) {
          const s = cfg.subjects.find((x) => x.id === m.subjectId)
          const g = s?.groups.find((x) => x.id === m.groupId)
          const c = s?.groups.flatMap((x) => x.chapters).find((x) => x.id === m.chapterId)
          if (!c) continue
          const key = m.subjectId + '/' + m.chapterId
          const e = counts.get(key)
          if (e) e.n += 1
          else counts.set(key, { subject: s, group: g?.name ?? '', chapter: c.name, n: 1 })
        }
        const top = [...counts.values()].sort((a, b) => b.n - a.n).slice(0, 6)
        if (top.length === 0) {
          return <div className="kw-empty"><p>错题攒够了才会出现这里</p></div>
        }
        return top.map((t, i) => (
          <div key={i} className="kw-subj" style={{ padding: '6px 8px' }}>
            <span className="kw-dot" style={{ background: t.subject?.color }} />
            <span style={{ flex: 1, fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {t.subject?.name} · {t.chapter}
            </span>
            <span style={{ fontSize: 11, color: 'var(--kw-ink-2)', fontVariantNumeric: 'tabular-nums' }}>{t.n} 道</span>
          </div>
        ))
      })()}
    </>
  )
}

// ─────────────── 知识库 ───────────────

const NOTE_STATUS_COLOR: Record<NoteStatus, string> = {
  new: 'var(--kw-ink-3)',
  learning: 'var(--kw-warn)',
  familiar: 'var(--kw-accent)',
  mastered: 'var(--kw-success)',
}

function NotesView({ cfg, notes, mistakes, onAdd, onReview, onStatusChange, onDelete, onGenuiAction }: {
  cfg: KaoyanConfig
  notes: Note[]
  mistakes: Mistake[]
  onAdd: () => void
  onReview: (id: string) => Promise<void> | void
  onStatusChange: (id: string, status: NoteStatus) => Promise<void> | void
  onDelete: (id: string) => Promise<void> | void
  /** 知识点正文里的 genUI 组件触发交互时的回调 */
  onGenuiAction?: (action: string, payload: Record<string, unknown>) => void
}) {
  const [subjectFilter, setSubjectFilter] = useState<string>('all')
  const [statusFilter, setStatusFilter] = useState<NoteStatus | 'all'>('all')
  const [q, setQ] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)

  const mistakeById = useMemo(() => {
    const m = new Map<string, Mistake>()
    for (const x of mistakes) m.set(x.id, x)
    return m
  }, [mistakes])

  /** 每个知识点挂了多少道错题——这决定了它是不是真薄弱 */
  const mistakeCountByNote = useMemo(() => {
    const c = new Map<string, number>()
    for (const n of notes) {
      let k = 0
      for (const mid of n.mistakeIds) if (mistakeById.has(mid)) k++
      c.set(n.id, k)
    }
    return c
  }, [notes, mistakeById])

  const filtered = useMemo(() => {
    let list = notes
    if (subjectFilter !== 'all') list = list.filter((n) => n.subjectId === subjectFilter)
    if (statusFilter !== 'all') list = list.filter((n) => n.status === statusFilter)
    if (q.trim() !== '') {
      const k = q.trim().toLowerCase()
      list = list.filter(
        (n) =>
          n.title.toLowerCase().includes(k) ||
          n.body.toLowerCase().includes(k) ||
          n.pitfalls.toLowerCase().includes(k) ||
          n.tags.some((t) => t.toLowerCase().includes(k)),
      )
    }
    // 分数低的排前面：薄弱知识点优先看
    return [...list].sort(
      (a, b) =>
        noteScore(a, mistakeCountByNote.get(a.id) ?? 0) - noteScore(b, mistakeCountByNote.get(b.id) ?? 0),
    )
  }, [notes, subjectFilter, statusFilter, q, mistakeCountByNote])

  const stats = useMemo(() => {
    const by: Record<NoteStatus, number> = { new: 0, learning: 0, familiar: 0, mastered: 0 }
    for (const n of notes) by[n.status] += 1
    return by
  }, [notes])

  return (
    <>
      <div className="kw-note-stat">
        <div className="kw-note-stat-item">
          <b>{notes.length}</b>
          <small>知识点</small>
        </div>
        {(['mastered', 'familiar', 'learning', 'new'] as NoteStatus[]).map((s) => (
          <div className="kw-note-stat-item" key={s}>
            <b style={{ color: NOTE_STATUS_COLOR[s] }}>{stats[s]}</b>
            <small>{NOTE_STATUS_LABEL[s]}</small>
          </div>
        ))}
      </div>

      <div className="kw-note-toolbar">
        <input
          className="kw-note-search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="搜标题 / 正文 / 易错点 / 标签"
        />
        <button className="kw-note-add" onClick={onAdd} title="新建知识点">
          <IconPlus />
        </button>
      </div>

      <div className="kw-note-filters">
        <FilterChip on={subjectFilter === 'all'} onClick={() => setSubjectFilter('all')} color="var(--kw-ink-3)">
          全部
        </FilterChip>
        {cfg.subjects.map((s) => (
          <FilterChip
            key={s.id}
            on={subjectFilter === s.id}
            onClick={() => setSubjectFilter(s.id)}
            color={s.color}
          >
            {s.name}
          </FilterChip>
        ))}
      </div>

      <div className="kw-note-filters">
        <FilterChip on={statusFilter === 'all'} onClick={() => setStatusFilter('all')} color="var(--kw-ink-3)">
          全部状态
        </FilterChip>
        {(['new', 'learning', 'familiar', 'mastered'] as NoteStatus[]).map((s) => (
          <FilterChip
            key={s}
            on={statusFilter === s}
            onClick={() => setStatusFilter(s)}
            color={NOTE_STATUS_COLOR[s]}
          >
            {NOTE_STATUS_LABEL[s]}
          </FilterChip>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="kw-empty">
          <div className="kw-empty-art">◫</div>
          <p>
            {notes.length === 0
              ? '知识库还空着\n点 + 记下第一个知识点'
              : '没有符合筛选条件的知识点'}
          </p>
        </div>
      ) : (
        filtered.map((n) => {
          const subj = cfg.subjects.find((s) => s.id === n.subjectId)
          const mc = mistakeCountByNote.get(n.id) ?? 0
          const score = noteScore(n, mc)
          const open = openId === n.id
          return (
            <div className={'kw-note-card' + (open ? ' kw-note-open' : '')} key={n.id}>
              <div className="kw-note-head" onClick={() => setOpenId(open ? null : n.id)}>
                <span className="kw-dot" style={{ background: subj?.color ?? 'var(--kw-ink-3)' }} />
                <span className="kw-note-title">{n.title}</span>
                <span className="kw-note-badge" style={{ color: NOTE_STATUS_COLOR[n.status] }}>
                  {NOTE_STATUS_LABEL[n.status]}
                </span>
              </div>
              <div className="kw-note-sub">
                <span>{subj?.name ?? n.subjectId}</span>
                {n.chapterId && <span>· {chapterName(cfg, n.subjectId, n.chapterId)}</span>}
                {mc > 0 && <span className="kw-note-mistake">· 挂 {mc} 道错题</span>}
                <span className="kw-note-sp" />
                <span className="kw-note-review">复习 {n.reviewCount} 次</span>
              </div>
              <div className="kw-note-meter">
                <span style={{ width: score + '%', background: NOTE_STATUS_COLOR[n.status] }} />
              </div>

              {open && (
                <div className="kw-note-detail">
                  {n.body.trim() !== '' && (
                    <div className="kw-note-block">
                      <div className="kw-note-block-h">正文</div>
                      <div className="kw-note-block-b">
                        <NoteMarkdown text={n.body} stateKeyPrefix={'note-' + n.id} onGenuiAction={onGenuiAction} />
                      </div>
                    </div>
                  )}
                  {n.pitfalls.trim() !== '' && (
                    <div className="kw-note-block kw-note-pitfall">
                      <div className="kw-note-block-h">易错点</div>
                      <div className="kw-note-block-b">
                        <NoteMarkdown text={n.pitfalls} stateKeyPrefix={'pitfall-' + n.id} onGenuiAction={onGenuiAction} />
                      </div>
                    </div>
                  )}
                  {n.tags.length > 0 && (
                    <div className="kw-note-tags">
                      {n.tags.map((t) => (
                        <span className="kw-note-tag" key={t}>
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}
                  {n.mistakeIds.length > 0 && (
                    <div className="kw-note-links">
                      <div className="kw-note-block-h">关联错题</div>
                      {n.mistakeIds.map((mid) => {
                        const m = mistakeById.get(mid)
                        return (
                          <div className="kw-note-link" key={mid}>
                            {m ? `${m.source || mid} · ${m.wrongReason.slice(0, 40)}` : mid}
                          </div>
                        )
                      })}
                    </div>
                  )}
                  <div className="kw-note-actions">
                    <button className="kw-note-btn" onClick={() => void onReview(n.id)}>
                      复习 +1
                    </button>
                    {(['learning', 'familiar', 'mastered'] as NoteStatus[])
                      .filter((s) => s !== n.status)
                      .map((s) => (
                        <button className="kw-note-btn" key={s} onClick={() => void onStatusChange(n.id, s)}>
                          设为{NOTE_STATUS_LABEL[s]}
                        </button>
                      ))}
                    <button
                      className="kw-note-btn kw-note-del"
                      onClick={() => {
                        if (window.confirm('删除知识点「' + n.title + '」？')) void onDelete(n.id)
                      }}
                    >
                      删除
                    </button>
                  </div>
                </div>
              )}
            </div>
          )
        })
      )}
    </>
  )
}

// ─────────────── 工作区绑定 ───────────────

/**
 * 「绑定工作区」区块——这个插件的开关本体。
 *
 * 绑定哪个工作区，插件就只服务那个工作区（含子目录）里的会话：
 * 只有那里的会话能看到 kaoyan_* 工具、读到沉淀规则、收到补记提醒。
 * 别的工程工作区里这些东西根本不存在，不会打扰。
 *
 * 绑定表存在控制层（DSH profile 目录），数据存在工作区的 .kaoyan 里。
 * 所以这一块要明确告诉用户两件事：绑的是哪个目录、数据写在哪。
 */
function BindingSection({ bridge, initialInfo }: { bridge: KaoyanBridge; initialInfo?: BindingInfo }) {
  const [info, setInfo] = useState<BindingInfo | null>(initialInfo ?? null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  /**
   * 首次加载是否已经完成。
   *
   * 没有这个标记，面板会先渲染「还没有绑定工作区」再跳成真实状态——
   * 用户看到一次假信息，还会以为自己的绑定丢了。
   * 加载完成前只显示一句「读取中」。
   */
  const [loaded, setLoaded] = useState(initialInfo !== undefined)
  const supported = typeof bridge.getBinding === 'function'

  const load = useCallback(async () => {
    if (!supported) {
      setLoaded(true)
      return
    }
    try {
      setInfo(await bridge.getBinding!())
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoaded(true)
    }
  }, [bridge, supported])

  useEffect(() => {
    // 静态预览（initialInfo 已给）不再请求，否则会覆盖成真实（空）状态
    if (initialInfo !== undefined) return
    void load()
  }, [load, initialInfo])

  if (!supported) return null

  // 还没读到真实状态：不显示「未绑定」这种可能马上被推翻的结论
  if (!loaded) {
    return (
      <>
        <div className="kw-group-title">工作区绑定</div>
        <div className="kw-bind-note">正在读取绑定状态…</div>
      </>
    )
  }

  const doBind = async () => {
    const input = window.prompt(
      '绑定一个考研工作区（填目录的完整路径）\n\n' +
        '绑定后，只有这个目录（含它的子目录）里的会话才会记录考研知识。\n' +
        '例：D:\\考研学习',
    )
    if (input === null || input.trim() === '') return
    setBusy(true)
    try {
      const rows = await bridge.bindWorkspace!(input.trim())
      setInfo(info === null ? null : { ...info, workspaces: rows })
      await load()
    } catch (e) {
      window.alert('绑定失败：' + (e instanceof Error ? e.message : String(e)))
    } finally {
      setBusy(false)
    }
  }

  const doUnbind = async (row: BindingRow) => {
    if (!window.confirm(`解绑「${row.path}」？\n\n数据不会被删除，只是这个目录里的会话不再使用考研工作台。`)) return
    setBusy(true)
    try {
      await bridge.unbindWorkspace!(row.path)
      await load()
    } catch (e) {
      window.alert('解绑失败：' + (e instanceof Error ? e.message : String(e)))
    } finally {
      setBusy(false)
    }
  }

  const rows = info?.workspaces ?? []

  return (
    <>
      <div className="kw-group-title">工作区绑定</div>

      {rows.length === 0 ? (
        <div className="kw-bind-empty">
          还没有绑定工作区。
          <br />
          绑定之后，<b>只有那个目录里的会话</b>才会记录考研知识点和错题；
          其它工作区（比如工程仓库）里不会出现任何考研相关的记录或提醒。
        </div>
      ) : (
        rows.map((row, i) => (
          <div className="kw-bind-row" key={row.path}>
            <span className="kw-row-ico"><IconFolder /></span>
            <span className="kw-row-txt">
              <b>{row.title || row.path.split(/[\\/]/).filter(Boolean).pop() || row.path}</b>
              <small title={row.path}>{row.path}</small>
            </span>
            {i === 0 && <span className="kw-bind-tag">主</span>}
            <button
              className="kw-bind-del"
              title="解绑（不删数据）"
              disabled={busy}
              onClick={() => void doUnbind(row)}
            >
              ×
            </button>
          </div>
        ))
      )}

      {rows.length > 0 && info?.dataRoot && (
        <div className="kw-bind-note">
          数据目录：<code>{info.dataRoot}</code>
        </div>
      )}

      {error && <div className="kw-bind-err">读取绑定失败：{error}</div>}

      <button className="kw-bind-add" disabled={busy} onClick={() => void doBind()}>
        <IconPlus />
        <span>{rows.length === 0 ? '绑定一个工作区' : '再绑一个工作区'}</span>
      </button>

      {rows.length === 0 && (
        <div className="kw-bind-note">
          面板的今日/知识库/错题页也要绑定后才有数据——绑定表存在 DSH 配置里，数据写进工作区的 .kaoyan。
        </div>
      )}
    </>
  )
}

// ─────────────── 设置 ───────────────

function SettingsView({ cfg, onChange, mistakesCount, bridge, initialBinding }: {
  cfg: KaoyanConfig
  onChange: (c: KaoyanConfig) => void
  mistakesCount: number
  bridge: KaoyanBridge
  /** 仅静态预览用：直接给出绑定状态，避免 SSR 下永远显示未绑定 */
  initialBinding?: BindingInfo
}) {
  const setProfile = (patch: Partial<KaoyanConfig['profile']>) => {
    onChange({ ...cfg, profile: { ...cfg.profile, ...patch } })
  }
  const account = useAccountProfile()

  // 昵称优先跟 DeepSeek 账号走；账号读不到时退回本地存的昵称。
  // 这样换账号登录后，档案自动跟着变，不用手动改。
  const accountName = account.kind === 'ready' ? account.profile.name : null
  const shownName = accountName || cfg.profile.name
  const nameHint =
    account.kind === 'ready'
      ? '跟随 DeepSeek 账号'
      : account.kind === 'loading'
        ? '正在读取账号…'
        : account.kind === 'signed-out'
          ? '未登录 DeepSeek 账号 · 点击填写昵称'
          : account.kind === 'unavailable'
            ? '账号服务不可用 · 点击填写昵称'
            : '读取账号失败 · 点击填写昵称'

  return (
    <>
      <BindingSection bridge={bridge} initialInfo={initialBinding} />

      <div className="kw-group-title">个人档案</div>
      <div
        className="kw-row"
        onClick={() => {
          // 账号已提供昵称时不让改——避免「改了但下次又变回去」的困惑。
          if (accountName) {
            window.alert('昵称跟随 DeepSeek 账号，请在 DSH 设置 → 账号 里修改。')
            return
          }
          const v = window.prompt('昵称', cfg.profile.name)
          if (v !== null) setProfile({ name: v })
        }}
      >
        <span className="kw-row-ico kw-row-ico-avatar">
          {account.kind === 'ready' && account.profile.avatarUrl ? (
            <img src={account.profile.avatarUrl} alt="" className="kw-avatar" />
          ) : (
            <IconUser />
          )}
        </span>
        <span className="kw-row-txt">
          <b>{shownName || '（未设置）'}</b>
          <small>{nameHint}</small>
        </span>
        <span className="kw-chev">›</span>
      </div>
      <div className="kw-row" onClick={() => {
        const v = window.prompt('届数（两位数，如 28 表示 28 届）', String(cfg.profile.cohort))
        if (v === null) return
        const n = Number(v)
        if (!Number.isInteger(n) || n < 20 || n > 99) {
          window.alert('届数应为两位数，如 28')
          return
        }
        setProfile({ cohort: n })
      }}>
        <span className="kw-row-ico"><IconCalendar /></span>
        <span className="kw-row-txt">
          <b>{cfg.profile.cohort} 届</b>
          <small>{2000 + cfg.profile.cohort} 年毕业 · {2000 + cfg.profile.cohort - 1} 年 12 月考试</small>
        </span>
        <span className="kw-chev">›</span>
      </div>
      <div className="kw-row" onClick={() => {
        const v = window.prompt('考试日期 YYYY-MM-DD', cfg.profile.examDate)
        if (v === null) return
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) {
          window.alert('格式应为 YYYY-MM-DD')
          return
        }
        setProfile({ examDate: v, examDateConfirmed: true })
      }}>
        <span className="kw-row-ico"><IconClock /></span>
        <span className="kw-row-txt">
          <b>{cfg.profile.examDate}</b>
          <small>
            距初试 {computePhase(cfg.profile.examDate).daysLeft} 天 ·{' '}
            {cfg.profile.examDateConfirmed ? '已确认' : '自动推算，点此确认'}
          </small>
        </span>
        <span className="kw-chev">›</span>
      </div>

      <div className="kw-group-title">科目（{cfg.subjects.length}）</div>
      {cfg.subjects.map((s) => (
        <div className="kw-subj-row" key={s.id}>
          <span className="kw-swatch" style={{ background: s.color }} />
          <span className="kw-nm">{s.name}</span>
          <span className="kw-score">{s.fullScore} 分</span>
          <button
            className="kw-del"
            title={mistakesCount > 0 ? '删除科目会留下无归属的错题，暂不支持' : '删除'}
            onClick={() => {
              if (cfg.subjects.length <= 1) {
                window.alert('至少要保留一个科目')
                return
              }
              if (!window.confirm('删除科目「' + s.name + '」？已有错题不会被删除，但会失去科目归属。')) return
              onChange({ ...cfg, subjects: cfg.subjects.filter((x) => x.id !== s.id) })
            }}
          >
            ×
          </button>
        </div>
      ))}

      <div className="kw-group-title">学习节奏</div>
      <div className="kw-row" onClick={() => {
        const v = window.prompt('工作日每天目标时长（小时）', String(cfg.budget.weekday))
        if (v === null) return
        const n = Number(v)
        if (!Number.isFinite(n) || n <= 0) return
        onChange({ ...cfg, budget: { ...cfg.budget, weekday: n } })
      }}>
        <span className="kw-row-ico"><IconChart /></span>
        <span className="kw-row-txt">
          <b>工作日 {cfg.budget.weekday} h / 周末 {cfg.budget.weekend} h</b>
          <small>每日时长目标</small>
        </span>
        <span className="kw-chev">›</span>
      </div>
      <div className="kw-row" onClick={() => {
        const v = window.prompt('复习间隔（天，逗号分隔）', cfg.review.intervals.join(','))
        if (v === null) return
        const arr = v.split(',').map((x) => Number(x.trim())).filter((x) => Number.isInteger(x) && x > 0)
        if (arr.length === 0) {
          window.alert('至少填一个正整数')
          return
        }
        onChange({ ...cfg, review: { intervals: arr } })
      }}>
        <span className="kw-row-ico"><IconClock /></span>
        <span className="kw-row-txt">
          <b>{cfg.review.intervals.join(' / ')} 天</b>
          <small>错题重做节奏</small>
        </span>
        <span className="kw-chev">›</span>
      </div>

      <div className="kw-group-title">关于</div>
      <div className="kw-row" style={{ cursor: 'default' }}>
        <span className="kw-row-ico"><IconInfo /></span>
        <span className="kw-row-txt">
          <b>kaoyan-workbench v0.2.0</b>
          <small>数据格式 v1 · 纯文本存储，可直接编辑</small>
        </span>
      </div>
    </>
  )
}

// ─────────────── 首次引导 ───────────────

function Onboard({ onDone }: { onDone: (cohort: number, preset: string) => Promise<void> }) {
  const [step, setStep] = useState(0)
  const [cohort, setCohort] = useState(28)
  const [preset, setPreset] = useState('22408')

  const cohorts = [26, 27, 28, 29, 30]

  return (
    <div className="kw-body">
      <div className="kw-guide">
        <div className="kw-steps">
          {[0, 1, 2].map((i) => (
            <i key={i} className={i <= step ? 'kw-done' : ''} />
          ))}
        </div>

        {step === 0 && (
          <>
            <h2>你是哪一届？</h2>
            <p className="kw-sub">决定倒计时和阶段判定，随时可在设置里改</p>
            <div className="kw-choice">
              {cohorts.map((c) => (
                <div
                  key={c}
                  className={'kw-choice-item' + (cohort === c ? ' kw-sel' : '')}
                  onClick={() => setCohort(c)}
                >
                  {c} 届
                  <small>{2000 + c} 年毕业 · {2000 + c - 1} 年 12 月考试</small>
                </div>
              ))}
            </div>
            <button className="kw-btn kw-primary" style={{ marginTop: 14 }} onClick={() => setStep(1)}>下一步</button>
          </>
        )}

        {step === 1 && (
          <>
            <h2>考哪些科目？</h2>
            <p className="kw-sub">先选一个接近的，之后能逐科增删改</p>
            <div className="kw-choice">
              {[
                { id: '22408', label: '22408', desc: '政治 + 英语二 + 数学二 + 408' },
                { id: '11408', label: '11408', desc: '政治 + 英语一 + 数学一 + 408' },
                { id: 'only-two', label: '只要两门', desc: '数学二 + 408' },
                { id: 'custom', label: '我自己配', desc: '先建一个空壳，稍后自己加' },
              ].map((p) => (
                <div
                  key={p.id}
                  className={'kw-choice-item' + (preset === p.id ? ' kw-sel' : '')}
                  onClick={() => setPreset(p.id)}
                >
                  {p.label}
                  <small>{p.desc}</small>
                </div>
              ))}
            </div>
            <button className="kw-btn kw-primary" style={{ marginTop: 14 }} onClick={() => setStep(2)}>下一步</button>
            <button className="kw-btn kw-ghost" onClick={() => setStep(0)}>上一步</button>
          </>
        )}

        {step === 2 && (
          <>
            <h2>准备好了</h2>
            <p className="kw-sub">数据会存成纯文本，在任何编辑器里都能改</p>
            <div className="kw-callout">
              <span className="kw-k">数据</span>
              <span>错题存成 Markdown，答题记录存成 JSONL，全部在 <code>.kaoyan/</code> 目录下</span>
            </div>
            <div className="kw-callout kw-warn">
              <span className="kw-k">提醒</span>
              <span>错因一定要写。不写错因的错题本，三个月后你会一条都不想看</span>
            </div>
            <button className="kw-btn kw-primary" onClick={() => void onDone(cohort, preset)}>开始使用</button>
            <button className="kw-btn kw-ghost" onClick={() => setStep(1)}>上一步</button>
          </>
        )}
      </div>
    </div>
  )
}

// ─────────────── 记错题弹层 ───────────────

function AddMistakeSheet({ cfg, onClose, onSave }: {
  cfg: KaoyanConfig
  onClose: () => void
  onSave: (input: {
    subjectId: string
    groupId?: string
    chapterId?: string
    source: string
    tags: string[]
    question: string
    wrongReason: string
    correctApproach: string
    blocker: string
  }) => Promise<void>
}) {
  const [subjectId, setSubjectId] = useState(cfg.subjects[0]?.id ?? '')
  const [chapterId, setChapterId] = useState('')
  const [source, setSource] = useState('')
  const [tagsRaw, setTagsRaw] = useState('')
  const [question, setQuestion] = useState('')
  const [wrongReason, setWrongReason] = useState('')
  const [correctApproach, setCorrectApproach] = useState('')
  const [blocker, setBlocker] = useState('')
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)

  const subject = cfg.subjects.find((s) => s.id === subjectId)
  const allChapters = subject?.groups.flatMap((g) => g.chapters.map((c) => ({ ...c, gid: g.id }))) ?? []

  const submit = async () => {
    const v = validateMistake({ subjectId, wrongReason, question, source } as any)
    if (!v.ok) {
      setErr(v.errors[0] ?? '请检查输入')
      return
    }
    setErr('')
    setSaving(true)
    try {
      const ch = allChapters.find((c) => c.id === chapterId)
      await onSave({
        subjectId,
        groupId: ch?.gid,
        chapterId: chapterId || undefined,
        source,
        tags: tagsRaw.split(/[,，\s]+/).map((t) => t.trim()).filter(Boolean),
        question,
        wrongReason,
        correctApproach,
        blocker,
      })
    } catch (e) {
      setErr(String(e))
      setSaving(false)
    }
  }

  return (
    <div className="kw-sheet" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="kw-sheet-inner">
        <h3>记一道错题</h3>

        <div className="kw-field">
          <label>科目</label>
          <select value={subjectId} onChange={(e) => { setSubjectId(e.target.value); setChapterId('') }}>
            {cfg.subjects.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>

        <div className="kw-field">
          <label>章节</label>
          <select value={chapterId} onChange={(e) => setChapterId(e.target.value)}>
            <option value="">（不指定）</option>
            {subject?.groups.map((g) => (
              <optgroup key={g.id} label={g.name}>
                {g.chapters.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        <div className="kw-field">
          <label>题目来源</label>
          <input value={source} onChange={(e) => setSource(e.target.value)} placeholder="例如：660题 P23 第15题" />
        </div>

        <div className="kw-field">
          <label>错因（必填）</label>
          <textarea
            value={wrongReason}
            onChange={(e) => setWrongReason(e.target.value)}
            placeholder="一句话说清你当时怎么想错的"
          />
          <div className="kw-hint">写「我错在哪」，不写「正确答案是什么」——前者才会让你下次不再错</div>
        </div>

        <div className="kw-field">
          <label>题干（可留空）</label>
          <textarea value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="记个关键词也行，方便以后翻回去" />
        </div>

        <div className="kw-field">
          <label>正确思路（可留空）</label>
          <textarea value={correctApproach} onChange={(e) => setCorrectApproach(e.target.value)} />
        </div>

        <div className="kw-field">
          <label>标签</label>
          <input value={tagsRaw} onChange={(e) => setTagsRaw(e.target.value)} placeholder="中值定理, 辅助函数（逗号分隔）" />
        </div>

        {err && <div className="kw-err">{err}</div>}

        <button className="kw-btn kw-primary" onClick={submit} disabled={saving}>
          {saving ? '保存中…' : '保存'}
        </button>
        <button className="kw-btn kw-ghost" onClick={onClose}>取消</button>
      </div>
    </div>
  )
}

// ─────────────── 新建知识点 ───────────────

function AddNoteSheet({ cfg, onClose, onSave }: {
  cfg: KaoyanConfig
  onClose: () => void
  onSave: (input: {
    subjectId: string
    chapterId?: string
    title: string
    body?: string
    pitfalls?: string
    tags?: string[]
    status?: NoteStatus
  }) => Promise<void>
}) {
  const [subjectId, setSubjectId] = useState(cfg.subjects[0]?.id ?? '')
  const [chapterId, setChapterId] = useState('')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [pitfalls, setPitfalls] = useState('')
  const [tagsRaw, setTagsRaw] = useState('')
  const [status, setStatus] = useState<NoteStatus>('new')
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)

  const subject = cfg.subjects.find((s) => s.id === subjectId)
  const groups = subject?.groups ?? []

  const submit = async () => {
    if (title.trim() === '') {
      setErr('标题必填——一句话说清这个知识点是什么')
      return
    }
    setSaving(true)
    setErr('')
    try {
      await onSave({
        subjectId,
        ...(chapterId ? { chapterId } : {}),
        title: title.trim(),
        body,
        pitfalls,
        tags: tagsRaw.split(/[,，]/).map((t) => t.trim()).filter((t) => t !== ''),
        status,
      })
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="kw-sheet-mask" onClick={onClose}>
      <div className="kw-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="kw-sheet-head">
          <b>新建知识点</b>
          <span className="kw-sec-sp" />
          <button className="kw-iconbtn" onClick={onClose}>
            <IconBack />
          </button>
        </div>

        <div className="kw-field">
          <label>科目</label>
          <div className="kw-note-filters">
            {cfg.subjects.map((s) => (
              <FilterChip
                key={s.id}
                on={subjectId === s.id}
                onClick={() => {
                  setSubjectId(s.id)
                  setChapterId('')
                }}
                color={s.color}
              >
                {s.name}
              </FilterChip>
            ))}
          </div>
        </div>

        {groups.length > 0 && (
          <div className="kw-field">
            <label>章节（可留空）</label>
            <select value={chapterId} onChange={(e) => setChapterId(e.target.value)}>
              <option value="">不指定章节</option>
              {groups.map((g) => (
                <optgroup key={g.id} label={g.name}>
                  {g.chapters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
        )}

        <div className="kw-field">
          <label>标题</label>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="例：二叉树的最小高度与完全二叉树的关系"
          />
        </div>

        <div className="kw-field">
          <label>
            正文（可留空）
            <span className="kw-field-hint">支持 Markdown 与 ```dsh-ui 围栏</span>
          </label>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="定义、要点、推导过程都写这里"
            style={{ minHeight: 88 }}
          />
          {body.trim() !== '' && (
            <div className="kw-preview">
              <div className="kw-preview-h">预览</div>
              <div className="kw-preview-b">
                <NoteMarkdown text={body} stateKeyPrefix="note-draft" />
              </div>
            </div>
          )}
        </div>

        <div className="kw-field">
          <label>易错点（可留空）</label>
          <textarea
            value={pitfalls}
            onChange={(e) => setPitfalls(e.target.value)}
            placeholder="最容易搞混的地方，这是最值得反复看的部分"
          />
        </div>

        <div className="kw-field">
          <label>掌握程度</label>
          <div className="kw-note-filters">
            {(['new', 'learning', 'familiar', 'mastered'] as NoteStatus[]).map((s) => (
              <FilterChip
                key={s}
                on={status === s}
                onClick={() => setStatus(s)}
                color={NOTE_STATUS_COLOR[s]}
              >
                {NOTE_STATUS_LABEL[s]}
              </FilterChip>
            ))}
          </div>
        </div>

        <div className="kw-field">
          <label>标签</label>
          <input
            value={tagsRaw}
            onChange={(e) => setTagsRaw(e.target.value)}
            placeholder="树, 高度（逗号分隔）"
          />
        </div>

        {err && <div className="kw-err">{err}</div>}

        <button className="kw-btn kw-primary" onClick={submit} disabled={saving}>
          {saving ? '保存中…' : '保存'}
        </button>
        <button className="kw-btn kw-ghost" onClick={onClose}>取消</button>
      </div>
    </div>
  )
}

/** 带错误边界的面板：插件入口用这个，保证崩了也不白屏 */
export function KaoyanPanelSafe(props: PanelProps) {
  return (
    <KwErrorBoundary>
      <KaoyanPanel {...props} />
    </KwErrorBoundary>
  )
}

export default KaoyanPanelSafe
