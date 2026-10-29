import type { KaoyanConfig } from './types.js'
import { inferExamDate } from './phase.js'

/**
 * 22408 默认配置：政治 + 英语二 + 数学二 + 408。
 * 这不是写死的模板，只是首次运行时的初值——用户可以在面板设置里全改。
 */
export function createDefaultConfig(cohort = 28, name = ''): KaoyanConfig {
  return {
    schema: 'kaoyan.config.v1',
    profile: {
      name,
      cohort,
      examDate: inferExamDate(cohort),
      examDateConfirmed: false,
    },
    subjects: [
      {
        id: 'math2',
        name: '数学二',
        code: '302',
        fullScore: 150,
        color: '#5B8FF9',
        icon: 'sigma',
        groups: [
          {
            id: 'calc',
            name: '高等数学',
            chapters: [
              { id: 'c01', name: '第01章 函数极限连续' },
              { id: 'c02', name: '第02章 一元函数微分学' },
              { id: 'c03', name: '第03章 一元函数积分学' },
              { id: 'c04', name: '第04章 多元函数微分学' },
              { id: 'c05', name: '第05章 二重积分' },
              { id: 'c06', name: '第06章 常微分方程' },
            ],
          },
          {
            id: 'linalg',
            name: '线性代数',
            chapters: [
              { id: 'l01', name: '第01章 行列式' },
              { id: 'l02', name: '第02章 矩阵' },
              { id: 'l03', name: '第03章 向量' },
              { id: 'l04', name: '第04章 线性方程组' },
              { id: 'l05', name: '第05章 特征值与特征向量' },
              { id: 'l06', name: '第06章 二次型' },
            ],
          },
        ],
      },
      {
        id: 'c408',
        name: '408',
        code: '408',
        fullScore: 150,
        color: '#2FBF87',
        icon: 'cpu',
        groups: [
          {
            id: 'ds',
            name: '数据结构',
            chapters: [
              { id: 'ds01', name: '第01章 绪论' },
              { id: 'ds02', name: '第02章 线性表' },
              { id: 'ds03', name: '第03章 栈队列和数组' },
              { id: 'ds04', name: '第04章 串' },
              { id: 'ds05', name: '第05章 树与二叉树' },
              { id: 'ds06', name: '第06章 图' },
              { id: 'ds07', name: '第07章 查找' },
              { id: 'ds08', name: '第08章 排序' },
            ],
          },
          {
            id: 'co',
            name: '计算机组成原理',
            chapters: [
              { id: 'co01', name: '第01章 计算机系统概述' },
              { id: 'co02', name: '第02章 数据的表示和运算' },
              { id: 'co03', name: '第03章 存储系统' },
              { id: 'co04', name: '第04章 指令系统' },
              { id: 'co05', name: '第05章 中央处理器' },
              { id: 'co06', name: '第06章 总线' },
              { id: 'co07', name: '第07章 输入输出系统' },
            ],
          },
          {
            id: 'os',
            name: '操作系统',
            chapters: [
              { id: 'os01', name: '第01章 计算机系统概述' },
              { id: 'os02', name: '第02章 进程与线程' },
              { id: 'os03', name: '第03章 内存管理' },
              { id: 'os04', name: '第04章 文件管理' },
              { id: 'os05', name: '第05章 输入输出管理' },
            ],
          },
          {
            id: 'net',
            name: '计算机网络',
            chapters: [
              { id: 'net01', name: '第01章 计算机网络体系结构' },
              { id: 'net02', name: '第02章 物理层' },
              { id: 'net03', name: '第03章 数据链路层' },
              { id: 'net04', name: '第04章 网络层' },
              { id: 'net05', name: '第05章 传输层' },
              { id: 'net06', name: '第06章 应用层' },
            ],
          },
        ],
      },
      {
        id: 'eng2',
        name: '英语二',
        code: '204',
        fullScore: 100,
        color: '#E5A812',
        icon: 'book',
        groups: [
          {
            id: 'vocab',
            name: '基础',
            chapters: [
              { id: 'e01', name: '单词' },
              { id: 'e02', name: '长难句' },
            ],
          },
          {
            id: 'reading',
            name: '客观题',
            chapters: [
              { id: 'e03', name: '完形填空' },
              { id: 'e04', name: '阅读 Part A' },
              { id: 'e05', name: '新题型 Part B' },
            ],
          },
          {
            id: 'writing',
            name: '主观题',
            chapters: [
              { id: 'e06', name: '翻译 Part C' },
              { id: 'e07', name: '小作文' },
              { id: 'e08', name: '大作文（图表）' },
            ],
          },
        ],
      },
      {
        id: 'pol',
        name: '政治',
        code: '101',
        fullScore: 100,
        color: '#E8684A',
        icon: 'flag',
        groups: [
          {
            id: 'pol-main',
            name: '五门',
            chapters: [
              { id: 'p01', name: '马原' },
              { id: 'p02', name: '毛中特' },
              { id: 'p03', name: '史纲' },
              { id: 'p04', name: '思修法基' },
              { id: 'p05', name: '时政与当代' },
            ],
          },
        ],
      },
    ],
    budget: { weekday: 3.5, weekend: 4.5 },
    review: { intervals: [1, 2, 4, 7, 15, 30] },
    ui: { theme: 'auto', density: 'comfortable' },
  }
}

/** 可选的科目组合模板，供首次运行引导使用 */
export const SUBJECT_PRESETS = [
  { id: '22408', label: '22408 · 政治 + 英语二 + 数学二 + 408', subjects: ['pol', 'eng2', 'math2', 'c408'] },
  { id: '11408', label: '11408 · 政治 + 英语一 + 数学一 + 408', subjects: ['pol', 'eng1', 'math1', 'c408'] },
  { id: 'only-two', label: '只考数学二 + 408', subjects: ['math2', 'c408'] },
  { id: 'custom', label: '自定义', subjects: [] },
] as const
