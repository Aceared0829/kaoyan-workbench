import { describe, it, expect } from 'vitest'
import { classifyTurn } from '../src/core/classify.js'

/**
 * 判定器回归测试。
 *
 * 这些用例直接来自 2026-10-29 的真实误报：修插件的那次对话触发了
 * 「刚才这段有考研学习内容，但知识库没有新增条目」——
 * 而那段对话通篇在讲 `.kaoyan` 目录、工具注册、门控判据，一句学习都没有。
 *
 * 根因是判定只看「考研词」：`考研`、`知识点`、`错题本` 这些词
 * 在「讨论插件实现」和「真的在学」两种语境里都会出现。
 * 所以现在必须两段判：先否决开发信号，再看学习行为。
 */
describe('学习/开发判定', () => {
  describe('开发对话必须判为 develop（哪怕满是考研词）', () => {
    const cases = [
      '我们的考研插件绑定工作区吧，设置里面添加一个这样的功能',
      '考研记忆只在 D:\\考研学习 工作区内沉淀，帮我把 kaoyan_note_add 的 when 门控加上',
      '知识库的落盘路径改成 .kaoyan/notes，错题本也跟着改',
      '检查一下 bindings.json 的解析逻辑，跑一遍测试',
      '重启 dsh 之后 kaoyan_workbench 的工具才会生效',
      '把 STUDY_HINTS 收窄一点，避免误判',
      'git 提交这次改动，然后重新构建',
      '这个 bug 是因为工具无条件注册导致的',
      '类型检查过了没，冒烟测试跑一下',
    ]
    for (const text of cases) {
      it(text.slice(0, 28) + '…', () => {
        expect(classifyTurn(text)).toBe('develop')
      })
    }
  })

  describe('真实学习行为必须判为 study', () => {
    const cases = [
      '这道题我做错了，错因是忘了 Dijkstra 不能处理负权',
      '帮我记一下完全二叉树的最小高度怎么算',
      '我老搞混完全二叉树和满二叉树，怎么办',
      '今天做了 20 道数据结构，对了 14 个，35 分钟',
      '这个定理我没看懂，能推导一遍吗',
      '计组的 Cache 那章我总是记不住，帮我总结一下',
      '背单词的时候发现 abandon 和 abundant 容易混',
      '刚做完 660 题第 15 题算错了，怎么回事',
      '这个政治大题怎么答，帮我理一下要点',
    ]
    for (const text of cases) {
      it(text.slice(0, 28) + '…', () => {
        expect(classifyTurn(text)).toBe('study')
      })
    }
  })

  describe('中性内容不计数', () => {
    const cases = [
      '今天几号了',
      '你好',
      '谢谢',
      '我有点累',
      '这个界面挺好看的',
      '',
    ]
    for (const text of cases) {
      it(JSON.stringify(text), () => {
        expect(classifyTurn(text)).toBe('neutral')
      })
    }
  })

  it('开发信号优先于学习信号：同时出现时判 develop', () => {
    // 这句话既在说「知识点」（学习词）又在说「插件」（开发词）
    expect(classifyTurn('帮我记一下知识点，但先改插件的门控逻辑')).toBe('develop')
  })

  it('空值与非字符串不抛', () => {
    expect(classifyTurn('')).toBe('neutral')
    expect(classifyTurn(undefined as any)).toBe('neutral')
    expect(classifyTurn(null as any)).toBe('neutral')
  })

  it('只看行为不看名词：光提「考研」不算学习', () => {
    expect(classifyTurn('考研是明年十二月')).toBe('neutral')
    expect(classifyTurn('考研工作台的界面配色不错')).toBe('neutral')
  })
})
