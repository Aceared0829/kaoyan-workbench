import type { FileAdapter } from './store.js'

/** 内存文件系统：测试用，也可在无 fs 的环境做只读演示 */
export class MemoryFs implements FileAdapter {
  private files = new Map<string, string>()
  private dirs = new Set<string>()

  private norm(p: string): string {
    return p.replace(/\\/g, '/').replace(/\/+/g, '/')
  }

  async read(p: string): Promise<string | null> {
    return this.files.get(this.norm(p)) ?? null
  }
  async write(p: string, content: string): Promise<void> {
    this.files.set(this.norm(p), content)
  }
  async list(dir: string, ext?: string): Promise<string[]> {
    const d = this.norm(dir).replace(/\/$/, '') + '/'
    const out: string[] = []
    for (const key of this.files.keys()) {
      if (!key.startsWith(d)) continue
      const rest = key.slice(d.length)
      if (rest.includes('/')) continue
      if (ext && !rest.endsWith(ext)) continue
      out.push(rest)
    }
    return out.sort()
  }
  async exists(p: string): Promise<boolean> {
    return this.files.has(this.norm(p)) || this.dirs.has(this.norm(p))
  }
  async mkdir(p: string): Promise<void> {
    this.dirs.add(this.norm(p))
  }
  async remove(p: string): Promise<void> {
    this.files.delete(this.norm(p))
  }

  /** 测试辅助：直接看某个文件 */
  peek(p: string): string | undefined {
    return this.files.get(this.norm(p))
  }
  get size(): number {
    return this.files.size
  }
}
