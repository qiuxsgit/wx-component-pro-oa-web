// @vitest-environment jsdom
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
