import {
  AppstoreOutlined, CalendarOutlined, HomeOutlined, TeamOutlined, BarChartOutlined, ArrowLeftOutlined, BellOutlined, BookOutlined, DashboardOutlined, DownOutlined, KeyOutlined,
  FileTextOutlined, LinkOutlined, MenuOutlined, MessageOutlined, MenuFoldOutlined, MenuUnfoldOutlined, RightOutlined, LogoutOutlined, SafetyOutlined,
} from '@ant-design/icons'
import { Alert, Button, Dropdown, Spin, Tag, Typography } from 'antd'
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useMatches, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { AccountIdentity, Brand, BrandProvider, FollowWeChat, RouteButton, useBrand } from './ui'
import { WorkspaceCredits } from './WorkspaceCredits'
import { ApiError, oaAPI, type Operator, type WorkspaceOperator } from './lib/api'
import { consolePath, consoleUserPath, loginPath, resumePath, oaPath, routeTarget, shouldStartHandoff, type Target, type OATarget, type WorkspaceTarget } from './routes'
import { OperationsWorkspace } from './pages/operations/Workspace'
import { AccessKeys } from './pages/AccessKeys'

export function Site() {
  return <BrandProvider><Outlet /></BrandProvider>
}

export function Home() {
  return <Entry><Alert type="info" showIcon title="请从微信工作台的公众号账号详情进入" /></Entry>
}

export function NotFound() {
  return <Entry><Alert type="warning" showIcon title="404 · 页面不存在" /></Entry>
}

export function AccountLayout() {
  const target = routeTarget(useParams(), useMatches().at(-1)?.handle)
  return target?.appid ? <AccountWorkspace key={`${target.tid}/${target.appid}`} target={target} /> : <NotFound />
}

export type AccountContext = {
  target: Target
  operator: Operator
  account: Operator['accounts'][number]
  switching: boolean
  switchError: string
  onSwitch: (appid: string) => void
}

function canVisit(operator: Operator, page: Target['page'], appid: string) {
  if (page === 'subscription-notices' || page === 'template-messages') {
    return operator.accounts.some(row => row.appid === appid && row.type === '服务号')
  }
  if (page === 'access-keys') return operator.can_manage_keys
  if (page === 'content/settings') return operator.permissions?.some(p => p === 'oa.content.manage' || p === 'oa.mass.send')
  if (page === 'fans') return operator.permissions?.some(p => p === 'oa.fans.view' || p === 'oa.fans.manage')
  if (page === 'analytics') return operator.permissions?.includes('oa.analytics.view')
  return true
}

