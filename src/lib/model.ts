import type { ApiPath } from './api'

export type Role = 'owner' | 'admin' | 'user'

export interface Workspace { tenant_id: string; name: string; status: number; role: Role; identifier?: string; remark?: string }
export interface WorkspaceDetail extends Workspace { permissions: string[] }
export interface WeChatAccount {
  appid: string
  account_type: number
  service_type?: number | null
  nick_name: string
  head_img: string
  auth_status: number
}
export type WeChatAccountKind = '小程序' | '公众号' | '服务号' | '公众号类'

export const workspacePath = (id: string): ApiPath => `/tenants/${encodeURIComponent(id)}`
export const authorizerPath = (id: string, appid: string): ApiPath => `${workspacePath(id)}/authorizers/${encodeURIComponent(appid)}`

export function wechatType(account: WeChatAccount): WeChatAccountKind {
  if (account.account_type === 2) return '小程序'
  if (account.service_type === 2) return '服务号'
  if (account.service_type === 0 || account.service_type === 1) return '公众号'
  return '公众号类'
}
