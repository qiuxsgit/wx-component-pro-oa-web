// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { Workbench } from './Workbench'
import { ApiError, oaAPI } from './lib/api'
import type { Target } from './routes'

vi.mock('./lib/api', async original => ({ ...await original<typeof import('./lib/api')>(), oaAPI: vi.fn() }))
vi.mock('./pages/Operations', () => ({ Operations: ({ target }: { target: Target }) => <h1>{target.page}</h1> }))
vi.mock('./pages/Docs', () => ({ Docs: () => <h1>接口文档</h1> }))

const base = '/tenants/10/authorizers/wx_a'
const operator = { operator_id: '7', can_manage_keys: true, accounts: [{ appid: 'wx_a', name: '账号甲', type: '公众号' }] }

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

it('同账号从概览和侧栏切换栏目只核验一次，跨账号和空间重新核验', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  const context = vi.mocked(oaAPI).mockResolvedValue(operator)
  const router = createMemoryRouter([{ path: '*', element: <Workbench /> }], { initialEntries: [base] })
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    await act(async () => root.render(<RouterProvider router={router} />))
    const sidebar = host.querySelector('#sidebar')
    expect(sidebar).not.toBeNull()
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
