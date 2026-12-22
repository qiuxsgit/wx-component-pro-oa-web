import { Alert, Button } from 'antd'
import { useEffect, type ReactNode } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import type { WeChatAccount, WorkspaceDetail } from '../../lib/model'
import { contentPath, type Capabilities, type Capability, type View } from '../../lib/officialContent'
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

export function OfficialContentPage({ workspace, account, onReauthorize }: {
  workspace: WorkspaceDetail; account: WeChatAccount; onReauthorize: () => void
}) {
  const path = contentPath(workspace.tenant_id, account.appid)
  const [search, setSearch] = useSearchParams()
  const requested = search.get('view')
  const view: View = requested === 'wechat-drafts' || requested === 'records' || requested === 'materials' || requested === 'settings' ? requested : 'drafts'
  const [capabilities, retry] = useRequest<Capabilities>(`${path}/capabilities`)
  const canManage = workspace.permissions.includes('oa.content.manage')
  const { state } = useLocation()
  const caps = capabilities.status === 'success' ? capabilities.data : undefined
  const mayMass = workspace.permissions.includes('oa.mass.send')
  const wxPublish = !!caps?.publish?.available
  const wxMass = wxPublish && !!caps?.mass?.available
  const canMass = mayMass && wxMass
  const service = !!caps?.service_account && !!caps?.verified
  const access = {
    canManage, canMass, service,
    canPublish: workspace.permissions.includes('oa.publish') && wxPublish,
    canSelect: service && canMass && workspace.permissions.includes('oa.fans.view'),
    canDelete: workspace.permissions.includes('oa.publish.delete') && wxPublish,
    canPreview: canManage && wxMass,
  }
  const fanIDs = !state?.fanOpenIDs ? undefined :
    access.canSelect && state.fanPath === path && state.fanOpenIDs.length >= 2 ? state.fanOpenIDs : null
  useEffect(() => {
    if (caps && state?.fanOpenIDs) setSearch(search, { replace: true, state: null })
  }, [state, caps, setSearch, search])
  return <section className="oa-content panel">
    <nav className="oa-section-nav" aria-label="内容管理">
      {(Object.keys(labels) as View[]).filter(key => key !== 'settings' || canManage || mayMass).map(key => <button type="button" key={key} onClick={() => setSearch({ view: key })}
        aria-current={key === view ? 'page' : undefined}>{labels[key]}</button>)}
    </nav>
    <div className="oa-content-main">
      {view === 'drafts' && <PlatformDrafts path={path} canManage={canManage} />}
      {view !== 'drafts' && capabilities.status === 'loading' && <Loading />}
      {view !== 'drafts' && capabilities.status === 'error' && <RequestError error={capabilities.error} retry={retry} />}
      {capabilities.status === 'success' && <>
        {view === 'materials' && <CapabilityGate capability={capabilities.data.material} onReauthorize={onReauthorize} workspace={workspace}>
          <Materials path={path} canManage={canManage} account={account} />
        </CapabilityGate>}
        {view === 'wechat-drafts' && <CapabilityGate capability={capabilities.data.draft} onReauthorize={onReauthorize} workspace={workspace}>
          {!wxPublish && workspace.permissions.includes('oa.publish') && <Alert type="warning" showIcon title="请检查公众号的微信发布权限集。" />}
          {(mayMass || canManage) && !wxMass && <Alert type="warning" showIcon title="手机预览与群发暂不可用"
            description={!caps?.verified ? '此操作需要微信认证，请先核对认证状态。' : '请核对公众号授权和微信群发权限。'} />}
          <Drafts key={path} path={path} access={access} initialIDs={fanIDs}
            account={account} showRecords={id => setSearch({ view: 'records', job: id })} />
        </CapabilityGate>}
        {view === 'settings' && (canManage || canMass ? <MassSettings key={path} path={path} account={account} access={access} /> :
          <Alert type="warning" title="当前账号没有群发设置权限，请核对认证和授权。" />)}
        {view === 'records' && <Publications key={path} path={path} access={access} publishedCapability={capabilities.data.publish}
          account={account} openJob={search.get('job') ?? undefined} onCloseJob={() => setSearch({ view: 'records' })} />}
      </>}
    </div>
  </section>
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
