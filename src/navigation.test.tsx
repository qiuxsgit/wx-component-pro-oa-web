// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { routes } from './router'
import './Workbench'
import './pages/Notifications'
import './pages/officialContent/ContentPage'
import { ApiError, api, oaAPI } from './lib/api'
import { loginPath } from './routes'

vi.mock('./lib/api', async original => ({ ...await original<typeof import('./lib/api')>(), oaAPI: vi.fn(), api: vi.fn() }))
vi.mock('./pages/officialContent/PlatformDrafts', () => ({ PlatformDrafts: () => <h1>文章库</h1> }))
vi.mock('./pages/operations/AccountBoard',()=>({AccountBoard:()=> <h1>单号创作看板</h1>}))
vi.mock('./pages/officialContent/DraftEditor', () => ({ OfficialDraftEditor: () => <h1>图文编辑器</h1> }))
vi.mock('./pages/officialMenu/MenuPage', () => ({ MenuPage: () => <h1>菜单</h1> }))
vi.mock('./pages/officialContent/MassSettings', () => ({ MassSettings: () => <h1>群发设置</h1> }))
vi.mock('./pages/officialContent/Publications', () => ({
  Publications: ({ openJob }: { openJob?: string }) => <h1>任务 {openJob}</h1>,
}))
vi.mock('./pages/Fans', () => ({ Fans: () => <h1>粉丝名单</h1> }))
vi.mock('./pages/Docs', () => ({ Docs: () => <h1>接口文档</h1> }))

async function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  if (!router.state.initialized) await new Promise<void>(resolve => {
    const unsubscribe = router.subscribe(state => {
      if (state.initialized) { unsubscribe(); resolve() }
    })
  })
  return router
}

const base = '/tenants/10/authorizers/wx_a'
const operator = { operator_id: '7', nickname: '小周', phone_masked: '138****1234', workspace_name: '测试空间', can_manage_keys: true, accounts: [{ appid: 'wx_a', name: '账号甲', head_img: 'https://example.com/avatar.png', type: '公众号' }] }

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('matchMedia', () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 503 })))
  vi.mocked(api).mockImplementation(async url => {
    if (url === base) return { account_type: 1, appid: 'wx_a' }
    if (url === '/tenants/10') return { tenant_id: '10', permissions: [] }
    if (url.endsWith('/capabilities')) return { material: { available: false } }
    return { available: '12800', frozen: '0', charged: '200' }
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
  sessionStorage.clear()
})

const emptyOverview = { topics: [], plans: [], drafts: [], jobs: [] }

