import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { AutoReply } from './AutoReply'
import { CapabilityLayout, ContentLayout, MaterialsPage } from './officialContent/ContentPage'
import { OfficialDraftEditor } from './officialContent/DraftEditor'
import { MenuPage } from './officialMenu/MenuPage'

const account = { account_type: 1, appid: 'wx_test', nick_name: '测试号', head_img: '', auth_status: 1 }
const workspace = { tenant_id: '7', name: '测试空间', role: 'user' as const, status: 1 }
const calls: string[] = []
vi.mock('../lib/useRequest', () => ({
  useRequest(path: string | null) {
    if (!path) return [{ status: 'loading' }]
    calls.push(path)
    const data = path.endsWith('/capabilities') ? { material: { available: true } }
      : path.endsWith('/auto-reply') ? { enabled: true, rules: [] }
      : path.endsWith('/menu/drafts') ? { drafts: [{ id: '1', kind: 'default', version: 1, button: [] }] }
      : path.endsWith('/menu/live') ? { conditionalmenu: [] }
      : path.endsWith('/menu/tags') ? { tags: [] }
      : { items: [{ name: '封面', media_id: 'media_1', view_url: '/api/v1/tenants/7/authorizers/wx_test/content/materials/file?type=image&media_id=media_1' }], total: 1 }
    return [{ status: 'success', data }, vi.fn()]
  },
}))

function render(page: 'content' | 'menu' | 'auto-reply', ...permissions: string[]) {
  calls.length = 0
  const props = { workspace: { ...workspace, permissions }, account, onReauthorize: vi.fn() }
  return renderToStaticMarkup(<MemoryRouter initialEntries={['/materials']}>
    {page === 'content' ? <Routes>
      <Route element={<Outlet context={{ ...props, path: '/tenants/7/authorizers/wx_test/content' }} />}>
        <Route element={<ContentLayout />}>
          <Route element={<CapabilityLayout />}>
            <Route path="materials" element={<MaterialsPage />} />
          </Route>
        </Route>
      </Route>
    </Routes> : page === 'menu' ? <MenuPage {...props} /> : <AutoReply {...props} />}
  </MemoryRouter>)
}

it('素材库可读时通过同一账号预览，管理权限控制上传和删除', () => {
  const html = render('content', 'oa.publish')
  expect(calls).toContain('/tenants/7/authorizers/wx_test/content/materials?type=image&offset=0&limit=20')
  expect(html).toContain('/api/oa/v1/tenants/7/authorizers/wx_test/operations/tenants/7/authorizers/wx_test/content/materials/file?type=image&amp;media_id=media_1')
  expect(html).not.toMatch(/上传图片|删除 封面/)
  const manage = render('content', 'oa.content.manage')
  expect(manage).toContain('上传图片')
  expect(manage).toContain('删除 封面')
})

it('自定义菜单的编辑和发布权限独立', () => {
  const edit = render('menu', 'oa.menu.manage')
  expect(edit).toContain('保存草稿')
  expect(edit).not.toContain('发布到微信')
  const publish = render('menu', 'oa.menu.publish')
  expect(publish).toContain('发布到微信')
  expect(publish).not.toContain('保存草稿')
})

it('只有转发管理员读取接收地址状态，回复管理权限单独控制规则写入', () => {
  const manage = render('auto-reply', 'oa.reply.manage')
  expect(manage).toContain('新建规则')
  expect(calls).not.toContain('/tenants/7/authorizers/wx_test/endpoint')
  const dispatch = render('auto-reply', 'dispatch.manage')
  expect(dispatch).not.toContain('新建规则')
  expect(dispatch).toContain('/api/oa/v1/handoff/console?tid=7&amp;appid=wx_test&amp;page=dispatch')
  expect(calls).toContain('/tenants/7/authorizers/wx_test/endpoint')
})

it.each([['?media_id=wx_17', 'wechat-drafts'], ['', 'drafts']])('编辑器不可用时按稿件来源返回草稿箱 %s', (search, tab) => {
  const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/editor' + search]}>
    <OfficialDraftEditor workspace={{ ...workspace, permissions: [] }} appid={account.appid} />
  </MemoryRouter>)
  expect(html).toContain(`href="/tenants/7/authorizers/wx_test/content/${tab}"`)
})
