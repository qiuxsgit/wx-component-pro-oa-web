// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { dispatchPath, loginPath, resumePath, switchedPath } from '../routes'
import { api, operationURL } from './api'
import { contentPath, draftAssetURL, platformDraftEditorPath, sanitizedArticle, uploadDraftAsset } from './officialContent'
import { platformArticleInput } from '../pages/officialContent/draftEditing'

const target = { tid: '9223372036854775807', appid: 'wx_a', page: 'editor' } as const
const tenant = `/tenants/${target.tid}` as const
const account = tenant + '/authorizers/wx_a'
const base = '/api/oa/v1' + account + '/operations'
const content = contentPath(target.tid, target.appid)

afterEach(() => {
  vi.unstubAllGlobals()
  sessionStorage.clear()
})

it('独立域重登隔离账号、栏目和草稿，交接参数不入存储，只恢复一次', () => {
  const start = loginPath(target, '?draft_id=123&state=secret&challenge=challenge&oa_handoff=1')
  expect(start).toBe(`/api/oa/v1/handoff/start?tid=${target.tid}&appid=wx_a&page=editor`)
  expect(Object.values(sessionStorage)).toEqual(['draft_id=123'])
  expect(resumePath({ ...target, appid: 'wx_b' }, '?oa_handoff=1')).not.toContain('?')
  expect(resumePath({ ...target, page: 'content' }, '?oa_handoff=1')).not.toContain('?')
  expect(resumePath(target, '?oa_handoff=1')).toBe(account + '/editor?draft_id=123')
  expect(resumePath(target, '?oa_handoff=1')).toBe(account + '/editor')
})

it('控制台转交的查询优先，同源登录不带交接参数，切换账号不携带旧发布任务', () => {
  const page = { ...target, page: 'content' } as const
  loginPath(page, '?view=materials')
  const query = '?view=records&job=9007199254740993'
  expect(resumePath(page, '?oa_handoff=1&' + query.slice(1))).toBe(account + '/content' + query)
  expect(switchedPath({ ...page, appid: 'wx_b' }, query)).toBe(tenant + '/authorizers/wx_b/content?view=records')
  expect(loginPath(page, query + '&auth_code=private', false)).toBe(`/oa-entry?tid=${target.tid}&appid=wx_a&page=content&${query.slice(1)}`)
  expect(loginPath(target, '?media_id=wx_media-0&state=x', false)).toContain('&media_id=wx_media-0')
  expect(loginPath(target, '?draft_id=1&draft_id=2', false)).not.toContain('draft_id')
  expect(dispatchPath(target.tid, target.appid)).toBe(`/api/oa/v1/handoff/console?tid=${target.tid}&appid=wx_a&page=dispatch`)
  expect(dispatchPath(target.tid, target.appid, false)).toBe(account + '/dispatch')
})

it('项目、点数、上传和编辑器使用当前公众号，保存时剥离临时文件地址', async () => {
  history.replaceState(null, '', account + '/editor')
  expect(operationURL(`${tenant}/projects/2/nodes`)).toBe(base + tenant + '/projects/2/nodes')
  expect(operationURL(`${tenant}/ai-credits/balance`)).toBe(base + tenant + '/ai-credits/balance')
  expect(platformDraftEditorPath(content, '2')).toBe(account + '/editor?draft_id=2')
  const fetch = vi.fn().mockResolvedValue(Response.json({ code: 200, data: { id: '33' } }))
  vi.stubGlobal('fetch', fetch)
  await uploadDraftAsset(content, new File(['asset'], 'x.png'))
  const [url, options] = fetch.mock.calls[0]
  expect(url).toBe(base + content + '/draft-assets')
  expect(options.credentials).toBe('same-origin')
  expect(options.headers.get('X-Workspace-Request')).toBe('1')
  expect(options.headers.has('Content-Type')).toBe(false)
  expect(options.body).toBeInstanceOf(FormData)
  const body = sanitizedArticle('<p><img data-draft-asset="33"></p>', content)
  expect(body).toContain(draftAssetURL(content, '33'))
  const saved = platformArticleInput({ article: { content: body } })
  expect(saved.content).toContain('data-draft-asset="33"')
  expect(saved.content).not.toContain('/api/')
})

it.each([401, 403, 503])('运营接口 HTTP %i 只在过期时恢复页面，不重试写请求', async status => {
  const replace = vi.fn()
  vi.stubGlobal('location', { pathname: account + '/editor', replace })
  const fetch = vi.fn().mockResolvedValue(Response.json({ error: 'denied' }, { status }))
  vi.stubGlobal('fetch', fetch)
  await expect(api(`${content}/platform-drafts`, { method: 'POST', body: {} })).rejects.toMatchObject({ code: status })
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(replace).toHaveBeenCalledTimes(status === 401 ? 1 : 0)
})