it('同账号从运营首页和侧栏切换栏目只核验一次，跨账号和空间重新核验', async () => {
  const context = vi.mocked(oaAPI).mockImplementation(async (_, path) => path === '/context' ? operator : emptyOverview)
  const sessions = () => context.mock.calls.filter(([, path]) => path === '/context')
  const router = await open(base)
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    await act(async () => root.render(<RouterProvider router={router} />))
    expect(host.textContent).toContain('待处理')
    expect(host.textContent).toContain('今日排期')
    expect(host.textContent).not.toContain('账号概览')
    expect(host.querySelectorAll('main')).toHaveLength(1)
    expect(host.querySelectorAll('header.top-bar')).toHaveLength(1)
    const sidebar = host.querySelector('#sidebar')
    expect(sidebar?.querySelector('.brand')?.textContent).toBe('微信工作台')
    const header = host.querySelector('header')!
    expect(header.querySelector('.account-switch img')?.getAttribute('src')).toBe(operator.accounts[0].head_img)
    expect(header.querySelector('.wechat-account-heading-id')?.textContent).toContain('公众号·wx_a')
    expect(header.querySelector('.wechat-account-heading-id .ant-typography-copy')).not.toBeNull()
    expect(header.querySelector('[aria-label="账号菜单"]')?.textContent).toContain('小周138****1234')
    expect(header.querySelector('.workspace-credit-trigger')?.textContent).toBe('AI 点数12,800点')
    expect(api).toHaveBeenCalledWith('/tenants/10/ai-credits/balance', expect.anything())
    expect(header.querySelector('[aria-label="通知中心"]')?.getAttribute('href')).toContain('page=notifications')
    await act(async () => header.querySelector('.account-switch img')!.dispatchEvent(new Event('error')))
    expect(header.querySelector('.account-switch img')).toBeNull()
    await act(async () => {
      host.querySelector<HTMLAnchorElement>('#sidebar a[href$="/content/drafts"]')!.click()
      await vi.waitFor(() => expect(router.state.location.pathname).toBe(base + '/content/drafts'))
    })
    expect(host.querySelector('h1')?.textContent).toBe('文章库')
    await act(async () => router.navigate(base + '/content/materials'))
    expect(host.querySelector('#sidebar [aria-current]')?.textContent).toBe('内容管理')
    expect(host.querySelector('.oa-section-nav [aria-current]')?.textContent).toBe('素材库')
    await act(async () => router.navigate(-1))
    expect(host.querySelector('.oa-section-nav [aria-current]')?.textContent).toBe('文章库')
    await act(async () => router.navigate(1))
    expect(host.querySelector('.oa-section-nav [aria-current]')?.textContent).toBe('素材库')
    expect(vi.mocked(api).mock.calls.filter(([url]) => url.endsWith('/capabilities'))).toHaveLength(1)
    await act(async () => {
      host.querySelector<HTMLAnchorElement>('nav a[href$="/menu"]')!.click()
      await vi.waitFor(() => expect(router.state.location.pathname).toBe(base + '/menu'))
    })
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="收起侧栏"]')!.click())
    await act(async () => router.navigate(base + '/docs'))
    expect(host.querySelector('h1')?.textContent).toBe('接口文档')
    expect(host.querySelector('#sidebar')).toBe(sidebar)
    expect(sidebar?.hasAttribute('hidden')).toBe(true)
    await act(async () => router.navigate(base + '/editor'))
    expect(host.querySelector('#sidebar')).toBeNull()
    expect(host.querySelector('h1')?.textContent).toBe('图文编辑器')
    expect(sessions()).toHaveLength(1)
    context.mockImplementation(async (_, path) => path === '/context' ? { ...operator, accounts: [{ appid: 'wx_b', name: '账号乙', type: '服务号' }] } : emptyOverview)
    await act(async () => router.navigate('/tenants/10/authorizers/wx_b'))
    expect(sessions()).toHaveLength(2)
    expect(host.textContent).not.toContain('账号甲')
    expect(host.querySelector('header')?.textContent).toContain('wx_b')
    expect(host.querySelector('header')?.textContent).not.toContain('wx_a')
    await act(async () => router.navigate('/tenants/11/authorizers/wx_b'))
    expect(sessions()).toHaveLength(3)
    expect(sessions().at(-1)?.[0]).toMatchObject({ tid: '11', appid: 'wx_b' })
    context.mockImplementation(async (_, path) => {
      if (path === '/context') throw new ApiError('权限已撤销', 403)
      return emptyOverview
    })
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    expect(host.textContent).toContain('权限已撤销')
    expect(host.textContent).not.toContain('账号乙')
  } finally {
    act(() => root.unmount())
    router.dispose()
  }
})

it('平台图标加载成功后同步到标签和侧栏', async () => {
  const image = document.createElement('img')
  vi.stubGlobal('Image', class { constructor() { return image } })
  const icon = 'https://example.com/icon.png'
  const request = vi.fn().mockResolvedValue(Response.json({ platform_name: '示例平台', icon_url: icon }))
  vi.stubGlobal('fetch', request)
  const favicon = document.createElement('link')
  favicon.rel = 'icon'
  document.head.append(favicon)
  const router = await open('/')
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    await act(async () => root.render(<RouterProvider router={router} />))
    expect(request).toHaveBeenCalledWith('/api/oa/v1/site', expect.objectContaining({ credentials: 'omit' }))
    expect(host.querySelector('.brand')?.textContent).toBe('示例平台')
    expect(favicon.href).not.toBe(icon)
    await act(async () => image.dispatchEvent(new Event('load')))
    expect(favicon.href).toBe(icon)
    expect(host.querySelector('.brand img')?.getAttribute('src')).toBe(icon)
  } finally {
    act(() => root.unmount())
    router.dispose()
    favicon.remove()
  }
})

it.each([base + '/content', base + '/content?view=records', '/oa' + base, base + '/content/missing', '/tenants/0/authorizers/wx'])('无效路径 %s 原地显示 404', async path => {
  const router = await open(path)
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    await act(async () => root.render(<RouterProvider router={router} />))
    expect(host.textContent).toContain('404')
    expect(router.state.location.pathname + router.state.location.search).toBe(path)
    expect(oaAPI).not.toHaveBeenCalled()
  } finally {
    act(() => root.unmount())
    router.dispose()
  }
})

