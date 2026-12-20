import { Alert } from 'antd'
import { lazy, Suspense } from 'react'
import { authorizerPath, workspacePath, type WeChatAccount, type WorkspaceDetail } from '../lib/model'
import { useRequest } from '../lib/useRequest'
import { consolePath, type Target } from '../routes'
import { Loading, RequestError } from '../ui'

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
  const reauthorize = () => window.location.assign(consolePath(target))
  return <Suspense fallback={<Loading />}>
    {page === 'content' && <Content {...props} onReauthorize={reauthorize} />}
    {page === 'menu' && <Menu {...props} onReauthorize={reauthorize} />}
    {page === 'auto-reply' && <AutoReply {...props} />}
  </Suspense>
}
