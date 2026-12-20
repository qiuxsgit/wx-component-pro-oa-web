import { Alert, Button, Spin, Typography } from 'antd'
import { useLinkClickHandler } from 'react-router-dom'
import { ApiError, errorText } from './lib/api'
import { wechatType, type WeChatAccount } from './lib/model'

export function RouteButton({ to, children, type }: { to: string; children: string; type?: 'primary' }) {
  const follow = useLinkClickHandler(to)
  return <Button type={type} href={to} onClick={follow}>{children}</Button>
}

export function RequestError({ error, retry }: { error: unknown; retry?: () => void }) {
  const unavailable = error instanceof ApiError && error.code === 404
  return <Alert type="error" showIcon title={unavailable ? '无法访问此页面' : errorText(error)}
    action={retry && <Button size="small" onClick={retry}>重试</Button>} />
}

export function Loading() { return <div className="loading"><Spin delay={200} /></div> }

export function WeChatAccountHeading({ account }: { account: WeChatAccount }) {
  const name = account.nick_name || account.appid
  return <div className="wechat-account-heading">
    {account.head_img ? <img src={account.head_img} alt="" referrerPolicy="no-referrer" />
      : <span className="wechat-account-heading-avatar" aria-hidden>{Array.from(name)[0]}</span>}
    <div className="wechat-account-heading-text">
      <div className="wechat-account-heading-title"><h1 title={name}>{name}</h1><AccountStatus account={account} /></div>
      <div className="wechat-account-heading-id"><span>{wechatType(account)}</span><span aria-hidden>·</span>
        <Typography.Text title={account.appid} copyable={{ text: account.appid, tooltips: ['复制', '已复制'] }}>{account.appid}</Typography.Text>
      </div>
    </div>
  </div>
}

export function AccountStatus({ account }: { account: WeChatAccount }) {
  const authorized = account.auth_status === 1
  return <span className={authorized ? 'status-dot active' : 'status-dot warning'}>{authorized ? '已授权' : '需重新授权'}</span>
}
