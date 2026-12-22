// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { Fans } from './Fans'
import { api } from '../lib/api'
import { parseRoute } from '../routes'

vi.mock('../lib/api', async original => ({ ...await original<typeof import('../lib/api')>(), api: vi.fn() }))
afterEach(() => { vi.unstubAllGlobals(); vi.resetAllMocks() })

it.each(['fans','analytics'])('支持独立和同源路径 %s', page => {
  const path = '/tenants/2/authorizers/test/' + page
  expect(parseRoute(path,true)?.page).toBe(page)
  expect(parseRoute('/oa'+path,false)?.page).toBe(page)
})

it('默认有效关注，两行标识同列，取关无法选择且切号清空名单', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('matchMedia', () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }))
  vi.mocked(api).mockImplementation(async path => path.endsWith('/list') ? {
    items:[{id:'1',openid:'A1',unionid:'U1'},{id:'off2'}],active:1,selected:1,added:1,lost:0,total:2,scenes:[]
  } : [])
  const host=document.createElement('div')
  const root=createRoot(host)
  const render=(appid:string)=>act(async()=>root.render(<MemoryRouter><Fans path={`/tenants/2/authorizers/${appid}/content`}
    workspace={{tenant_id:'2',name:'测试',role:'owner',permissions:['oa.fans.view'],status:1}}
    account={{appid,account_type:1,auth_status:1,nick_name:'测试',head_img:''}} /></MemoryRouter>))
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
