import type { FileAdapter } from './core/store.js'

/**
 * 真实的文件系统适配器（Node 侧）。
 * 用动态 import 是为了不在浏览器 bundle 里带上 node:fs。
 */
export function createNodeFsAdapter(): FileAdapter {
  let fsMod: typeof import('node:fs/promises') | null = null
  const load = async () => {
    if (!fsMod) fsMod = await import('node:fs/promises')
    return fsMod
  }

  return {
    async read(p) {
      const fs = await load()
      try {
        return await fs.readFile(p, 'utf8')
      } catch (e: unknown) {
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null
        throw e
      }
    },
    async write(p, content) {
      const fs = await load()
      await fs.writeFile(p, content, 'utf8')
    },
    async list(dir, ext) {
      const fs = await load()
      try {
        const entries = await fs.readdir(dir)
        return entries.filter((f) => (ext ? f.endsWith(ext) : true)).sort()
      } catch (e: unknown) {
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') return []
        throw e
      }
    },
    async exists(p) {
      const fs = await load()
      try {
        await fs.access(p)
        return true
      } catch {
        return false
      }
    },
    async mkdir(p) {
      const fs = await load()
      await fs.mkdir(p, { recursive: true })
    },
    async remove(p) {
      const fs = await load()
      await fs.rm(p, { force: true })
    },
  }
}