function useOperator<T>(target: OATarget) {
  const navigate = useNavigate()
  const [result, setResult] = useState<T | Error>()
  const [revision, setRevision] = useState(0)
  // 同一范围切换栏目只替换内容，首次进入和恢复焦点时核验会话。
  const { search } = useLocation()
  const currentTarget = useEffectEvent(() => target)
  const currentSearch = useEffectEvent(() => search)
  useEffect(() => {
    const ctrl = new AbortController()
    void oaAPI<T>(currentTarget(), '/context', { signal: ctrl.signal }).then(value => {
      if (ctrl.signal.aborted) return
      if (!shouldStartHandoff(currentSearch())) {
        void navigate(resumePath(currentTarget(), currentSearch()), { replace: true })
      }
      setResult(value)
    }).catch((cause: unknown) => {
      if (ctrl.signal.aborted) return
      if (cause instanceof ApiError && cause.code === 401) {
        if (!shouldStartHandoff(currentSearch())) {
          setResult(new ApiError('未能保存登录状态，请确认浏览器允许 Cookie 后重试。', 401))
        } else window.location.replace(loginPath(currentTarget(), currentSearch()))
        return
      }
      const denied = cause instanceof ApiError && [403, 404].includes(cause.code)
      const error = cause instanceof Error ? cause : new Error('暂时无法读取公众号权限。')
      setResult(previous => !previous || previous instanceof Error || denied ? error : previous)
    })
    return () => ctrl.abort()
  }, [revision, navigate])
  useEffect(() => {
    const refresh = () => setRevision(value => value + 1)
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [])

  return { result, setRevision, revision, search, navigate }
}

function OperatorStatus({ target, result }: { target: OATarget; result?: Error }) {
  const { search } = useLocation()
  if (!result) return <Entry target={target}><Spin delay={200} description="正在核验公众号权限" /></Entry>
  return <Entry target={target}>
    <Alert type="error" showIcon title={result instanceof ApiError ? result.message : '暂时无法读取公众号权限。'}
      action={<Button onClick={() => result instanceof ApiError && result.code === 401 ? window.location.replace(loginPath(target, search)) : window.location.reload()}>重试</Button>} />
  </Entry>
}

export function WorkspaceLayout() {
  const target = routeTarget(useParams(), useMatches().at(-1)?.handle)
  return target && target.appid === undefined ? <Workspace key={target.tid} target={target} /> : <NotFound />
}

const workspacePages = [
  ['workspace', '运营首页', HomeOutlined], ['workspace/topics', '选题库', AppstoreOutlined], ['workspace/calendar', '运营日历', CalendarOutlined],
] as const

function Workspace({ target }: { target: WorkspaceTarget }) {
  const { result, revision, setRevision } = useOperator<WorkspaceOperator>(target)
  const [collapsed, setCollapsed] = useState(false)
  if (!result || result instanceof Error) return <OperatorStatus target={target} result={result} />
  const scope = JSON.stringify([result.operator_id, result.role, result.permissions, result.accounts.map(a => a.appid)])
  return <div className={collapsed ? 'workspace-layout collapsed' : 'workspace-layout'}>
    <aside id="sidebar" hidden={collapsed}>
      <Brand />
      <nav aria-label="公众号运营">{workspacePages.map(([page, label, Icon]) =>
        <NavLink key={page} end to={oaPath({ tid: target.tid, page })}><Icon />{label}</NavLink>)}
        {result.accounts.length > 0 && <div className="nav-group-label">公众号工作台</div>}
        {result.accounts.map(account => <Link key={account.appid} target="_blank" rel="noopener"
          to={oaPath({ tid: target.tid, appid: account.appid, page: 'overview' })}>
          <AccountAvatar account={account} /><span className="account-name">{account.name || account.appid}</span>
        </Link>)}
      </nav>
      <BackLink target={target} />
    </aside>
    <OperationsWorkspace key={scope} operator={result} target={target} revision={revision} refresh={() => setRevision(v => v + 1)}
      heading={<>
        <Button type="text" aria-label={collapsed ? '展开侧栏' : '收起侧栏'} icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
          onClick={() => setCollapsed(!collapsed)} />
        {result.workspace_name}<RightOutlined className="top-bar-caret" />
        <span className="workspace-route">{workspacePages.find(([page]) => page === target.page)?.[1]}</span>
      </>} />
  </div>
}

function AccountWorkspace({ target }: { target: Target }) {
  const { result, setRevision, search, navigate } = useOperator<Operator>(target)
  const [switchError, setSwitchError] = useState('')
  const [switching, setSwitching] = useState(false)
  const switchRequest = useRef<AbortController | null>(null)
  useEffect(() => () => switchRequest.current?.abort(), [])

  async function switchAccount(appid: string) {
    if (switchRequest.current || appid === target.appid) return
    const next = { ...target, appid }
    const controller = new AbortController()
    switchRequest.current = controller
    setSwitching(true)
    setSwitchError('')
    try {
      const scope = await oaAPI<Operator>(next, '/context', { signal: controller.signal })
      if (controller.signal.aborted) return
      if (!scope.accounts.some(account => account.appid === appid)) throw new ApiError('目标公众号已不可访问。', 403)
      if (!canVisit(scope, next.page, appid)) next.page = 'overview'
      await navigate(oaPath(next))
    } catch (error) {
      if (controller.signal.aborted) return
      if (error instanceof ApiError && error.code === 401) window.location.replace(loginPath(target, search))
      else {
        setSwitchError(error instanceof ApiError ? error.message : '暂时无法切换公众号，请稍后重试。')
        setRevision(value => value + 1)
      }
    } finally {
      if (!controller.signal.aborted) { switchRequest.current = null; setSwitching(false) }
    }
  }

  if (!result || result instanceof Error) return <OperatorStatus target={target} result={result} />
  const account = result.accounts.find(row => row.appid === target.appid)
  if (!account) return <Entry target={target}><Alert type="warning" showIcon title="当前公众号不可访问，请返回微信工作台。" /></Entry>
  return <Outlet key={result.operator_id} context={{
    target, operator: result, account, switching, switchError, onSwitch: switchAccount,
  } satisfies AccountContext} />
}

function AccountAvatar({ account }: { account: Operator['accounts'][number] }) {
  const [failed, setFailed] = useState('')
  return account.head_img && account.head_img !== failed
    ? <img className="avatar" src={account.head_img} alt="" referrerPolicy="no-referrer" onError={() => setFailed(account.head_img)} />
    : <span className="avatar" aria-hidden>{Array.from(account.name || account.appid)[0]}</span>
}

function UserActions({ target, operator }: { target: Target; operator: Operator }) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  return <div className="top-bar-actions">
    <WorkspaceCredits workspaceId={target.tid} name={operator.workspace_name} />
    <Button type="text" className="notification-trigger" icon={<BellOutlined aria-hidden />} aria-label="通知中心"
      title="通知中心" href={consoleUserPath(target, 'notifications')} />
    <span className="top-bar-divider" aria-hidden />
    <Dropdown trigger={['click']} placement="bottomRight" autoFocus open={open} onOpenChange={setOpen}
      popupRender={menu => <div className="top-bar-popup"><div className="top-bar-popup-identity"><AccountIdentity account={operator} /></div>{menu}</div>}
      menu={{ items: [
        { key: 'profile', icon: <SafetyOutlined aria-hidden />, label: <a href={consoleUserPath(target, 'profile')}>个人设置</a> },
        { key: 'tokens', icon: <KeyOutlined aria-hidden />, label: <a href={consoleUserPath(target, 'tokens')}>MCP 令牌</a> },
        { key: 'logout', icon: <LogoutOutlined aria-hidden />, label: <a href={consoleUserPath(target, 'logout')}>退出登录</a> },
      ], onKeyDown: event => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        setOpen(false)
        trigger.current?.focus()
      } }}>
      <Button ref={trigger} type="text" className="top-bar-menu-trigger top-bar-account-trigger"
        aria-label="账号菜单" aria-haspopup="menu" aria-expanded={open}>
        <AccountIdentity account={operator} /><DownOutlined className="top-bar-caret" aria-hidden />
      </Button>
    </Dropdown>
  </div>
}

