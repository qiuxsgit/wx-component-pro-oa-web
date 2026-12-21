// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { Workbench } from './Workbench'
import { ApiError, api, oaAPI } from './lib/api'
import type { Target } from './routes'

vi.mock('./lib/api', async original => ({ ...await original<typeof import('./lib/api')>(), oaAPI: vi.fn(), api: vi.fn() }))
vi.mock('./pages/Operations', () => ({ Operations: ({ target }: { target: Target }) => <h1>{target.page}</h1> }))
vi.mock('./pages/Docs', () => ({ Docs: () => <h1>接口文档</h1> }))

const base = '/tenants/10/authorizers/wx_a'
const operator = { operator_id: '7', nickname: '小周', phone_masked: '138****1234', workspace_name: '测试空间', can_manage_keys: true, accounts: [{ appid: 'wx_a', name: '账号甲', head_img: 'https://example.com/avatar.png', type: '公众号' }] }

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

it('同账号从概览和侧栏切换栏目只核验一次，跨账号和空间重新核验', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('matchMedia', () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 503 })))
  vi.mocked(api).mockResolvedValue({ available: '12800', frozen: '0', charged: '200' })
  const context = vi.mocked(oaAPI).mockResolvedValue(operator)
  const router = createMemoryRouter([{ path: '*', element: <Workbench /> }], { initialEntries: [base] })
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    await act(async () => root.render(<RouterProvider router={router} />))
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
    await act(async () => host.querySelector<HTMLAnchorElement>('main a[href$="/content"]')!.click())
    expect(router.state.location.pathname).toBe(base + '/content')
    await act(async () => host.querySelector<HTMLAnchorElement>('nav a[href$="/menu"]')!.click())
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="收起侧栏"]')!.click())
    await act(async () => router.navigate(base + '/docs'))
    expect(host.querySelector('h1')?.textContent).toBe('接口文档')
    expect(host.querySelector('#sidebar')).toBe(sidebar)
    expect(sidebar?.hasAttribute('hidden')).toBe(true)
    expect(context).toHaveBeenCalledTimes(1)
    context.mockResolvedValue({ ...operator, accounts: [{ appid: 'wx_b', name: '账号乙', type: '服务号' }] })
    await act(async () => router.navigate('/tenants/10/authorizers/wx_b'))
    expect(context).toHaveBeenCalledTimes(2)
    expect(host.textContent).not.toContain('账号甲')
    expect(host.querySelector('header')?.textContent).toContain('wx_b')
    expect(host.querySelector('header')?.textContent).not.toContain('wx_a')
    await act(async () => router.navigate('/tenants/11/authorizers/wx_b'))
    expect(context).toHaveBeenCalledTimes(3)
    expect(context).toHaveBeenLastCalledWith(expect.objectContaining({ tid: '11', appid: 'wx_b' }), '/context', expect.anything())
    context.mockRejectedValueOnce(new ApiError('权限已撤销', 403))
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    expect(host.textContent).toContain('权限已撤销')
    expect(host.textContent).not.toContain('账号乙')
  } finally {
    act(() => root.unmount())
    router.dispose()
  }
})

it('平台图标加载成功后同步到标签和侧栏', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const image = document.createElement('img')
  vi.stubGlobal('Image', class { constructor() { return image } })
  const icon = 'https://example.com/icon.png'
  const request = vi.fn().mockResolvedValue(Response.json({ platform_name: '示例平台', icon_url: icon }))
  vi.stubGlobal('fetch', request)
  const favicon = document.createElement('link')
  favicon.rel = 'icon'
  document.head.append(favicon)
  const router = createMemoryRouter([{ path: '*', element: <Workbench /> }], { initialEntries: ['/'] })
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
