import { describe, it, expect } from 'vitest'
import {
  emptyBindingFile,
  parseBindingFile,
  resolveBoundWorkspace,
  isBound,
  bindingLabel,
  BINDING_SCHEMA,
  type WorkspaceBinding,
} from '../src/core/binding.js'

/**
 * 绑定层的形状锁。
 *
 * 绑定是这个插件唯一的作用域判据：绑定了 `D:\考研学习`，就只有那个目录
 * （含子目录）里的会话能看到 kaoyan_* 工具、读到沉淀规则、收到补记提醒。
 * 所以这里的边界必须钉死——多放一个目录，就等于又在别的工作区里打扰人。
 */
describe('绑定文件解析', () => {
  it('空 / 坏数据退化成空绑定，不抛', () => {
    expect(parseBindingFile(null).workspaces).toEqual([])
    expect(parseBindingFile(undefined).workspaces).toEqual([])
    expect(parseBindingFile('nonsense').workspaces).toEqual([])
    expect(parseBindingFile({}).workspaces).toEqual([])
    expect(parseBindingFile({ workspaces: 'not-an-array' }).workspaces).toEqual([])
  })

  it('丢弃没有 path 的项', () => {
    const f = parseBindingFile({
      workspaces: [{ path: '' }, { title: '没路径' }, { path: 'D:\\考研学习' }],
    })
    expect(f.workspaces).toHaveLength(1)
    expect(f.workspaces[0]!.path).toBe('D:\\考研学习')
  })

  it('同一路径重复出现只留第一条（大小写与斜杠归一后比较）', () => {
    const f = parseBindingFile({
      workspaces: [
        { path: 'D:\\考研学习', boundAt: '2026-10-29T00:00:00.000Z' },
        { path: 'd:/考研学习/', boundAt: '2026-10-30T00:00:00.000Z' },
      ],
    })
    expect(f.workspaces).toHaveLength(1)
  })

  it('缺 boundAt 时补一个占位值，不丢这条绑定', () => {
    const f = parseBindingFile({ workspaces: [{ path: 'D:\\考研学习' }] })
    expect(f.workspaces).toHaveLength(1)
    expect(typeof f.workspaces[0]!.boundAt).toBe('string')
  })

  it('解析结果总是当前 schema', () => {
    expect(parseBindingFile({ workspaces: [] }).schema).toBe(BINDING_SCHEMA)
    expect(emptyBindingFile().schema).toBe(BINDING_SCHEMA)
  })

  it('title 留空时不带上该字段（避免空字符串覆盖显示名）', () => {
    const f = parseBindingFile({ workspaces: [{ path: 'D:\\考研学习', title: '' }] })
    expect(f.workspaces[0]).not.toHaveProperty('title')
  })
})

describe('绑定匹配', () => {
  const bindings: WorkspaceBinding[] = [{ path: 'D:\\考研学习', boundAt: '2026-10-29T00:00:00.000Z' }]

  it('绑定目录本身算命中', () => {
    expect(isBound('D:\\考研学习', bindings)).toBe(true)
  })

  it('绑定目录的子目录也算命中', () => {
    expect(isBound('D:\\考研学习\\408-计算机学科专业基础', bindings)).toBe(true)
    expect(isBound('D:\\考研学习\\408-计算机学科专业基础\\第二章', bindings)).toBe(true)
  })

  it('斜杠方向与大小写不影响', () => {
    expect(isBound('d:/考研学习/数学-数二', bindings)).toBe(true)
  })

  it('前缀相同但不是子目录 → 不命中', () => {
    expect(isBound('D:\\考研学习2', bindings)).toBe(false)
    expect(isBound('D:\\考研学习备份', bindings)).toBe(false)
  })

  it('其它工作区 → 不命中（这就是「不打扰工程会话」的核心）', () => {
    expect(isBound('D:\\MotionWeaver', bindings)).toBe(false)
    expect(isBound('C:\\Work\\another-project', bindings)).toBe(false)
  })

  it('没有任何绑定时一律不命中（新用户装上不会立刻乱记）', () => {
    expect(isBound('D:\\考研学习', [])).toBe(false)
    expect(isBound('', bindings)).toBe(false)
  })

  it('返回最具体的那一个：同时绑了父目录和子目录，子目录会话用子目录', () => {
    const nested: WorkspaceBinding[] = [
      { path: 'D:\\考研学习', boundAt: '2026-10-29T00:00:00.000Z' },
      { path: 'D:\\考研学习\\408-计算机学科专业基础', boundAt: '2026-10-29T00:00:00.000Z' },
    ]
    expect(resolveBoundWorkspace('D:\\考研学习\\政治', nested)?.path).toBe('D:\\考研学习')
    expect(resolveBoundWorkspace('D:\\考研学习\\408-计算机学科专业基础\\第5章', nested)?.path).toBe(
      'D:\\考研学习\\408-计算机学科专业基础',
    )
  })
})

describe('绑定显示名', () => {
  it('优先用 title', () => {
    expect(bindingLabel({ path: 'D:\\考研学习', boundAt: '', title: '我的考研' })).toBe('我的考研')
  })

  it('没有 title 时用目录名', () => {
    expect(bindingLabel({ path: 'D:\\考研学习', boundAt: '' })).toBe('考研学习')
    expect(bindingLabel({ path: 'D:\\考研学习\\', boundAt: '' })).toBe('考研学习')
  })
})
