// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import { MassSettings, PhonePreview } from './MassSettings'
import { ContentLayout, CapabilityLayout, WeChatDraftsPage } from './ContentPage'

vi.mock('../../lib/api', async importOriginal => ({ ...await importOriginal<typeof import('../../lib/api')>(), api: vi.fn() }))

const account = { appid: 'wx', account_type: 1, nick_name: '账号', head_img: '', auth_status: 1 }
const path = '/tenants/1/authorizers/wx/content'
const access = { canManage: true, canPublish: false, canMass: true, canDelete: false, canSelect: false, service: true, canPreview: true }
const contact = { type: '微信号', name: '作者', value: 'editor' }
const config = { contacts_version: 4, speed: 2, allow_reprint: false, contacts: [contact] }
let root: ReturnType<typeof createRoot>
let host: HTMLElement
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('matchMedia', () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }))
  const style = window.getComputedStyle
  vi.stubGlobal('getComputedStyle', (element: Element) => style(element))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  vi.mocked(api).mockResolvedValue(config)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})
async function click(text: string) {
  const node = Array.from(document.querySelectorAll<HTMLElement>('button,label')).find(el => el.textContent?.replaceAll(' ', '') === text)
  expect(node).toBeDefined()
  await act(async () => node!.click())
}
async function input(value: string) {
  const field = document.querySelector<HTMLInputElement>('.ant-modal input.ant-input')!
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value)
  await act(async () => { field.dispatchEvent(new Event('input', { bubbles: true })) })
}

it('只有群发权限的账号修改速度前显示二次确认，不展示或写回接收人', async () => {
  await act(async () => root.render(<MassSettings path={path} account={account} access={{ ...access, canManage: false }} />))
  expect(host.textContent).not.toContain('editor')
  await click('60万')
  await click('保存设置')
  expect(document.body.textContent).toContain('确认修改账号群发速度')
  expect(api).toHaveBeenCalledTimes(1)
  await click('确认保存')
  expect(api).toHaveBeenCalledWith(path + '/mass-settings', { method: 'POST', body: { speed: 1 } })
  expect(api).toHaveBeenCalledTimes(3)
})

it('内容管理员编辑接收人只写回名单，不修改群发速度', async () => {
  await act(async () => root.render(<MassSettings path={path} account={account} access={{ ...access, canMass: false }} />))
  expect(host.textContent).not.toContain('群发速度')
  await click('编辑')
  await input('新作者')
  await click('保存')
  expect(api).toHaveBeenCalledWith(path + '/mass-settings', { method: 'POST', body: { contacts_version: 4, contacts: [{ ...contact, name: '新作者' }] } })
})

it('手动微信号手机预览只调用预览接口', async () => {
  await act(async () => root.render(<PhonePreview path={path} draft={{ media_id: 'media', revision: 'v1', articles: [{}] }} onClose={vi.fn()} />))
  await input('editor')
  await click('发送预览')
  expect(api).toHaveBeenCalledWith(path + '/mass-preview', { method: 'POST', body: { media_id: 'media', revision: 'v1', towxname: 'editor' } })
  expect(document.body.textContent).toContain('微信已受理预览请求')
})

function drafts(permissions: string[], state?: unknown) {
  const props = { path, workspace: { tenant_id: '1', name: '租户', role: 'user', status: 1, permissions }, account, onReauthorize: vi.fn() }
  return <MemoryRouter initialEntries={[{ pathname: path + '/wechat-drafts', state }]}>
    <Routes>
      <Route element={<Outlet context={props} />}>
        <Route path={path} element={<ContentLayout />}>
          <Route element={<CapabilityLayout />}>
            <Route path="wechat-drafts" element={<WeChatDraftsPage />} />
          </Route>
        </Route>
      </Route>
    </Routes>
  </MemoryRouter>
}

it('未认证时不显示手机预览，说明限制', async () => {
  vi.mocked(api).mockImplementation(async url => url.endsWith('/capabilities') ? {
    draft: { available: true }, publish: { available: true }, verified: false, mass: { available: false },
  } : { items: [{ media_id: 'a', articles: [{ title: '标题', digest: '摘要' }] }], total: 1 })
  await act(async () => root.render(drafts(['oa.content.manage'])))
  expect(host.textContent).toContain('需要微信认证')
  expect(Array.from(host.querySelectorAll('button')).map(node => node.textContent)).not.toContain('手机预览')
})

it.each([true, false])('粉丝名单只交接到原公众号，匹配账号 %s', async sameAccount => {
  vi.mocked(api).mockImplementation(async url => url.endsWith('/capabilities') ? {
    draft: { available: true }, publish: { available: true }, service_account: true, verified: true, mass: { available: true },
  } : { items: [{ media_id: 'a', articles: [{ title: '标题', digest: '摘要' }] }], total: 1 })
  await act(async () => root.render(drafts(['oa.mass.send', 'oa.fans.view'], {
    fanPath: sameAccount ? path : '/other', fanOpenIDs: ['x', 'y'],
  })))
  if (sameAccount) expect(host.textContent).toContain('已选 2 位粉丝')
  else {
    expect(host.textContent).toContain('无法使用这份名单')
    expect(host.textContent).not.toContain('已选 2 位粉丝')
    expect(Array.from(host.querySelectorAll('button')).map(node => node.textContent?.replaceAll(' ', ''))).not.toContain('群发')
  }
})
