import { api, type ApiPath } from './api'

export interface FanTag {
  id: string
  wx_id?: string
  local: boolean
  name: string
  count: number
  actual: number
  pending: number
}

export interface Fan {
  id: string
  openid?: string
  unionid?: string
  remark?: string
  wx_remark?: string
  scene?: string
  followed?: number
  ended?: number
  tags?: string[]
}

export interface FanPage {
  items: Fan[]
  openids?: string[]
  total: number
  active: number
  selected: number
  added: number
  lost: number
  scenes: string[]
  can_mass: boolean
  can_remark: boolean
}

export interface FanLog { kind: string; happened: number; detail: string }
export type Merge = { local: number; wx: number; overlap: number; total: number; revision: string }
export const fanRequest = <T>(path: ApiPath, action: string, body: object, signal?: AbortSignal) =>
  api<T>(`${path}/fans/${action}`, { method: 'POST', body, signal })
