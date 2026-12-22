import {
  TeamOutlined, BarChartOutlined, ArrowLeftOutlined, BellOutlined, BookOutlined, DashboardOutlined, DownOutlined, KeyOutlined,
  FileTextOutlined, MenuOutlined, MessageOutlined, MenuFoldOutlined, MenuUnfoldOutlined, RightOutlined, LogoutOutlined, SafetyOutlined,
} from '@ant-design/icons'
import { Alert, Button, Dropdown, Spin, Tag, Typography } from 'antd'
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AccountIdentity, Brand, BrandProvider, FollowWeChat, RouteButton, useBrand } from './ui'
import { WorkspaceCredits } from './WorkspaceCredits'
import { Operations } from './pages/Operations'
import { ApiError, oaAPI, type Operator } from './lib/api'
import { consolePath, consoleUserPath, loginPath, resumePath, standaloneSite, oaPath, parseRoute, shouldStartHandoff, switchedPath, type Target } from './routes'
import { AccessKeys } from './pages/AccessKeys'
import { Docs } from './pages/Docs'

export function Workbench() {
  const { pathname } = useLocation()
  const target = useMemo(() => parseRoute(pathname), [pathname])
  return <BrandProvider>{target
    ? <AccountWorkspace key={`${target.tid}/${target.appid}`} target={target} />
    : <Entry><Alert type="info" showIcon title="请从微信工作台的公众号账号详情进入" /></Entry>}
  </BrandProvider>
}

