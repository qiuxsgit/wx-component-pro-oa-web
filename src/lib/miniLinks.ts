import { useState } from 'react'
import { api, ApiError, errorText } from './api'
import { authorizerPath, type WeChatAccount } from './model'
import type { MenuButton, MenuPath } from './officialMenu'
import { useRequest } from './useRequest'

export interface MiniLink {
  appid?: string
  username?: string
  nickname?: string
  headimg_url?: string
  status: number
  released?: number
  selected?: number
}

export function candidates(accounts: WeChatAccount[]) {
  return accounts.filter(a => a.account_type === 2 && a.auth_status === 1)
}

export function linkState(items: MiniLink[], id: string) {
  const row = items.find(item => item.appid === id)
  const status = row?.status
  const uncertain = !row && items.some(item => !item.appid)
  const label = row ? statusLabel(row.status) : uncertain ? '待核实' : '未关联'
  const incomplete = status === 12 || status === 2 || status === 3 || (!row && !uncertain)
  return { label, canLink: !row || status === 3, incomplete }
}

export function statusLabel(status: number) {
  switch (status) {
    case 1: return '已关联'
    case 12: return '待公众号管理员确认'
    case 2: return '待小程序管理员确认'
    case 3: return '小程序管理员已拒绝'
    default: return '待核实'
  }
}

export type LinkTarget = { appid: string; nickname?: string; unlink?: boolean }

export function useMiniLinks(tid: string, appid: string, enabled: boolean) {
  const path = `${authorizerPath(tid, appid)}/mini-links` as const
  const [result, refresh] = useRequest<{ items: MiniLink[] }>(enabled ? path : null)
  const [receipt, setReceipt] = useState<{ id: string; unlink: boolean; unknown: boolean }>()
  const items = result.status === 'success' ? result.data.items : undefined
  const current = items?.find(item => item.appid === receipt?.id)
  const removed = items && !current && items.every(item => item.appid)
  const message = !receipt ? '' : receipt.unknown ? '申请结果未知，请刷新核对关联状态，避免重复提交。'
    : receipt.unlink ? removed ? '已解除关联。' : '解除申请已提交，等待公众号管理员在微信确认。'
      : current?.status === 1 ? '小程序已关联。'
        : '关联申请已提交，' + (current ? statusLabel(current.status) : '等待公众号管理员确认') + '。'

  async function submit(target: LinkTarget, notify: boolean, show: boolean) {
    const { appid: id, unlink = false } = target
    const body = unlink ? { appid: id } : { appid: id, notify_users: notify, show_profile: show }
    let unknown = false
    try {
      await api(`${path}/${unlink ? 'unlink' : 'link'}`, { method: 'POST', body })
    } catch (err) {
      // 网关或连接中断不能说明微信没有受理。
      if (err instanceof ApiError && err.subCode !== 50205 && (err.subCode || err.code < 500)) throw err
      unknown = true
    }
    setReceipt({ id, unlink, unknown })
    refresh()
  }
  return { items, refresh, submit, receipt, message, loading: result.status === 'loading',
    error: result.status === 'error' ? errorText(result.error) : '' }
}

export type MiniLinksControl = ReturnType<typeof useMiniLinks>

export function unlinkedButtons(buttons: MenuButton[], items: MiniLink[]) {
  const issues: { path: MenuPath; name: string; label: string }[] = []
  function check(button: MenuButton, path: MenuPath) {
    if (button.type !== 'miniprogram' || !button.appid) return
    const { label, incomplete } = linkState(items, button.appid)
    if (incomplete) issues.push({ path, name: button.name, label })
  }
  buttons.forEach((button, i) => {
    check(button, [i])
    button.sub_button?.forEach((child, j) => check(child, [i, j]))
  })
  return issues
}