it('交接后仍无会话时停止自动登录，显示手动重试', async () => {
  vi.mocked(oaAPI).mockRejectedValueOnce(new ApiError('登录过期', 401))
  const router = await open(base + '/content/records?oa_handoff=1&job=25')
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    await act(async () => root.render(<RouterProvider router={router} />))
    expect(host.textContent).toContain('未能保存登录状态')
    expect(host.textContent).toContain('重试')
    expect(oaAPI).toHaveBeenCalledTimes(1)
  } finally {
    act(() => root.unmount())
    router.dispose()
  }
})

it('恢复焦点撤销粉丝权限时，当前内容与侧栏同步收起', async () => {
  const permissions = ['oa.fans.view']
  vi.mocked(oaAPI).mockResolvedValueOnce({ ...operator, permissions }).mockResolvedValue({ ...operator, permissions: [] })
  vi.mocked(api).mockImplementation(async url => url === base
    ? { account_type: 1, appid: 'wx_a' } : url.endsWith('balance') ? { available: '0', frozen: '0', charged: '0' } : { tenant_id: '10', permissions })
  const router = await open(base + '/fans')
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    await act(async () => root.render(<RouterProvider router={router} />))
    expect(host.textContent).toContain('粉丝名单')
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    expect(host.querySelector('#sidebar')?.textContent).not.toContain('粉丝管理')
    expect(host.textContent).not.toContain('粉丝名单')
    expect(host.textContent).toContain('当前成员无权访问此栏目')
  } finally {
    act(() => root.unmount())
    router.dispose()
  }
})

it.each([
  ['无群发设置权限时进入目标号运营首页', false, '/tenants/10/authorizers/wx_b', '运营首页'],
  ['目标账号不可用时留在原页', true, base + '/content/settings', '群发设置'],
] as const)('切换账号，%s', async (_, denied, expectedPath, title) => {
  const accounts = [...operator.accounts, { appid: 'wx_b', name: '账号乙', type: '服务号' }]
  const current = { ...operator, accounts, permissions: ['oa.content.manage'] }
  const context = vi.mocked(oaAPI).mockResolvedValueOnce(current)
  if (denied) context.mockRejectedValueOnce(new ApiError('目标账号不可用', 403)).mockResolvedValue(current)
  else context.mockImplementation(async (_, path) => path === '/context' ? { ...operator, accounts, permissions: [] } : emptyOverview)
  const router = await open(base + '/content/settings')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(async () => root.render(<RouterProvider router={router} />))
    expect(host.querySelector('h1')?.textContent).toBe('群发设置')
    await act(async () => host.querySelector<HTMLButtonElement>('.account-trigger')!.click())
    const second = document.querySelectorAll<HTMLElement>('.account-option')[1]
    await act(async () => second.click())
    expect(router.state.location.pathname).toBe(expectedPath)
    expect(host.querySelector('.workspace-route')?.textContent).toBe(denied ? '内容管理' : title)
    expect(host.textContent).toContain(denied ? title : '待处理')
    if (denied) expect(host.textContent).toContain('目标账号不可用')
  } finally {
    act(() => root.unmount())
    host.remove()
    router.dispose()
  }
})

it('直接打开发布任务，登录交接完成后仍在原子页且移除交接标记', async () => {
  vi.mocked(oaAPI).mockResolvedValue(operator)
  loginPath({ tid: '10', appid: 'wx_a', page: 'content/records' }, '?job=123')
  const router = await open(base + '/content/records?oa_handoff=1')
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    await act(async () => root.render(<RouterProvider router={router} />))
    expect(router.state.location.pathname).toBe(base + '/content/records')
    expect(router.state.location.search).toBe('?job=123')
    expect(host.querySelector('h1')?.textContent).toBe('任务 123')
    expect(oaAPI).toHaveBeenCalledTimes(1)
  } finally {
    act(() => root.unmount())
    router.dispose()
  }
})

it('账号菜单提供当前空间的 MCP 令牌入口', async () => {
  vi.mocked(oaAPI).mockImplementation(async (_, path) => path === '/context' ? operator : emptyOverview)
  const router = await open(base)
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  try {
    await act(async () => root.render(<RouterProvider router={router} />))
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="账号菜单"]')!.click())
    expect(document.querySelector('a[href$="page=tokens"]')?.getAttribute('href')).toBe('/api/oa/v1/handoff/console?tid=10&appid=wx_a&page=tokens')
  } finally { act(() => root.unmount()); host.remove(); router.dispose() }
})