function AccountWorkspace({ target }: { target: Target }) {
  const navigate = useNavigate()
  const [result, setResult] = useState<Operator | Error>()
  const [switchError, setSwitchError] = useState('')
  const [switching, setSwitching] = useState(false)
  const [revision, setRevision] = useState(0)
  const switchRequest = useRef<AbortController | null>(null)
  useEffect(() => () => switchRequest.current?.abort(), [])
  // 同一账号切换栏目只替换内容，首次进入和恢复焦点时核验会话。
  const currentTarget = useEffectEvent(() => target)
  useEffect(() => {
    const ctrl = new AbortController()
    void oaAPI<Operator>(currentTarget(), '/context', { signal: ctrl.signal }).then(value => {
      if (ctrl.signal.aborted) return
      if (standaloneSite && !shouldStartHandoff(window.location.search)) {
        void navigate(resumePath(currentTarget(), window.location.search), { replace: true })
      }
      setResult(value)
    }).catch((cause: unknown) => {
      if (ctrl.signal.aborted) return
      if (cause instanceof ApiError && cause.code === 401) {
        if (standaloneSite && !shouldStartHandoff(window.location.search)) {
          setResult(new ApiError('未能保存登录状态，请确认浏览器允许 Cookie 后重试。', 401))
        } else window.location.replace(loginPath(currentTarget()))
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
      if (next.page === 'access-keys' && !scope.can_manage_keys) next.page = 'overview'
      await navigate(switchedPath(next, window.location.search))
    } catch (error) {
      if (controller.signal.aborted) return
      if (error instanceof ApiError && error.code === 401) window.location.replace(loginPath(target))
      else {
        setSwitchError(error instanceof ApiError ? error.message : '暂时无法切换公众号，请稍后重试。')
        setRevision(value => value + 1)
      }
    } finally {
      if (!controller.signal.aborted) { switchRequest.current = null; setSwitching(false) }
    }
  }

  if (!result) return <Entry target={target}><Spin delay={200} description="正在核验公众号权限" /></Entry>
  if (result instanceof Error) return <Entry target={target}>
    <Alert type="error" showIcon title={result instanceof ApiError ? result.message : '暂时无法读取公众号权限。'}
      action={<Button onClick={() => result instanceof ApiError && result.code === 401 ? window.location.replace(loginPath(target)) : window.location.reload()}>重试</Button>} />
  </Entry>
  return <Workspace key={result.operator_id} target={target} operator={result} switching={switching} switchError={switchError} onSwitch={switchAccount} />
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

function BackLink({ target }: { target?: Target }) {
  return <Button type="text" className="back-link" icon={<ArrowLeftOutlined />} href={consolePath(target)}>返回微信工作台</Button>
}

function Entry({ target, children }: { target?: Target; children: ReactNode }) {
  return <>
    <header className="top-bar"><Brand /><BackLink target={target} /></header>
    <main className="work-main">{children}</main>
  </>
}

const pages = {
  content: { title: '内容管理', icon: <FileTextOutlined />, description: '编辑图文，管理草稿、素材和发布记录。' },
  fans: { title: '粉丝管理', icon: <TeamOutlined />, description: '查看关注变化，管理粉丝备注、标签和同步记录。' },
  analytics: { title: '数据分析', icon: <BarChartOutlined />, description: '查看账号、图文和群发数据。' },
  menu: { title: '自定义菜单', icon: <MenuOutlined />, description: '编排、预览并发布默认菜单和个性化菜单。' },
  'auto-reply': { title: '自动回复', icon: <MessageOutlined />, description: '设置关键词和事件回复，测试规则匹配。' },
  overview: { title: '账号概览', icon: <DashboardOutlined /> },
  'access-keys': { title: '访问密钥', icon: <KeyOutlined />, description: '管理网页授权和 JS-SDK 签名的接入权限。' },
  docs: { title: '接口文档', icon: <BookOutlined />, description: '查看请求签名规则、接口示例和错误说明。' },
}

export function Workspace({ target, operator, switching, switchError, onSwitch }: {
  target: Target; operator: Operator; switching: boolean; switchError: string; onSwitch: (appid: string) => void
}) {
  const { wechat } = useBrand()
  const [collapsed, setCollapsed] = useState(false)
  const account = operator.accounts.find(row => row.appid === target.appid)
  if (!account) return <Entry target={target}><Alert type="warning" showIcon title="当前公众号不可访问，请返回微信工作台。" /></Entry>

  if (target.page === 'editor') return <Operations target={target} />
  const name = account.name || account.appid
  const selected = target.page === 'access-keys' && !operator.can_manage_keys ? 'overview' : target.page
  const operations: ('content' | 'fans' | 'analytics' | 'menu' | 'auto-reply')[] = ['content']
  if (operator.permissions?.some(p => p === 'oa.fans.view' || p === 'oa.fans.manage')) operations.push('fans')
  if (operator.permissions?.includes('oa.analytics.view')) operations.push('analytics')
  operations.push('menu', 'auto-reply')
  const tools: ('access-keys' | 'docs')[] = operator.can_manage_keys ? ['access-keys', 'docs'] : ['docs']
  function navLink(page: keyof typeof pages) {
    return <Link key={page} to={oaPath({ ...target, page })} aria-current={page === selected ? 'page' : undefined}>
      {pages[page].icon}{pages[page].title}
    </Link>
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
        {operations.map(navLink)}
        <div className="nav-group-label">开放接口</div>
        {tools.map(navLink)}
      </nav>
      <BackLink target={target} />
      <FollowWeChat wechat={wechat} />
    </aside>
    <main className="work-main">
      {switchError && <Alert type="error" showIcon title={switchError} />}
      {target.page !== selected && <Alert type="warning" showIcon title="当前账号没有管理开放接口密钥的权限。" />}
      {selected === 'overview' && <>
        <div className="page-heading"><h1>账号概览</h1></div>
        <section className="panel account-info">
          <AccountAvatar account={account} />
          <div>
            <h2>{name} <Tag>{account.type}</Tag></h2>
            <div className="subtle">AppID <Typography.Text className="mono" copyable>{account.appid}</Typography.Text></div>
          </div>
        </section>
        <h2 className="settings-heading">公众号运营</h2>
        <section className="panel">
          {operations.map(page => <div className="settings-row" key={page}>
            <strong>{pages[page].title}</strong><span className="subtle">{pages[page].description}</span>
            <RouteButton to={oaPath({ ...target, page })}>{`进入${pages[page].title}`}</RouteButton>
          </div>)}
        </section>
        <h2 className="settings-heading">开放接口</h2>
        <section className="panel">
          {tools.map(page => <div className="settings-row" key={page}>
            <strong>{pages[page].title}</strong><span className="subtle">{pages[page].description}</span>
            <RouteButton to={oaPath({ ...target, page })}>{page === 'docs' ? '查看文档' : '管理密钥'}</RouteButton>
          </div>)}
        </section>
      </>}
      {(selected === 'fans' || selected === 'analytics' || operations.some(page => page === selected)) && <Operations target={target} />}
      {selected === 'docs' && <Docs />}
      {selected === 'access-keys' && <AccessKeys target={target} accountName={name} />}
    </main>
  </div>
}
