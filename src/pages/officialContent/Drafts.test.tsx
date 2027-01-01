import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { Drafts } from './Drafts'

vi.mock('../../lib/useRequest', () => ({ useRequest: () => [
  { status: 'success', data: { total: 4, items: [true, false, null, 'foreign'].map(current => ({
    restricted: current === 'foreign',
    active_job_id: current === null ? "123" : undefined,
    media_id: current === null ? 'locked' : current ? 'primary' : 'old', platform_draft_id: current === null ? undefined : '12', platform_current: current, articles: [{ title: '同名文章', digest: '摘要' },{title:'被折叠的次篇'}],
  })) } }, vi.fn(),
] }))

function list(canManage: boolean) {
  return renderToStaticMarkup(<Drafts path="/tenants/1/authorizers/wx/content" access={{ canManage, canPublish: true, canMass: false, canSelect: false, canDelete: false, canPreview: false, service: false }}
    account={{ appid: 'wx', nick_name: '账号', head_img: '', account_type: 1, auth_status: 1 }} showRecords={vi.fn()} />)
}

it('标出同一平台稿的当前和历史微信草稿，仅内容管理员可以删除', () => {
  const html = list(true)
  expect(html.match(/删除/g)).toHaveLength(2)
  expect(html).toContain('当前关联')
  expect(html).toContain('历史关联')
  expect(html).not.toContain('编辑')
  expect(html.match(/>发 *布<\//g)).toHaveLength(1)
  expect(html).toContain('查看任务')
  expect(html).toContain('原归属任务待核对')
  expect(list(false)).not.toContain('删除')
})

it('首行显示完整首篇，次条默认折叠',()=>{
 const html=list(true)
 expect(html).not.toContain('被折叠的次篇')
 expect(html).toContain('全部展开')
 expect(html).toContain('共 2 篇')
})
