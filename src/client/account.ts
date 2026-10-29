import { useEffect, useState } from 'react'

/**
 * 读取当前 DeepSeek 账号的个人资料。
 *
 * **为什么走 Host 路由而不是 client 直调 ctx.remote.account**
 * ------------------------------------------------------------------
 * `ctx.remote.account.getProfile(client)` 要求 `clientMetadata.version`，
 * 而那个版本号来自 DSH 源码构建时用 esbuild 内联的
 * `process.env.DSH_CLIENT_VERSION`。第三方插件的 bundle 是另外打的，
 * 这个 `define` 替换不存在，所以浏览器里 `process.env` 是 undefined，
 * 版本号永远取不到 —— Host 会直接拒绝这次调用。
 *
 * Host 进程里反而有真值（`cordis.patch.yml` 里就是用 `process.env` 读的），
 * 所以改由 Host 侧调用，client 只 fetch 一个同源接口 `/api/kaoyan/account`。
 *
 * 设计约束：
 * - 账号服务可能不存在（未登录 / 换 profile / 未挂载），全程 try/catch，
 *   任何失败都退化成「没有账号信息」，面板照常工作。
 * - 只在挂载时读一次；设置页是短生命周期的，下次打开会重读，够用且不引入订阅泄漏。
 */

export interface AccountProfile {
  id: string | null
  name: string | null
  contact: string | null
  avatarUrl?: string | null
}

export type AccountState =
  | { kind: 'loading' }
  | { kind: 'ready'; profile: AccountProfile }
  | { kind: 'signed-out' }
  | { kind: 'unavailable' }
  | { kind: 'failed' }

interface AccountEnvelope {
  ok: boolean
  value?: {
    kind: 'ready' | 'signed-out' | 'unavailable' | 'failed'
    profile?: AccountProfile
    reason?: string
  }
  error?: string
}

/** 与 bridge 保持同一套相对路径约定。 */
const ACCOUNT_URL = 'api/kaoyan/account'

export function useAccountProfile(): AccountState {
  const [state, setState] = useState<AccountState>({ kind: 'loading' })

  useEffect(() => {
    let alive = true
    const settle = (next: AccountState) => {
      if (alive) setState(next)
    }

    void (async () => {
      try {
        const res = await fetch(ACCOUNT_URL)
        if (!res.ok) {
          settle({ kind: 'failed' })
          return
        }
        const env = (await res.json()) as AccountEnvelope
        if (env?.ok !== true || !env.value) {
          settle({ kind: 'failed' })
          return
        }
        const v = env.value
        if (v.kind === 'ready' && v.profile) {
          settle({ kind: 'ready', profile: v.profile })
          return
        }
        if (v.kind === 'signed-out') {
          settle({ kind: 'signed-out' })
          return
        }
        settle({ kind: 'unavailable' })
      } catch {
        settle({ kind: 'failed' })
      }
    })()

    return () => {
      alive = false
    }
  }, [])

  return state
}
