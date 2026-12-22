import { Tooltip, Typography } from 'antd'
import type { Fan } from '../lib/fans'

const labels: Record<string, string> = {
  ADD_SCENE_QR_CODE: '扫码关注', ADD_SCENE_SEARCH: '公众号搜索', ADD_SCENE_ACCOUNT_MIGRATION: '账号迁移',
  ADD_SCENE_PROFILE_CARD: '名片分享', ADD_SCENE_PROFILE_LINK: '图文页关注', ADD_SCENE_WECHAT_ADVERTISEMENT: '微信广告',
  ADD_SCENE_OTHERS: '其他', ADD_SCENE_WXA: '小程序', ADD_SCENE_OFFICIAL_ACCOUNT: '公众号',
}
export const sceneName = (scene?: string) => scene ? labels[scene] ?? scene : '—'
export const dateTime = (time?: number) => time ? new Date((time + 28800) * 1000).toISOString().slice(0,16).replace('T',' ') : '—'
export function FanIDs({ fan, full = false }: { fan: Fan; full?: boolean }) {
  return <>{[['OpenID', fan.openid], ['UnionID', fan.unionid]].map(([name,id]) =>
    <div className="identity" key={name}><span>{name}</span>{id ? <>
      <Tooltip title={id}><code>{full || id.length <= 14 ? id : id.slice(0,6) + '…' + id.slice(-6)}</code></Tooltip>
      <Typography.Text copyable={{ text: id, tooltips: ['复制 ' + name, '已复制'] }} />
    </> : <code>—</code>}</div>)}</>
}