it('服务号交接后自动回复下方显示两类通知，恢复焦点时按最新权限更新操作', async () => {
  const service = { ...operator, accounts: [{ ...operator.accounts[0], type: '服务号' }] }
  const session = vi.mocked(oaAPI).mockResolvedValue({ ...service, permissions: ['oa.template.manage'] })
  vi.mocked(api).mockImplementation(async url => {
    if (url === base) return { appid: 'wx_a', account_type: 1, service_type: 2, verify_type: 0, auth_status: 1 }
    if (url === '/tenants/10') return { tenant_id: '10', role: 'owner', permissions: [] }
    if (url.endsWith('/templates')) return { items: [{ template_id: 'id', title: '服务', content: '{{thing1.DATA}}' }] }
    return { available: '12800', frozen: '0', charged: '200' }
  })
  const router = await open(base + '/template-messages')
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    await act(async () => root.render(<RouterProvider router={router} />))
    expect(host.querySelector('#sidebar')?.textContent).toContain('自动回复订阅通知模板消息')
    expect(host.textContent).toContain('按编号添加')
    expect(host.textContent).not.toContain('测试发送')
    session.mockResolvedValue({ ...service, permissions: ['oa.subscribe.send'] })
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    expect(host.textContent).not.toContain('按编号添加')
    await act(async () => router.navigate(base + '/subscription-notices'))
    expect(host.textContent).toContain('公共模板库')
    expect(host.textContent).toContain('测试发送')
    expect(host.textContent).not.toContain('删除')
    expect(loginPath({ tid: '10', appid: 'wx_a', page: 'subscription-notices' })).toContain('page=subscription-notices')
  } finally {
    await act(async () => root.unmount())
    router.dispose()
  }
})

it('空间交接恢复原栏目，零账号可进入，撤权清空', async () => {
  const target = { tid: '10', page: 'workspace/calendar' } as const
  expect(loginPath(target, '?appid=wx_a')).toBe('/api/oa/v1/handoff/start?tid=10&page=workspace%2Fcalendar')
  const context = vi.mocked(oaAPI).mockImplementation(async (_, path) => path === '/context'
    ? { ...operator, accounts: [], role: 'user' } : { topics: [], plans: [], drafts: [], jobs: [] })
  const path = '/tenants/10/workspace/calendar'
  const router = await open(path + '?oa_handoff=1')
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    await act(async () => root.render(<RouterProvider router={router} />))
    expect(router.state.location.pathname + router.state.location.search).toBe(path)
    expect(host.textContent).toContain('测试空间')
    expect(host.querySelector('nav [aria-current]')?.textContent).toContain('运营日历')
    context.mockRejectedValue(new ApiError('空间权限已撤销', 403))
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    expect(host.textContent).not.toContain('测试空间')
    expect(host.textContent).toContain('空间权限已撤销')
  } finally {
    await act(async () => root.unmount())
    router.dispose()
  }
})

it('账号页内可直达创作看板和日历，登录恢复后保持栏目和当前账号', async () => {
  vi.mocked(oaAPI).mockImplementation(async (_, path) => path === '/context' ? operator : emptyOverview)
  loginPath({ tid: '10', appid: 'wx_a', page: 'overview' }, '?view=topics')
  const router = await open(base + '?oa_handoff=1')
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    await act(async () => root.render(<RouterProvider router={router} />))
    await vi.waitFor(()=>expect(router.state.location.search).toBe('?view=board'))
    expect(host.textContent).toContain('创作看板')
    expect(host.querySelector('nav [aria-current]')?.textContent).toBe('内容管理')
    expect(host.querySelector('nav a[href$="/mini-links"]')).not.toBeNull()
    await act(async () => host.querySelector<HTMLAnchorElement>('nav a[href$="?view=calendar"]')!.click())
    expect(router.state.location.pathname).toBe(base)
    expect(host.querySelector('nav [aria-current]')?.textContent).toBe('运营日历')
    expect(host.textContent).toContain('待排期')
    await act(async () => router.navigate(-1))
    expect(host.textContent).toContain('创作看板')
  } finally { act(() => root.unmount()); router.dispose() }
})
