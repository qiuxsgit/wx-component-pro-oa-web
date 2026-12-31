// @vitest-environment jsdom
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { MenuPage } from '../officialMenu/MenuPage'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api, ApiError } from '../../lib/api'
import { linkState, candidates } from '../../lib/miniLinks'
import { MiniLinks } from './MiniLinks'

vi.mock('../../lib/api', async original => ({ ...await original<typeof import('../../lib/api')>(), api: vi.fn() }))
const id = 'wx1234567890123456'
const account = { appid: 'oa', account_type: 1, auth_status: 1, head_img: '', nick_name: '公众号甲' }
const workspace = { tenant_id: '1', role: 'user' as const, name: '空间', status: 1, permissions: ['oa.miniprogram.manage'] }
let root: ReturnType<typeof createRoot>
const body = document.body
const button = (label: string) => [...body.querySelectorAll('button')].find(b => b.textContent?.replaceAll(' ', '') === label)
const click = (label: string) => act(async () => button(label)!.click())
const render = (permissions = workspace.permissions, appid = 'oa') => act(async () => {
  root.render(<MiniLinks key={appid} workspace={{ ...workspace, permissions }} account={{ ...account, appid }} onReauthorize={vi.fn()} />)
})

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const style = window.getComputedStyle
  vi.stubGlobal('getComputedStyle', (el: Element) => style(el))
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
  vi.stubGlobal('matchMedia', () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }))
  root = createRoot(body.appendChild(document.createElement('div')))
})
afterEach(() => {
  act(() => root.unmount())
  body.replaceChildren()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

it('缺号不按昵称匹配，候选只取已授权小程序', () => {
  expect(linkState([{ status: 3 }], id)).toMatchObject({ label: '待核实', canLink: true })
  expect(linkState([{ appid: id, status: 88 }], id).canLink).toBe(false)
  expect(linkState([{ appid: id, status: 12 }], id).label).toContain('公众号管理员')
  expect(linkState([{ appid: id, status: 2 }], id).label).toContain('小程序管理员')
  const mini = { ...account, appid: id, account_type: 2 }
  expect(candidates([mini, account, { ...mini, auth_status: 0 }])).toEqual([mini])
})

it('空表只读，切换公众号不接收旧列表', async () => {
  let done!: (value: unknown) => void
  vi.mocked(api).mockReturnValueOnce(new Promise(resolve => { done = resolve })).mockResolvedValue({ items: [] })
  await render([])
  await render([], 'oa2')
  await act(async () => done({ items: [{ nickname: '旧账号数据', status: 1 }] }))
  expect(body.textContent).toContain('暂无关联记录')
  expect(body.textContent).not.toContain('旧账号数据')
  expect(button('关联小程序')).toBeUndefined()
})

it('拒绝后重新关联，两项默认关闭，回读失败保留回执且重试只查询', async () => {
  let writes = 0
  vi.mocked(api).mockImplementation(async (_, options) => {
    if (options?.method === 'POST') {
      writes++
      expect(options.body).toEqual({ appid: id, notify_users: false, show_profile: false })
      return null
    }
    if (writes) throw new ApiError('未能查询关联状态', 502)
    return { items: [{ appid: id, nickname: '测试', status: 3 }] }
  })
  await render()
  await click('重新关联')
  expect(body.querySelectorAll('input[type=checkbox]:not(:checked)')).toHaveLength(2)
  await click('发起关联')
  expect(body.textContent).toContain('申请已提交')
  expect(body.textContent).toContain('未能查询关联状态')
  await click('重试')
  expect(writes).toBe(1)
})

it('支持手填且查询权限不足时不显示写入入口', async () => {
  vi.mocked(api).mockResolvedValue({ items: [] })
  await render()
  await click('关联小程序')
  expect(body.querySelector('input[placeholder="输入小程序 AppID"]')).toBeTruthy()
  vi.mocked(api).mockRejectedValue(new ApiError('请重新授权', 403))
  await render(workspace.permissions, 'oa2')
  expect(body.textContent).toContain('请重新授权')
  expect(button('关联小程序')).toBeUndefined()
})

async function openMenu(failed = false, loseDraft = false) {
  let loaded = false
  const draft = { kind: 'default', id: '8', version: 5, name: '默认菜单',
    button: [{ name: '原名', type: 'miniprogram', appid: id, pagepath: 'pages/index', url: 'https://example.org' }] }
  vi.mocked(api).mockImplementation(async url => {
    if (url.endsWith('/drafts')) {
      if (loaded && loseDraft) throw new ApiError('临时故障', 503)
      loaded = true
      return { drafts: [draft] }
    }
    if (url.endsWith('/live')) return { revision: 'r' }
    if (url.endsWith('/mini-links') && failed) throw new ApiError('请重新授权', 403)
    if (url.endsWith('/publish')) throw new ApiError('请完成关联后再发布。（45064）', 502, 50204)
    return { items: [], tags: [] }
  })
  const router = createMemoryRouter([{ path: '/', element: <MenuPage account={account} onReauthorize={vi.fn()}
    workspace={{ ...workspace, role: 'owner' }} /> }])
  await act(async () => root.render(<RouterProvider router={router} />))
}

function editName() {
  const input = body.querySelector<HTMLInputElement>('input[aria-label="菜单名称"]')!
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '新名字')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  return input
}

it('菜单原地申请保留未保存菜单和版本，不保存或发布', async () => {
  await openMenu()
  const input = editName()
  await click('发起关联')
  const confirm = body.querySelector<HTMLButtonElement>('.ant-modal-footer .ant-btn-primary')!
  await act(async () => confirm.click())
  expect(button('发起关联')).toBeUndefined()
  expect(input.value).toBe('新名字')
  expect(body.querySelector<HTMLInputElement>('input[aria-label="页面路径"]')?.value ?? body.querySelector<HTMLInputElement>('[data-field="pagepath"] input')?.value).toBe('pages/index')
  expect(body.querySelector<HTMLInputElement>('input[aria-label="备用网页"]')?.value).toBe('https://example.org')
  expect(body.textContent).toContain('申请已提交')
  expect(vi.mocked(api).mock.calls.filter(([, opts]) => opts?.method === 'POST').map(([url]) => url)).toEqual(['/tenants/1/authorizers/oa/mini-links/link'])
})

it.each([true, false])('发布失败按最新数据定位，查询失败 %s 时保留提示并允许编辑', async failed => {
  await openMenu(failed)
  await click('发布到微信')
  const confirm = body.querySelector<HTMLButtonElement>('.ant-modal-confirm .ant-btn-primary')!
  await act(async () => confirm.click())
  expect(body.textContent).toContain('45064')
  expect(!!body.querySelector('[aria-label="定位菜单：原名"]')).toBe(!failed)
  if (failed) expect(body.textContent).toContain('请重新授权')
  editName()
  expect(body.textContent).not.toContain('45064')
  expect(body.querySelector('[aria-label="定位菜单：原名"]')).toBeNull()
})

it('Esc 关闭关联弹窗后焦点回到入口', async () => {
  vi.mocked(api).mockResolvedValue({ items: [] })
  await render()
  const trigger = button('关联小程序')!
  let restoredDuringModal = false
  trigger.focus()
  trigger.addEventListener('focus', () => { restoredDuringModal = !!body.querySelector('[role=dialog]') })
  await click('关联小程序')
  const input = body.querySelector<HTMLInputElement>('input[aria-label="小程序 AppID"]')!
  input.focus()
  await act(async () => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true })) })
  expect(body.querySelector('[role=dialog]')).toBeNull()
  await vi.waitFor(() => expect(document.activeElement === trigger).toBe(true))
  expect(restoredDuringModal).toBe(false)
})

