import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { Workspace } from './Workbench'
import type { Target } from './routes'

function render(page: Target['page'], canManageKeys = true) {
  const target = { tid: '9223372036854775807', appid: 'wx_a', page }
  const operator = {
    operator_id: '1', nickname: '', phone_masked: '138****1234', workspace_name: '测试空间', can_manage_keys: canManageKeys,
    accounts: [{ appid: 'wx_a', name: '测试账号', head_img: '', type: '服务号' as const }],
  }
  return renderToStaticMarkup(<MemoryRouter><Workspace target={target} operator={operator} switching={false}
    switchError="" onSwitch={() => {}} /></MemoryRouter>)
}

it('顶栏显示侧栏和账号开关，概览链接保留账号和完整空间 ID', () => {
  const html = render('overview')
  expect(html).toContain('aria-label="收起侧栏"')
  expect(html).toContain('aria-label="切换公众号')
  expect(html).toContain('服务号')
  expect(html.split('href="/oa/tenants/9223372036854775807/authorizers/wx_a/access-keys"')).toHaveLength(3)
  expect(html).toContain('href="/tenants/9223372036854775807/authorizers/wx_a"')
})

it('无密钥权限时深链退回概览，侧栏和概览都不展示密钥入口', () => {
  const html = render('access-keys', false)
  expect(html).toContain('<h1>账号概览</h1>')
  expect(html).toContain('没有管理开放接口密钥的权限')
  expect(html).not.toContain('/access-keys')
  expect(html).not.toContain('创建密钥')
  expect(html).toContain('/wx_a/docs')
})

it.each([['docs', '接口文档'], ['access-keys', '访问密钥']] as const)('%s 显示当前栏目和表格序号', (page, title) => {
  const html = render(page)
  expect(html).toContain(`<h1>${title}</h1>`)
  expect(html.match(/<a [^>]*aria-current="page"[^>]*>/)?.[0]).toContain(`/${page}"`)
  expect(html).toContain('序号')
})

it.each(['content', 'menu', 'auto-reply'] as const)('无密钥权限也能进入已分配账号的 %s 栏目', page => {
  const path = `/oa/tenants/9223372036854775807/authorizers/wx_a/${page}`
  expect(render('overview', false).split(`href="${path}"`)).toHaveLength(3)
  expect(render(page, false).match(/<a [^>]*aria-current="page"[^>]*>/)?.[0]).toContain(path)
})
