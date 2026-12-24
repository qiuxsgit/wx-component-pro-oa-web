// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { Fans } from './Fans'
import { api } from '../lib/api'
import type { Fan } from '../lib/fans'
import { parseRoute } from '../routes'

vi.mock('../lib/api', async original => ({ ...await original<typeof import('../lib/api')>(), api: vi.fn() }))
afterEach(() => { vi.unstubAllGlobals(); vi.resetAllMocks() })

it.each(['fans','analytics'])('支持独立和同源路径 %s', page => {
  const path = '/tenants/2/authorizers/test/' + page
  expect(parseRoute(path,true)?.page).toBe(page)
  expect(parseRoute('/oa'+path,false)?.page).toBe(page)
})

function setup(items: Fan[], scenes: string[] | null) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('matchMedia', () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }))
  const active = items.filter(f => f.openid).length
  vi.mocked(api).mockImplementation(async path => path.endsWith('/list') ? {
    items, active, selected: active, added: active, lost: 0, total: items.length, scenes
  } : [])
  const host=document.createElement('div')
  const root=createRoot(host)
  const render=(appid:string)=>act(async()=>root.render(<MemoryRouter><Fans path={`/tenants/2/authorizers/${appid}/content`}
    workspace={{tenant_id:'2',name:'测试',role:'owner',permissions:['oa.fans.view'],status:1}}
    account={{appid,account_type:1,auth_status:1,nick_name:'测试',head_img:''}} /></MemoryRouter>))
  return { host, render, root }
}

it.each([{ scenes: null }, { scenes: [] }])('没有粉丝且来源为 $scenes 时显示空列表', async ({ scenes }) => {
  const { host, render, root } = setup([], scenes)
  try {
    await render('a')
    expect(host.textContent).toContain('没有符合条件的粉丝')
  } finally { act(() => root.unmount()) }
})

it('来源为 null 时显示已有粉丝，来源列显示占位符', async () => {
  const { host, render, root } = setup([{ id: '1', openid: 'A1' }], null)
  try {
    await render('a')
    expect(host.querySelector('tbody')?.textContent).toContain('A1')
    expect(host.querySelector('tbody tr td:nth-child(7)')?.textContent).toBe('—')
  } finally { act(() => root.unmount()) }
})

it('关注来源显示中文名称，筛选时提交原始值', async () => {
  const { host, render, root } = setup([], ['ADD_SCENE_SEARCH'])
  try {
    await render('a')
    const input = host.querySelector<HTMLInputElement>('[aria-label="关注来源"]')!
    await act(async () => input.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    const option = document.querySelector<HTMLElement>('.ant-select-item-option')!
    expect(option.textContent).toContain('公众号搜索')
    await act(async () => option.click())
    expect(api).toHaveBeenCalledWith(expect.stringContaining('/fans/list'), expect.objectContaining({
      body: expect.objectContaining({ scene: 'ADD_SCENE_SEARCH' }),
    }))
  } finally { act(() => root.unmount()) }
})

it('默认有效关注，两行标识同列，取关无法选择且切号清空名单', async () => {
  const { host, render, root } = setup([{id:'1',openid:'A1',unionid:'U1'},{id:'off2'}], [])
  try {
    await render('a')
    expect(api).toHaveBeenCalledWith(expect.stringContaining('/fans/list'),expect.objectContaining({body:expect.objectContaining({status:'active'})}))
    const cell=host.querySelector('tbody tr td:nth-child(3)')
    expect(cell?.textContent).toContain('OpenID')
    expect(cell?.textContent).toContain('UnionID')
    const boxes=host.querySelectorAll<HTMLInputElement>('tbody input[type=checkbox]')
    expect(boxes[1].disabled).toBe(true)
    await act(async()=>boxes[0].click())
    expect(host.textContent).toContain('已选 1 人')
    await render('b')
    expect(host.textContent).not.toContain('已选 1 人')
  } finally { act(()=>root.unmount()) }
})