it('解除请求超时不会误报已申请，查到已关联仍提示核对', async () => {
  vi.mocked(api).mockImplementation(async (_, options) => {
    if (options?.method === 'POST') throw new ApiError('结果未知', 502, 50205)
    return { items: [{ appid: id, nickname: '测试', status: 1 }] }
  })
  await render()
  await click('解除关联')
  await click('申请解除')
  expect(body.textContent).toContain('结果未知')
  expect(body.textContent).not.toContain('已申请解除')
})

it('发布被明确拒绝时保留原草稿和 45064，即使重新读取草稿不可用', async () => {
  await openMenu(false, true)
  await click('发布到微信')
  await act(async () => body.querySelector<HTMLButtonElement>('.ant-modal-confirm .ant-btn-primary')!.click())
  expect(body.textContent).toContain('45064')
  expect(body.querySelector('[aria-label="定位菜单：原名"]')).toBeTruthy()
})

it('连续申请解除不同目标，旧列表不能再次提交已申请的目标', async () => {
  vi.mocked(api).mockResolvedValue({ items: [id, 'wx1111111111111111'].map(appid => ({ appid, status: 1 })) })
  await render()
  for (let n = 0; n < 2; n++) {
    await click('解除关联')
    await click('申请解除')
  }
  expect(button('解除关联')).toBeUndefined()
})

it('关联超时且查询仍是旧的拒绝状态，暂停重复申请', async () => {
  vi.mocked(api).mockImplementation(async (_, options) => {
    if (options?.method === 'POST') throw new ApiError('结果未知', 502, 50205)
    return { items: [{ appid: id, status: 3 }] }
  })
  await render()
  await click('重新关联')
  await click('发起关联')
  expect(body.textContent).toContain('结果未知')
  expect(button('重新关联')).toBeUndefined()
})