function BackLink({ target }: { target?: OATarget }) {
  return <Button type="text" className="back-link" icon={<ArrowLeftOutlined />} href={consolePath(target)}>返回微信工作台</Button>
}

function Entry({ target, children }: { target?: OATarget; children: ReactNode }) {
  return <>
    <header className="top-bar"><Brand /><BackLink target={target} /></header>
    <main className="work-main">{children}</main>
  </>
}

const pages = {
  'content/drafts': { title: '内容管理', icon: <FileTextOutlined />, description: '编辑图文，管理草稿、素材和发布记录。' },
  fans: { title: '粉丝管理', icon: <TeamOutlined />, description: '查看关注变化，管理粉丝备注、标签和同步记录。' },
  analytics: { title: '数据分析', icon: <BarChartOutlined />, description: '查看账号、图文和群发数据。' },
  'mini-links': { title: '关联小程序', icon: <LinkOutlined />, description: '查看关联状态，发起关联或解除申请。' },
  menu: { title: '自定义菜单', icon: <MenuOutlined />, description: '编排、预览并发布默认菜单和个性化菜单。' },
  'auto-reply': { title: '自动回复', icon: <MessageOutlined />, description: '设置关键词和事件回复，测试规则匹配。' },
  'subscription-notices': { title: '订阅通知', icon: <BellOutlined />, description: '从公共模板库选用通知，向主动订阅的用户测试发送。' },
  'template-messages': { title: '模板消息', icon: <FileTextOutlined />, description: '按编号添加模板，向关注服务号的用户测试发送。' },
  overview: { title: '账号概览', icon: <DashboardOutlined /> },
  'access-keys': { title: '访问密钥', icon: <KeyOutlined />, description: '管理网页授权和 JS-SDK 签名的接入权限。' },
  docs: { title: '接口文档', icon: <BookOutlined />, description: '查看请求签名规则、接口示例和错误说明。' },
}

type Section = keyof typeof pages
const operationLinks = ['content/drafts', 'fans', 'analytics', 'menu', 'mini-links', 'auto-reply', 'subscription-notices', 'template-messages'] as const
const toolLinks = ['access-keys', 'docs'] as const

