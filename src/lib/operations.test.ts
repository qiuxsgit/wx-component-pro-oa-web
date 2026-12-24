// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { dispatchPath, loginPath, resumePath, oaPath } from '../routes'
import { api, operationURL } from './api'
import { contentPath, draftAssetFile, draftAssetURL, platformDraftEditorPath, sanitizedArticle, uploadDraftAsset } from './officialContent'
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
  expect(resumePath({ ...target, page: 'content/records' }, '?oa_handoff=1')).not.toContain('?')
  expect(resumePath(target, '?oa_handoff=1')).toBe(account + '/editor?draft_id=123')
  expect(resumePath(target, '?oa_handoff=1')).toBe(account + '/editor')
})

it.each([['editor', 'draft_id=123'], ['editor', 'draft_id=123&mcp_push=AbC_123-4&mcp_revision=5'], ['editor', 'media_id=wx_12'], ['content/records', 'job=57']] as const)(
  '交接失败后重试仍能恢复 %s 的 %s', (page, query) => {
    const current = { ...target, page }
    loginPath(current, '?' + query)
    loginPath(current, '?oa_handoff=1')
    expect(resumePath(current, '?oa_handoff=1')).toBe(oaPath(current) + '?' + query)
  })

it('按完整子页恢复任务，控制台参数优先，切账号不携带旧任务', () => {
  const page = { ...target, page: 'content/records' } as const
  expect(loginPath(page, '?job=42&view=records')).toContain('page=content%2Frecords')
  expect(resumePath({ ...page, page: 'content/materials' }, '?oa_handoff=1')).toBe(account + '/content/materials')
  expect(resumePath(page, '?oa_handoff=1&job=9007199254740993')).toBe(account + '/content/records?job=9007199254740993')
  expect(oaPath({ ...page, appid: 'wx_b' })).toBe(tenant + '/authorizers/wx_b/content/records')
  loginPath(page, '?job=17&view=materials')
  expect(resumePath(page, '?oa_handoff=1')).toBe(account + '/content/records?job=17')
  expect(resumePath(page, '?oa_handoff=1&job=1&job=2')).toBe(account + '/content/records')
  expect(dispatchPath(target.tid, target.appid)).toBe(`/api/oa/v1/handoff/console?tid=${target.tid}&appid=wx_a&page=dispatch`)
})

it('项目、点数、上传和编辑器使用当前公众号，保存时剥离临时文件地址', async () => {
  history.replaceState(null, '', account + '/editor')
  expect(operationURL(`${tenant}/projects/2/nodes`)).toBe(base + tenant + '/projects/2/nodes')
  expect(operationURL(`${tenant}/ai-credits/balance`)).toBe(base + tenant + '/ai-credits/balance')
  expect(platformDraftEditorPath(content, '2')).toBe(account + '/editor?draft_id=2')
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ code: 200, data: { provider: 'gfs', url: 'https://storage.example/v1/upload', fields: { signature: 'signed' }, ticket: 'receipt' } }))
    .mockResolvedValueOnce(new Response('{"code":0,"data":{"val":9223372036854775807}}'))
    .mockResolvedValueOnce(Response.json({ code: 200, data: { id: '33' } }))
  vi.stubGlobal('fetch', fetch)
  const file = new File(['asset'], 'x.png', { type: 'image/png' })
  await expect(uploadDraftAsset(content, file)).resolves.toEqual({ id: '33' })
  const [url, options] = fetch.mock.calls[0]
  expect(url).toBe(base + content + '/draft-assets/prepare')
  expect(options.credentials).toBe('same-origin')
  expect(options.headers.get('X-Workspace-Request')).toBe('1')
  expect(JSON.parse(options.body)).toEqual({ name: 'x.png', content_type: 'image/png', size: 5 })
  const [host, direct] = fetch.mock.calls[1]
  expect(host).toBe('https://storage.example/v1/upload')
  expect(direct.credentials).toBe('omit')
  expect(direct.body.get('file')).toBe(file)
  expect(direct.body.get('signature')).toBe('signed')
  expect(fetch.mock.calls[2][0]).toBe(base + content + '/draft-assets')
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({ ticket: 'receipt', key: '9223372036854775807' })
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

it('仅在 OSS 直传成功后确认限定的对象键，不向存储发送会话', async () => {
  const form = { provider: 'oss', ticket: 't', fields: { key: 'draft/1.jpg' }, url: 'https://oss.example' }
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ code: 200, data: form }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json({ code: 200, data: { id: '77' } }))
    .mockResolvedValueOnce(Response.json({ code: 200, data: form }))
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
  vi.stubGlobal('fetch', fetch)
  const file = new File(['image'], '1.jpg', { type: 'image/jpeg' })
  await expect(uploadDraftAsset(content, file)).resolves.toEqual({ id: '77' })
  expect(fetch.mock.calls[1][1].credentials).toBe('omit')
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({ ticket: 't', key: 'draft/1.jpg' })
  await expect(uploadDraftAsset(content, file)).rejects.toThrow('上传失败')
  expect(fetch).toHaveBeenCalledTimes(5)
})

it('重新裁剪时按资产 ID 获取公网地址，跨域读取不带会话且拒绝重定向', async () => {
  const url = 'https://files.example/cover.png?signature=signed'
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ code: 200, data: { url } }))
    .mockResolvedValueOnce(new Response('photo', { headers: { 'Content-Type': 'image/png' } }))
  vi.stubGlobal('fetch', fetch)
  const file = await draftAssetFile(content, '9007199254740993')
  expect(fetch).toHaveBeenNthCalledWith(1, base + content + '/draft-assets/9007199254740993?use=fetch', expect.objectContaining({ credentials: 'same-origin' }))
  expect(fetch).toHaveBeenNthCalledWith(2, url, expect.objectContaining({ credentials: 'omit', redirect: 'error' }))
  expect(file.type).toBe('image/png')
  expect(file.size).toBe(5)
})

it('优先复用随封面返回的地址，过期后只刷新一次', async () => {
  const url = 'https://files.example/cover.png?signature=current'
  const image = () => new Response('photo', { headers: { 'Content-Type': 'image/png' } })
  const fetch = vi.fn().mockResolvedValueOnce(image()).mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(Response.json({ code: 200, data: { url } })).mockResolvedValueOnce(image())
  vi.stubGlobal('fetch', fetch)
  await draftAssetFile(content, '87', url)
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch.mock.calls[0][0]).toBe(url)
  await draftAssetFile(content, '87', 'https://files.example/old')
  expect(fetch.mock.calls[2][0]).toBe(base + content + '/draft-assets/87?use=fetch')
  expect(fetch.mock.calls[3][0]).toBe(url)
  expect(fetch).toHaveBeenCalledTimes(4)
})

it('编辑器只恢复同一篇组中完整、唯一的 MCP 确认参数', () => {
  for (const extra of ['mcp_push=a', 'mcp_push=a&mcp_push=b&mcp_revision=2', 'mcp_push=a&mcp_revision=0', 'mcp_push=%2F&mcp_revision=1']) {
    loginPath(target, '?draft_id=42&' + extra)
    expect(resumePath(target, '?oa_handoff=1')).toBe(account + '/editor?draft_id=42')
  }
})
