import { standaloneSite, type Target } from '../routes'

export type Operator = {
  operator_id: string
  can_manage_keys: boolean
  accounts: { appid: string; name: string; type: '公众号' | '服务号' }[]
}

export class APIError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

export async function oaAPI<T>(target: Target, path: `/${string}`, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers)
  if (options.method && options.method !== 'GET') headers.set('X-Workspace-Request', '1')
  if (options.body) headers.set('Content-Type', 'application/json')
  const response = await fetch(`/api/oa/v1/tenants/${target.tid}/authorizers/${target.appid}${path}`, {
    ...options, headers, credentials: 'same-origin',
  })
  if (!response.ok) {
    const error = response.status === 403 ? '当前账号没有此公众号或该操作的权限。请返回微信工作台核对。'
      : response.status === 404 ? '公众号工作台尚未启用，或记录已不存在。'
        : '暂时无法完成操作，请稍后重试。'
    throw new APIError(response.status, error)
  }
  return await response.json() as T
}

export function loginPath(target: Target): string {
  const path = standaloneSite ? '/api/oa/v1/handoff/start' : '/oa-entry'
  return `${path}?${new URLSearchParams({ tid: target.tid, appid: target.appid, page: target.page })}`
}