export function WorkbenchLayout() {
  const context = useOutletContext<AccountContext>()
  const { target, operator, account, switching, switchError, onSwitch } = context
  const { wechat } = useBrand()
  const [collapsed, setCollapsed] = useState(false)
  const name = account.name || account.appid
  const denied = target.page === 'access-keys' && !operator.can_manage_keys
  const selected = denied ? 'overview' : target.page.startsWith('content/') ? 'content/drafts' : target.page as Section
  function navLink(page: Section) {
    if (!canVisit(operator, page, account.appid)) return null
    const to = oaPath({ ...target, page })
    const label = <>{pages[page].icon}{pages[page].title}</>
    return page === 'content/drafts' || (denied && page === 'overview')
      ? <Link key={page} to={to} aria-current={page === selected ? 'page' : undefined}>{label}</Link>
      : <NavLink key={page} to={to} end>{label}</NavLink>
  }

  return <div className={collapsed ? 'workspace-layout collapsed' : 'workspace-layout'}>
    <header className="top-bar">
      <Button type="text" aria-label={collapsed ? '展开侧栏' : '收起侧栏'} aria-expanded={!collapsed} aria-controls="sidebar"
        icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />} onClick={() => setCollapsed(!collapsed)} />
      <span className="top-bar-divider" aria-hidden />
      <div className="account-switch">
        <AccountAvatar account={account} />
        <Dropdown trigger={['click']} disabled={switching} menu={{
          selectable: true, selectedKeys: [account.appid], onClick: ({ key }) => onSwitch(key),
          items: operator.accounts.map(row => ({
            key: row.appid, icon: <AccountAvatar account={row} />,
            label: <div className="account-option"><span>{row.name || row.appid} · {row.type}</span><small>{row.appid}</small></div>,
          })),
        }} styles={{ root: { maxHeight: 320, overflowY: 'auto' } }}>
          <Button type="text" className="account-trigger" aria-label={`切换公众号，当前为${name}`} aria-haspopup="menu"
            title={`${name} · ${account.appid}`} loading={switching}>
            <span className="account-name">{name}</span><DownOutlined className="top-bar-caret" />
          </Button>
        </Dropdown>
        <div className="wechat-account-heading-id">
          <span>{account.type}</span><span aria-hidden>·</span>
          <Typography.Text copyable={{ text: account.appid, tooltips: ['复制', '已复制'] }}>{account.appid}</Typography.Text>
        </div>
      </div>
      <RightOutlined className="top-bar-caret" /><span className="workspace-route">{pages[selected].title}</span>
      <UserActions target={target} operator={operator} />
    </header>
    <aside id="sidebar" hidden={collapsed}>
      <Brand />
      <nav aria-label="公众号导航">
        {navLink('overview')}
        <div className="nav-group-label">公众号运营</div>
        {operationLinks.map(navLink)}
        <div className="nav-group-label">开放接口</div>
        {toolLinks.map(navLink)}
      </nav>
      <BackLink target={target} />
      <FollowWeChat wechat={wechat} />
    </aside>
    <main className="work-main">
      {switchError && <Alert type="error" showIcon title={switchError} />}
      <Outlet context={context} />
    </main>
  </div>
}

export function KeysPage() {
  const { target, account, operator } = useOutletContext<AccountContext>()
  if (!operator.can_manage_keys) return <>
    <Alert type="warning" showIcon title="当前账号没有管理开放接口密钥的权限。" />
    <Overview />
  </>
  return <AccessKeys target={target} accountName={account.name || account.appid} />
}

export function Overview() {
  const { account, target, operator } = useOutletContext<AccountContext>()
  function row(page: Exclude<Section, 'overview'>) {
    if (!canVisit(operator, page, account.appid)) return null
    return <div className="settings-row" key={page}>
      <strong>{pages[page].title}</strong><span className="subtle">{pages[page].description}</span>
      <RouteButton to={oaPath({ ...target, page })}>
        {page === 'docs' ? '查看文档' : page === 'access-keys' ? '管理密钥' : `进入${pages[page].title}`}
      </RouteButton>
    </div>
  }
  return <>
    <div className="page-heading"><h1>账号概览</h1></div>
    <section className="panel account-info">
      <AccountAvatar account={account} />
      <div>
        <h2>{account.name || account.appid} <Tag>{account.type}</Tag></h2>
        <div className="subtle">AppID <Typography.Text className="mono" copyable>{account.appid}</Typography.Text></div>
      </div>
    </section>
    <h2 className="settings-heading">公众号运营</h2>
    <section className="panel">{operationLinks.map(row)}</section>
    <h2 className="settings-heading">开放接口</h2>
    <section className="panel">{toolLinks.map(row)}</section>
  </>
}
