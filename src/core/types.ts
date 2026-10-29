/**
 * 数据模型。这里是整个插件的契约——UI、CLI、AI 工具都围绕它读写。
 *
 * 设计约束：
 * - 全部为纯数据，不含任何运行时依赖（不 import React / DSH / fs）。
 * - 用 id 引用配置，不存中文名，改配置不破坏旧数据。
 */

/** 一个科目（数学二 / 408 / 英语二 / 政治 / 自定义） */
export interface Subject {
  /** 稳定 id，用于数据引用，不可改（如 'math2'） */
  id: string
  /** 显示名，可改（如 '数学二'） */
  name: string
  /** 科目代码（302 / 408 / 204 / 101），可空 */
  code?: string
  /** 满分 */
  fullScore: number
  /** 主题色，#RRGGBB */
  color: string
  /** 图标标识 */
  icon?: string
  /** 两级章节：分组 → 章节 */
  groups: ChapterGroup[]
}

export interface ChapterGroup {
  id: string
  name: string
  chapters: Chapter[]
}

export interface Chapter {
  id: string
  name: string
}

/** 个人档案。届数不只是标签，它驱动倒计时和阶段判定。 */
export interface Profile {
  name: string
  /** 届数，如 28 表示 28 届（2028 年毕业） */
  cohort: number
  /** 考试日期 YYYY-MM-DD */
  examDate: string
  /** examDate 是否由用户手动确认过（否则是推算的） */
  examDateConfirmed: boolean
  /** 目标总分 */
  targetScore?: number
}

/** 每日时长目标 */
export interface Budget {
  weekday: number
  weekend: number
}

/** 复习调度参数 */
export interface ReviewConfig {
  /** 艾宾浩斯间隔（天），如 [1,2,4,7,15,30] */
  intervals: number[]
}

export interface UiConfig {
  theme?: 'auto' | 'light' | 'dark'
  density?: 'compact' | 'comfortable'
}

/** 完整配置，存 .kaoyan/config.json */
export interface KaoyanConfig {
  schema: 'kaoyan.config.v1'
  profile: Profile
  subjects: Subject[]
  budget: Budget
  review: ReviewConfig
  ui?: UiConfig
  /** 数据根目录（绝对路径）；为空表示「当前工作区/.kaoyan」 */
  dataDir?: string
}

/** 阶段：由距考试天数推导 */
export type Phase = 'foundation' | 'intensive' | 'sprint'

export interface PhaseInfo {
  phase: Phase
  label: string
  /** 当前处于该阶段的第几周 */
  week: number
  /** 距考试天数 */
  daysLeft: number
}

/** 一道错题，存 .kaoyan/mistakes/*.md */
export interface Mistake {
  id: string
  subjectId: string
  groupId?: string
  chapterId?: string
  /** 题目来源，如 '660题 P23 第15题' */
  source: string
  /** 题型 */
  questionType?: string
  /** 难度 1-5 */
  difficulty?: number
  tags: string[]
  /** 创建时间 ISO */
  created: string
  /** 错过几次 */
  wrongCount: number
  /** 复习过几次 */
  reviewCount: number
  lastReview: string | null
  nextReview: string | null
  mastered: boolean
  /** 题干 */
  question: string
  /** 错因（必填，这是错题本唯一有价值的信息） */
  wrongReason: string
  /** 正确思路 */
  correctApproach: string
  /** 具体卡点 */
  blocker: string
}

/** 一次做题记录，追加到 .kaoyan/sessions/YYYY-MM.jsonl */
export interface SessionLog {
  ts: string
  subjectId: string
  chapterId?: string
  total: number
  correct: number
  durationMin: number
  source?: string
}

/** 今日进度 */
export interface TodayProgress {
  date: string
  bySubject: Record<string, number>
  totalHours: number
  targetHours: number
  mistakesCount: number
  dueReviewCount: number
}
