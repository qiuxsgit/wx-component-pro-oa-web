import { Alert } from 'antd'
import { lazy, Suspense } from 'react'
import { authorizerPath, workspacePath, type WeChatAccount, type WorkspaceDetail } from '../lib/model'
import { useRequest } from '../lib/useRequest'
import { consolePath, type Target } from '../routes'
import { Loading, RequestError } from '../ui'

const Fans = lazy(() => import('./Fans').then(m => ({ default: m.Fans })))
const Analytics = lazy(() => import('./Analytics').then(m => ({ default: m.Analytics })))
const Editor = lazy(() => import('./officialContent/DraftEditor').then(m => ({ default: m.OfficialDraftEditor })))
const Content = lazy(() => import('./officialContent/ContentPage').then(m => ({ default: m.OfficialContentPage })))
const Menu = lazy(() => import('./officialMenu/MenuPage').then(m => ({ default: m.MenuPage })))
const AutoReply = lazy(() => import('./AutoReply').then(m => ({ default: m.AutoReply })))

export function Operations({ target }: { target: Target }) {
  const { tid, appid, page } = target
  const [workspace, retryWorkspace] = useRequest<WorkspaceDetail>(workspacePath(tid))
  const [account, retryAccount] = useRequest<WeChatAccount>(page === 'editor' ? null : authorizerPath(tid, appid))
  if (workspace.status === 'error') return <RequestError error={workspace.error} retry={retryWorkspace} />
  if (workspace.status === 'loading') return <Loading />
  if (page === 'editor') return <Suspense fallback={<Loading />}><Editor workspace={workspace.data} appid={appid} /></Suspense>
  if (account.status === 'error') return <RequestError error={account.error} retry={retryAccount} />
  if (account.status === 'loading') return <Loading />
  if (account.data.account_type !== 1) return <Alert type="warning" showIcon title="此微信账号不支持公众号运营。" />
  const props = { workspace: workspace.data, account: account.data }
  const path = `${authorizerPath(tid, appid)}/content` as const
  const permissions = props.workspace.permissions
  if ((page === 'fans' && !permissions.some(p => p === 'oa.fans.manage' || p === 'oa.fans.view')) ||
    (page === 'analytics' && !permissions.includes('oa.analytics.view'))) {
    return <Alert type="warning" showIcon title="当前成员无权访问此栏目。" />
  }
  const reauthorize = () => window.location.assign(consolePath(target))
  return <Suspense fallback={<Loading />}>
    {page === 'content' && <Content {...props} onReauthorize={reauthorize} />}
    {page === 'fans' && <Fans path={path} {...props} />}
    {page === 'analytics' && <Analytics path={path} {...props} />}
    {page === 'menu' && <Menu {...props} onReauthorize={reauthorize} />}
    {page === 'auto-reply' && <AutoReply {...props} />}
  </Suspense>
}
