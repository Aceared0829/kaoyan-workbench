import { describe, it, expect } from 'vitest'
import { isInsideWorkspace, normalizeWorkspacePath, parseWorkspaceList } from '../src/core/workspace.js'

/**
 * 路径判定的形状锁。
 *
 * 这一组是绑定匹配的底座：绑定了 `D:\考研学习` 之后，
 * 「哪些会话算在这个工作区里」全靠这里的返回值。
 * 边界必须卡在目录层级上，不能因为大小写、斜杠方向、尾部分隔符就放行或误伤。
 */
describe('路径归一化', () => {
  it('斜杠、大小写、尾部分隔符都收敛到同一形态', () => {
    expect(normalizeWorkspacePath('D:\\考研学习')).toBe('d:\\考研学习')
    expect(normalizeWorkspacePath('d:/考研学习/')).toBe('d:\\考研学习')
    expect(normalizeWorkspacePath('  D:\\考研学习\\\\  ')).toBe('d:\\考研学习')
    expect(normalizeWorkspacePath('')).toBe('')
  })

  it('盘符根 `D:\\` 不会被剥成 `D:`（否则它和任何子目录都匹配不上）', () => {
    expect(normalizeWorkspacePath('D:\\')).toBe('d:\\')
  })
})

describe('是否落在工作区内', () => {
  const roots = ['D:\\考研学习']

  it('相等与子目录都算在里面', () => {
    expect(isInsideWorkspace('D:\\考研学习', roots)).toBe(true)
    expect(isInsideWorkspace('D:\\考研学习\\408-计算机学科专业基础', roots)).toBe(true)
    expect(isInsideWorkspace('D:\\考研学习\\408-计算机学科专业基础\\第二章', roots)).toBe(true)
  })

  it('斜杠方向与大小写不影响判定', () => {
    expect(isInsideWorkspace('d:/考研学习/数学-数二', roots)).toBe(true)
    expect(isInsideWorkspace('D:\\考研学习\\', roots)).toBe(true)
  })

  it('前缀相同但不在同一个目录里，必须判否', () => {
    // 卡在分隔符上：`考研学习2` 不是 `考研学习` 的子目录
    expect(isInsideWorkspace('D:\\考研学习2', roots)).toBe(false)
    expect(isInsideWorkspace('D:\\考研学习备份', roots)).toBe(false)
    expect(isInsideWorkspace('D:\\考研学习-旧', roots)).toBe(false)
  })

  it('其它盘、其它目录一律判否', () => {
    expect(isInsideWorkspace('D:\\MotionWeaver', roots)).toBe(false)
    expect(isInsideWorkspace('C:\\Work\\another-project', roots)).toBe(false)
    expect(isInsideWorkspace('E:\\考研学习', roots)).toBe(false)
  })

  it('多个允许目录取并集', () => {
    const many = ['D:\\考研学习', 'E:\\考研-数学']
    expect(isInsideWorkspace('D:\\考研学习\\政治', many)).toBe(true)
    expect(isInsideWorkspace('E:\\考研-数学\\高数', many)).toBe(true)
    expect(isInsideWorkspace('E:\\考研-英语', many)).toBe(false)
  })

  it('空 cwd 判否；空允许列表不在这里处理（由绑定层决定）', () => {
    expect(isInsideWorkspace('', roots)).toBe(false)
    expect(isInsideWorkspace('D:\\考研学习', [])).toBe(false)
  })

  it('盘符根本身能匹配它的子目录', () => {
    expect(isInsideWorkspace('D:\\考研学习', ['D:\\'])).toBe(true)
  })
})

describe('配置串解析', () => {
  it('分号与逗号都能当分隔符，带引号也能认', () => {
    expect(parseWorkspaceList('D:\\考研学习;E:\\考研-数学')).toEqual(['D:\\考研学习', 'E:\\考研-数学'])
    expect(parseWorkspaceList('D:\\考研学习, E:\\考研-数学')).toEqual(['D:\\考研学习', 'E:\\考研-数学'])
    expect(parseWorkspaceList('"D:\\考研学习"')).toEqual(['D:\\考研学习'])
    expect(parseWorkspaceList('  D:\\考研学习 ;; ')).toEqual(['D:\\考研学习'])
  })

  it('空值返回空列表', () => {
    expect(parseWorkspaceList('')).toEqual([])
    expect(parseWorkspaceList(undefined)).toEqual([])
    expect(parseWorkspaceList(null)).toEqual([])
  })
})
