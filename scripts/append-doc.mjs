/**
 * 往交接文档追加一节（UTF-8 无 BOM，LF 换行）。
 *
 * 为什么用脚本而不是直接 echo：PowerShell 会把中文写坏过一次，
 * 那次事故把 src/index.ts 的注释和字符串字面量全毁了，只能重写整个文件。
 * 凡是往中文文档里写字，一律走这个脚本。
 *
 * 跑法：node ./append-doc.mjs "C:/path/to/doc.md" "C:/path/to/section.md"
 */
import { readFileSync, writeFileSync } from 'node:fs'

const [, , docPath, sectionPath] = process.argv
if (!docPath || !sectionPath) {
  console.error('用法：node append-doc.mjs <文档> <要追加的片段>')
  process.exit(1)
}

const doc = readFileSync(docPath, 'utf8')
const section = readFileSync(sectionPath, 'utf8')

// 保证片段前留一个空行，且不重复累积空行
const trimmed = doc.replace(/[\r\n]+$/, '')
const next = `${trimmed}\n\n${section.replace(/^[\r\n]+/, '')}`

writeFileSync(docPath, next, 'utf8')
console.log(`已追加到 ${docPath}：${doc.length} → ${next.length} 字符`)
