// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { loginPath, resumePath } from '../../routes'
import { platformDraftEditorPath } from '../../lib/officialContent'
import { leadContext, visibleArticles } from './ArticleRows'

it('展开保留首篇且不重复，收起只选首篇', () => {
  const rows = [{ id: '1' }, { id: '2' }, { id: '3' }]
  expect(visibleArticles(rows, false)).toEqual([rows[0]])
  expect(visibleArticles(rows, true)).toEqual(rows)
})
it('按篇直达和看板在交接后仍归属原账号', () => {
  const target = { tid: '1', appid: 'wxA', page: 'editor' } as const
  const path = platformDraftEditorPath('/tenants/1/authorizers/wxA/content', '9007199254740996', 't_32')
  expect(path).toContain('article_id=t_32')
  loginPath(target, '?' + path.split('?')[1])
  expect(resumePath(target, '?oa_handoff=1')).toBe(path)
  const board = { ...target, page: 'content/drafts' } as const
  loginPath(board, '?view=board')
  expect(resumePath(board, '?oa_handoff=1')).toContain('?view=board')
})

it('筛选命中第二和第三篇时仍显示头条', () => {
  expect(leadContext(3, 2, 2, '第一篇')).toContain('头条 第一篇')
  expect(leadContext(3, 1, 3, '第一篇')).toBe('')
})
