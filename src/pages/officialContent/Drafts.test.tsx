import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { Drafts } from './Drafts'

vi.mock('../../lib/useRequest', () => ({ useRequest: () => [
  { status: 'success', data: { total: 2, items: [true, false].map(current => ({
    media_id: current ? 'primary' : 'old', platform_draft_id: '12', platform_current: current, articles: [{ title: '同名文章', digest: '摘要' }],
  })) } }, vi.fn(),
] }))

function list(canManage: boolean) {
  return renderToStaticMarkup(<Drafts path="/tenants/1/authorizers/wx/content" canManage={canManage} canPublish
    account={{ appid: 'wx', nick_name: '账号', head_img: '', account_type: 1, auth_status: 1 }} showRecords={vi.fn()} />)
}

it('标出同一平台稿的当前和历史微信草稿，仅内容管理员可以删除', () => {
  const html = list(true)
  expect(html.match(/删除/g)).toHaveLength(2)
  expect(html).toContain('当前关联')
  expect(html).toContain('历史关联')
  expect(html).not.toMatch(/编辑|发布|复制为平台稿/)
  expect(list(false)).not.toContain('删除')
})
