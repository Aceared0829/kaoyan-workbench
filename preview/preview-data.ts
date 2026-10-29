import type { Mistake } from '../src/core/types.js'

/** 预览用的假数据构造器（不进生产包） */
export function createMistake(input: {
  subjectId: string
  groupId?: string
  chapterId?: string
  source: string
  question: string
  wrongReason: string
  tags: string[]
}): Mistake {
  return {
    id: '2026-10-28-' + input.subjectId + '-001',
    subjectId: input.subjectId,
    groupId: input.groupId,
    chapterId: input.chapterId,
    source: input.source,
    tags: input.tags,
    created: '2026-10-28T15:30:00+08:00',
    wrongCount: 1,
    reviewCount: 0,
    lastReview: null,
    nextReview: '2026-10-29',
    mastered: false,
    question: input.question,
    wrongReason: input.wrongReason,
    correctApproach: '',
    blocker: '',
  }
}
