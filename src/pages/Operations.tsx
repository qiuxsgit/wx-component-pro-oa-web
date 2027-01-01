import { Alert } from 'antd'
import { lazy, Suspense } from 'react'
import { Outlet, useOutletContext } from 'react-router-dom'
import type { AccountContext } from '../Workbench'
import type { NotificationAccount } from '../lib/api'
import { authorizerPath, workspacePath, type WorkspaceDetail } from '../lib/model'
import { contentPath } from '../lib/officialContent'
import { LinkReceipts, useLinkReceipts } from '../lib/miniLinks'
import { useRequest } from '../lib/useRequest'
import { consolePath } from '../routes'
import { Loading, RequestError } from '../ui'

const Notifications = lazy(() => import('./Notifications').then(m => ({ default: m.Notifications })))
const Fans = lazy(() => import('./Fans').then(m => ({ default: m.Fans })))
const Analytics = lazy(() => import('./Analytics').then(m => ({ default: m.Analytics })))
const Editor = lazy(() => import('./officialContent/DraftEditor').then(m => ({ default: m.OfficialDraftEditor })))
const MiniLinks = lazy(() => import('./miniLinks/MiniLinks').then(m => ({ default: m.MiniLinks })))
const Menu = lazy(() => import('./officialMenu/MenuPage').then(m => ({ default: m.MenuPage })))
const AutoReply = lazy(() => import('./AutoReply').then(m => ({ default: m.AutoReply })))

export type OperationContext = {
  workspace: WorkspaceDetail
  account: NotificationAccount
  path: ReturnType<typeof contentPath>
  onReauthorize: () => void
}

export function EditorPage() {
  const { target, operator } = useOutletContext<AccountContext>()
  const [workspace, retry] = useRequest<WorkspaceDetail>(workspacePath(target.tid))
  if (workspace.status === 'error') return <RequestError error={workspace.error} retry={retry} />
  if (workspace.status === 'loading') return <Loading />
  return <Suspense fallback={<Loading />}><Editor workspace={{ ...workspace.data, permissions: operator.permissions ?? [] }} appid={target.appid} /></Suspense>
}

export function Operations() {
  const { target, operator } = useOutletContext<AccountContext>()
  const receipts = useLinkReceipts()
  const { tid, appid } = target
  const [workspace, retryWorkspace] = useRequest<WorkspaceDetail>(workspacePath(tid))
  const [account, retryAccount] = useRequest<NotificationAccount>(authorizerPath(tid, appid))
  if (workspace.status === 'error') return <RequestError error={workspace.error} retry={retryWorkspace} />
  if (workspace.status === 'loading') return <Loading />
  if (account.status === 'error') return <RequestError error={account.error} retry={retryAccount} />
  if (account.status === 'loading') return <Loading />
  if (account.data.account_type !== 1) return <Alert type="warning" showIcon title="此微信账号不支持公众号运营。" />
  const context: OperationContext = {
    workspace: { ...workspace.data, permissions: operator.permissions ?? [] },
    account: account.data, path: contentPath(tid, appid),
    onReauthorize: () => window.location.assign(consolePath(target)),
  }
  return <LinkReceipts value={receipts}>
    <Suspense fallback={<Loading />}><Outlet context={context} /></Suspense>
  </LinkReceipts>
}

export function FansPage() {
  const props = useOutletContext<OperationContext>()
  return props.workspace.permissions.some(p => p === 'oa.fans.manage' || p === 'oa.fans.view')
    ? <Fans {...props} /> : <Alert type="warning" showIcon title="当前成员无权访问此栏目。" />
}

export function AnalyticsPage() {
  const props = useOutletContext<OperationContext>()
  return props.workspace.permissions.includes('oa.analytics.view')
    ? <Analytics {...props} /> : <Alert type="warning" showIcon title="当前成员无权访问此栏目。" />
}

export function MiniLinksPage() {
  return <MiniLinks {...useOutletContext<OperationContext>()} />
}

export function MenuPage() {
  return <Menu {...useOutletContext<OperationContext>()} />
}

export function ReplyPage() {
  return <AutoReply {...useOutletContext<OperationContext>()} />
}

function NotificationPage({ kind }: { kind: 'oa_subscribe' | 'oa_template' }) {
  const { workspace, account } = useOutletContext<OperationContext>()
  const permission = kind === 'oa_subscribe' ? 'oa.subscribe' : 'oa.template'
  return <Notifications tid={workspace.tenant_id} account={account} kind={kind}
    canViewFans={kind === 'oa_subscribe' && workspace.permissions.includes('oa.fans.view')}
    canManage={workspace.permissions.includes(permission + '.manage')}
    canSend={workspace.permissions.includes(permission + '.send')} />
}

export function SubscriptionPage() {
  return <NotificationPage kind="oa_subscribe" />
}

export function TemplatePage() {
  return <NotificationPage kind="oa_template" />
}
