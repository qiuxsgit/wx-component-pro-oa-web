import { Alert, Button } from 'antd'
import { useEffect, type ReactNode } from 'react'
import { NavLink, Outlet, useLocation, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom'
import type { WorkspaceDetail } from '../../lib/model'
import type { OperationContext } from '../Operations'
import type { PublishAccess } from './publishing'
import { contentPagePath, type Capabilities, type Capability, type View } from '../../lib/officialContent'
import { useRequest } from '../../lib/useRequest'
import { Loading, RequestError } from '../../ui'
import { Drafts } from './Drafts'
import { Materials } from './Materials'
import { PlatformDrafts } from './PlatformDrafts'
import { Publications } from './Publications'
import { MassSettings } from './MassSettings'
import './content.css'
import './publishing.css'

const labels: Record<View, string> = { drafts: '平台草稿', 'wechat-drafts': '微信草稿', records: '发布记录', materials: '素材库', settings: '群发设置' }

export function ContentLayout() {
  const props = useOutletContext<OperationContext>()
  const { path, workspace } = props
  const [capabilities, retry] = useRequest<Capabilities>(`${path}/capabilities`)
  const settings = workspace.permissions.some(p => p === 'oa.content.manage' || p === 'oa.mass.send')
  return <section className="oa-content panel">
    <nav className="oa-section-nav" aria-label="内容管理">
      {(Object.keys(labels) as View[]).filter(key => key !== 'settings' || settings).map(key =>
        <NavLink key={key} to={contentPagePath(path, key)}>{labels[key]}</NavLink>)}
    </nav>
    <div className="oa-content-main">
      <Outlet context={{ ...props, capabilities, retry } satisfies ContentContext} />
    </div>
  </section>
}

type ContentContext = OperationContext & {
  capabilities: ReturnType<typeof useRequest<Capabilities>>[0]
  retry: () => void
}

type ReadyContent = OperationContext & { caps: Capabilities; access: PublishAccess }

export function DraftsPage() {
  const { path, workspace } = useOutletContext<ContentContext>()
  return <PlatformDrafts path={path} canManage={workspace.permissions.includes('oa.content.manage')} />
}

export function CapabilityLayout() {
  const { capabilities, retry, ...props } = useOutletContext<ContentContext>()
  if (capabilities.status === 'loading') return <Loading />
  if (capabilities.status === 'error') return <RequestError error={capabilities.error} retry={retry} />
  const caps = capabilities.data
  const { workspace } = props
  const canManage = workspace.permissions.includes('oa.content.manage')
  const mayMass = workspace.permissions.includes('oa.mass.send')
  const wxPublish = !!caps.publish?.available
  const wxMass = wxPublish && !!caps.mass?.available
  const canMass = mayMass && wxMass
  const service = !!caps.service_account && !!caps.verified
  const access = {
    canManage, canMass, service,
    canPublish: workspace.permissions.includes('oa.publish') && wxPublish,
    canSelect: service && canMass && workspace.permissions.includes('oa.fans.view'),
    canDelete: workspace.permissions.includes('oa.publish.delete') && wxPublish,
    canPreview: canManage && wxMass,
  }
  return <Outlet context={{ ...props, caps, access } satisfies ReadyContent} />
}

export function MaterialsPage() {
  const { path, account, workspace, onReauthorize, caps, access } = useOutletContext<ReadyContent>()
  return <CapabilityGate capability={caps.material} onReauthorize={onReauthorize} workspace={workspace}>
    <Materials path={path} canManage={access.canManage} account={account} />
  </CapabilityGate>
}

export function WeChatDraftsPage() {
  const { path, account, workspace, onReauthorize, caps, access } = useOutletContext<ReadyContent>()
  const { state } = useLocation()
  const navigate = useNavigate()
  const fanIDs = !state?.fanOpenIDs ? undefined :
    access.canSelect && state.fanPath === path && state.fanOpenIDs.length >= 2 ? state.fanOpenIDs : null
  useEffect(() => {
    if (state?.fanOpenIDs) void navigate('.', { replace: true, state: null })
  }, [state, navigate])
  return <CapabilityGate capability={caps.draft} onReauthorize={onReauthorize} workspace={workspace}>
    {!caps.publish?.available && workspace.permissions.includes('oa.publish') && <Alert type="warning" showIcon title="请检查公众号的微信发布权限集。" />}
    {(workspace.permissions.includes('oa.mass.send') || access.canManage) && !access.canPreview && !access.canMass && <Alert type="warning" showIcon title="手机预览与群发暂不可用"
      description={!caps.verified ? '此操作需要微信认证，请先核对认证状态。' : '请核对公众号授权和微信群发权限。'} />}
    <Drafts path={path} access={access} initialIDs={fanIDs} account={account}
      showRecords={id => void navigate(contentPagePath(path, 'records') + '?job=' + encodeURIComponent(id))} />
  </CapabilityGate>
}

export function SettingsPage() {
  const { path, account, access } = useOutletContext<ReadyContent>()
  return access.canManage || access.canMass ? <MassSettings path={path} account={account} access={access} /> :
    <Alert type="warning" title="当前账号没有群发设置权限，请核对认证和授权。" />
}

export function RecordsPage() {
  const { path, account, caps, access } = useOutletContext<ReadyContent>()
  const [search, setSearch] = useSearchParams()
  return <Publications path={path} access={access} publishedCapability={caps.publish}
    account={account} openJob={search.get('job') ?? undefined} onCloseJob={() => {
      search.delete('job')
      setSearch(search)
    }} />
}

function CapabilityGate({ capability, workspace, onReauthorize, children }: {
  capability: Capability; workspace: WorkspaceDetail; onReauthorize: () => void; children: ReactNode
}) {
  if (capability.available) return children
  const canAuthorize = workspace.permissions.includes('authorizer.authorize')
  return <Alert type="warning" showIcon title={capability.reason === 'reauthorize' ? '此公众号的微信授权已失效' : '此公众号尚未授予内容管理权限集'}
    description={canAuthorize ? '重新授权时请检查对应的微信权限。' : '请联系工作空间管理员重新授权。'}
    action={canAuthorize && <Button size="small" onClick={onReauthorize}>重新授权</Button>} />
}
