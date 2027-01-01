// @vitest-environment jsdom
import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { api, oaAPI, ApiError } from '../../lib/api'
import { contentPath, uploadDraftAsset } from '../../lib/officialContent'
import { OfficialDraftEditor } from './DraftEditor'

vi.mock('../../lib/api', async original => ({ ...await original<typeof import('../../lib/api')>(), api: vi.fn(), oaAPI: vi.fn() }))
vi.mock('../../lib/officialContent', async original => ({ ...await original<typeof import('../../lib/officialContent')>(), uploadDraftAsset: vi.fn() }))
vi.mock('../../WorkspaceCredits', () => ({ WorkspaceCredits: () => null }))
vi.mock('./RichText', () => ({ RichText: ({ heading }: { heading: ReactNode }) => heading }))
vi.mock('./CoverPicker', () => ({ CoverPicker: ({ onCrop, onGenerate }: { onCrop: (file: File) => void; onGenerate: () => void }) =>
  <><button onClick={() => onCrop(new File(['cover'], 'cover.png'))}>选封面</button><button onClick={onGenerate}>生成封面</button></> }))
vi.mock('./ImageGeneration', () => ({ ImageGeneration: ({ onGenerate }: { onGenerate: (prompt: string) => void }) =>
  <button onClick={() => onGenerate('山水')}>开始生成</button> }))

const path = contentPath('1', 'wx_a')
const drafts = path + '/platform-drafts'
const editor = '/tenants/1/authorizers/wx_a/editor'
const a = { id: '11', article_revision: 'A1', title: '甲', content: '<p>甲文</p>', cover_asset_id: '5' }
const b = { id: '12', article_revision: 'B1', title: '乙', content: '<p>乙文</p>', cover_asset_id: '6' }
const draft = { id: '7', revision: '2', articles: [a, b] }
const workspace = { tenant_id: '1', name: '空间', role: 'user', status: 1, permissions: ['oa.content.manage'] } as const
const writes = () => vi.mocked(api).mock.calls.filter(([, options]) => options?.method)
let dispose: () => void

async function open(search = '?draft_id=7', source = draft, permissions: string[] = [...workspace.permissions]) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  const style = window.getComputedStyle
  vi.stubGlobal('getComputedStyle', (element: Element) => style(element))
  HTMLElement.prototype.scrollIntoView = vi.fn()
  HTMLElement.prototype.scrollTo = vi.fn()
  URL.createObjectURL = vi.fn(() => 'blob:cover')
  URL.revokeObjectURL = vi.fn()
  vi.stubGlobal('matchMedia', () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }))
  vi.mocked(oaAPI).mockResolvedValue({})
  vi.mocked(api).mockImplementation(async url => {
    if (url.endsWith('/drafts/detail?media_id=wx-2')) return current
    if (url.endsWith('/publish-jobs')) return { id: '99' }
    if (url.endsWith('/mass-settings')) return { contacts: [] }
    if (url.endsWith('/wx_a')) return { account_type: 1, appid: 'wx_a', nick_name: '测试账号' }
    if (url.endsWith('/capabilities')) return { draft: { available: true }, publish: { available: true }, mass: { available: true } }
    if (url.includes('/changes?')) return { revision: source.revision, articles: [
      { id: '11', title: '甲', status: 'changed', changes: [{ field: 'title', before: '原题', after: '甲' }] },
      { id: '12', title: '乙', status: 'unknown', changes: [] },
      { id: '13', title: '第三篇', status: 'removed', changes: [] },
    ] }
    return source
  })
  const router = createMemoryRouter([{ path: editor, element: <OfficialDraftEditor appid="wx_a"
    workspace={{ ...workspace, permissions }} /> }, { path: path + '/records', element: <p>任务</p> }], { initialEntries: [editor + search] })
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  dispose = () => { act(() => root.unmount()); router.dispose(); host.remove() }
  await act(async () => root.render(<RouterProvider router={router} />))
  return router
}

afterEach(() => {
  dispose()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
  sessionStorage.clear()
})

function button(text: string) {
  const match = Array.from(document.querySelectorAll('button')).find(node => node.textContent?.replaceAll(' ', '') === text.replaceAll(' ', ''))
  expect(match, text).toBeDefined()
  return match!
}
async function click(target: HTMLElement | string) {
  await act(async () => (typeof target === 'string' ? button(target) : target).click())
}
const title = () => document.querySelector<HTMLTextAreaElement>('[aria-label="标题"]')!
async function edit(text: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(title(), text)
    title().dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const select = (i: number) => click(document.querySelectorAll<HTMLButtonElement>('.oa-article-select')[i])

it('仅保存乙，甲的封面、旧版本和离开提醒继续保留，冲突时不丢输入', async () => {
  await open()
  await edit('甲本地')
  await click('选封面')
  await select(1)
  await edit('乙本地')
  vi.mocked(api).mockResolvedValueOnce({ ...draft, revision: '3', saved_article_id: '12', articles: [
    { ...a, article_revision: 'A2', title: '别人改了甲' }, { ...b, article_revision: 'B2', title: '乙本地' },
  ] })
  await click('保存当前篇')
  expect(writes()).toEqual([[drafts + '/7/articles/12', { method: 'PATCH', body: { article_revision: 'B1', article: { title: '乙本地' } } }]])
  expect(uploadDraftAsset).not.toHaveBeenCalled()
  expect(document.querySelector('.oa-editor-status')?.textContent).toContain('1 篇未保存')
  const leave = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(leave)
  expect(leave.defaultPrevented).toBe(true)
  expect(button('推送到微信').disabled).toBe(true)
  await select(0)
  expect(title().value).toBe('甲本地')
  vi.mocked(uploadDraftAsset).mockResolvedValueOnce({ id: '9' })
  vi.mocked(api).mockRejectedValueOnce(new ApiError('单篇版本冲突', 409))
  await click('保存当前篇')
  expect(writes()[1][1]?.body).toMatchObject({ article_revision: 'A1', article: { title: '甲本地', cover_asset_id: '9' } })
  expect(document.body.textContent).toContain('单篇版本冲突')
  expect(title().value).toBe('甲本地')
})

it('先为本地第二篇生图，首篇仍能插入其前，继续保留图片任务', async () => {
  const router = await open('')
  await edit('甲')
  await click('新增文章')
  await edit('乙')
  await click('生成封面')
  vi.mocked(api).mockResolvedValueOnce({ ...draft, revision: '1', saved_article_id: '12', articles: [b] })
    .mockResolvedValueOnce({ quote_id: 'q', points: '1' })
    .mockResolvedValueOnce({ id: '99', purpose: 'cover', state: 'running' })
  await click('开始生成')
  expect(writes()[0]).toEqual([drafts, { method: 'POST', body: { article: { title: '乙' } } }])
  expect(writes()[1][1]?.body).toMatchObject({ draft_id: '7', article_id: '12' })
  expect(router.state.location.search).toBe('?draft_id=7')
  await select(0)
  expect(title().value).toBe('甲')
  vi.mocked(api).mockResolvedValueOnce({ ...draft, saved_article_id: '11' })
  await click('保存当前篇')
  expect(writes()[3]).toEqual([drafts + '/7/articles', { method: 'POST', body: { article: { title: '甲' }, revision: '1', before_id: '12' } }])
  expect(JSON.parse(sessionStorage.getItem('oa:image-links:' + path + '/7')!)['12'][0].job.id).toBe('99')
  expect(button('推送到微信').disabled).toBe(true)
})

it('移除已保存文章只在确认后请求，并保留另一篇的本地修改', async () => {
  await open()
  await edit('甲本地')
  await click(document.querySelector<HTMLButtonElement>('[aria-label="移除第 2 篇"]')!)
  expect(writes()).toEqual([])
  vi.mocked(api).mockResolvedValueOnce({ ...draft, revision: '3', articles: [a] })
  await click('移除文章')
  expect(writes()).toEqual([[drafts + '/7/articles/12?revision=2', { method: 'DELETE' }]])
  expect(title().value).toBe('甲本地')
})

it('MCP 链接展示整组差异、移除项和未知基线，人工确认才按该版本推送', async () => {
  const router = await open('?draft_id=7&mcp_push=abc&mcp_revision=2')
  expect(writes()).toEqual([])
  for (const text of ['测试账号', 'wx_a', '原题', '无法自动比对', '第三篇', '移除']) expect(document.querySelector('[role=dialog]')?.textContent).toContain(text)
  await click('推送全部 2 篇到微信草稿箱')
  expect(writes()).toEqual([[drafts + '/7/push', { method: 'POST', body: { revision: '2', mcp_push: 'abc' } }]])
  expect(router.state.location.search).toBe('?draft_id=7')
})

it('MCP 链接版本过期后禁止推送，取消清理参数', async () => {
  const router = await open('?draft_id=7&mcp_push=abc&mcp_revision=1')
  expect(button('推送全部 2 篇到微信草稿箱').disabled).toBe(true)
  await click('取消')
  expect(writes()).toEqual([])
  expect(router.state.location.search).toBe('?draft_id=7')
})

it('页面推送读取最新版本，显示缺项并在版本冲突后重新取得整组差异', async () => {
  await open()
  const changed = { ...draft, revision: '3', articles: [a, { ...b, title: '乙新题', content: '', cover_asset_id: '' }] }
  const changes = { revision: '3', articles: [
    { id: '11', title: '甲', status: 'unchanged' },
    { id: '12', title: '乙新题', status: 'changed', changes: [
      { field: 'content', before: '<p>乙文</p><img data-draft-asset="42">', after: '' },
      { field: 'cover_asset_id', before: '6', after: '' },
    ] },
  ] }
  vi.mocked(api).mockResolvedValueOnce(changed).mockResolvedValueOnce(changes)
  await click('推送到微信')
  expect(api).toHaveBeenCalledWith(drafts + '/7/changes?revision=3', expect.anything())
  for (const text of ['乙新题', '未变', '配图', '缺少正文、封面']) expect(document.querySelector('[role=dialog]')?.textContent).toContain(text)
  expect(button('推送全部 2 篇到微信草稿箱').disabled).toBe(true)
  await click('取消')
  await click('推送到微信')
  vi.mocked(api).mockRejectedValueOnce(new ApiError('版本已变化', 409))
    .mockResolvedValueOnce({ ...draft, revision: '4' }).mockResolvedValueOnce({ ...changes, revision: '4' })
  await click('推送全部 2 篇到微信草稿箱')
  expect(writes()).toEqual([[drafts + '/7/push', { method: 'POST', body: { revision: '2' } }]])
  expect(api).toHaveBeenCalledWith(drafts + '/7/changes?revision=4', expect.anything())
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('版本已变化')
})

it('历史版本已发布后新建微信稿，对比正文时标出修改区段', async () => {
  const source = { ...draft, pushed_revision: '1', wechat_media_id: 'released', wechat_state: 'published' }
  await open('?draft_id=7', source)
  vi.mocked(api).mockResolvedValueOnce(source).mockResolvedValueOnce({ revision: '2', articles: [
    { id: a.id, status: 'changed', changes: [{ field: 'content', before: '<p>旧文</p>', after: a.content }] },
    { id: b.id, status: 'unchanged' },
  ] })
  await click('推送到微信')
  const review = document.querySelector('[role=dialog]')!
  expect(review.textContent).toContain('新建微信草稿')
  expect(review.querySelectorAll('.oa-push-comparison .oa-push-edited')).toHaveLength(2)
})

it('新版本有篇数变化时不允许更新已关联的微信稿', async () => {
  const source = { ...draft, pushed_revision: '1', wechat_media_id: 'wechat-1' }
  await open('?draft_id=7', source)
  await click('推送到微信')
  expect(button('推送全部 2 篇到微信草稿箱').disabled).toBe(true)
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('篇数已变化')
})

it('本地移除不写服务端，服务端拒绝移除时保留列表和输入', async () => {
  await open()
  await edit('甲本地')
  await click('新增文章')
  await edit('丙')
  await click(document.querySelector<HTMLButtonElement>('[aria-label="移除第 3 篇"]')!)
  await click('移除文章')
  expect(writes()).toEqual([])
  await select(0)
  expect(title().value).toBe('甲本地')
  await click(document.querySelector<HTMLButtonElement>('[aria-label="移除第 2 篇"]')!)
  vi.mocked(api).mockRejectedValueOnce(new ApiError('组版本已变化', 409))
  await click('移除文章')
  expect(document.querySelectorAll('.oa-article-select')).toHaveLength(2)
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('组版本已变化')
  expect(title().value).toBe('甲本地')
})

it('首存后另开稿件，再返回首存地址时重新加载该组', async () => {
  const router = await open('')
  await edit('甲')
  vi.mocked(api).mockResolvedValueOnce({ ...draft, saved_article_id: a.id, articles: [a] })
  await click('保存当前篇')
  expect(title().value).toBe('甲')
  vi.mocked(api).mockResolvedValueOnce({ ...draft, id: '8', articles: [b] })
  await act(async () => router.navigate(editor + '?draft_id=8'))
  expect(title().value).toBe('乙')
  await act(async () => router.navigate(-1))
  expect(title().value).toBe('甲')
})

const synced = { ...draft, wechat_media_id: 'wx-2', pushed_revision: '2', wechat_state: 'pushed' }
const current = { media_id: 'wx-2', revision: 'wx-v', platform_draft_id: '7', platform_current: true, push_matched: true, platform_revision: '2', articles: [a, b] }
const author = ['oa.content.manage', 'oa.publish']

it('未保存时定位本地篇目，编辑权单独支持排版和手机预览', async () => {
  await open()
  await edit('未保存的首篇')
  await select(1)
  await click('发到手机')
  expect(title().value).toBe('未保存的首篇')
  expect(document.body.textContent).not.toContain('发布与群发')
  await click('排版预览')
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('未保存的首篇')
  expect(writes()).toEqual([])
})

it('未同步时先核对最新两篇，推送后按新素材 ID 继续手机预览，改稿后禁止沿用旧预览', async () => {
  await open(undefined, draft, author)
  await click('发到手机')
  expect(document.querySelectorAll('.oa-push-article')).toHaveLength(2)
  expect(writes()).toEqual([])
  vi.mocked(api).mockResolvedValueOnce(synced)
  await click('推送全部 2 篇到微信草稿箱')
  expect(writes()).toEqual([[drafts + '/7/push', { method: 'POST', body: { revision: '2' } }]])
  const input = document.querySelector<HTMLInputElement>('.ant-modal input.ant-input')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'reader')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await click('发送预览')
  expect(writes()[1]).toEqual([path + '/mass-preview', { method: 'POST', body: { media_id: 'wx-2', revision: 'wx-v', towxname: 'reader' } }])
  await click('关闭')
  expect(document.body.textContent).toContain('微信已受理预览')
  await click('选封面')
  expect(document.body.textContent).not.toContain('微信已受理预览')
  vi.mocked(uploadDraftAsset).mockResolvedValueOnce({ id: '6' })
  await edit('预览后修改')
  expect(document.body.textContent).not.toContain('微信已受理预览')
  const changed = { ...synced, revision: '3', articles: [{ ...a, title: '预览后修改' }, b] }
  vi.mocked(api).mockResolvedValueOnce({ ...changed, saved_article_id: '11' })
  await click('保存当前篇')
  vi.mocked(api).mockResolvedValueOnce(changed).mockResolvedValueOnce({ revision: '3', articles: [] })
  await click('发布与群发')
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('当前版本 3')
  expect(writes()).toHaveLength(3)
})

it('当前整组已同步时无需再次推送，最终确认才提交并返回该号任务', async () => {
  const router = await open(undefined, synced, author)
  await click('发布与群发')
  await click('下一步，确认发布')
  expect(document.querySelectorAll('.oa-pub-story b')).toHaveLength(2)
  expect(writes()).toEqual([])
  await click('确认立即发布')
  expect(writes()).toEqual([[path + '/publish-jobs', { method: 'POST', body: { media_id: 'wx-2', revision: 'wx-v', mode: 'publish' } }]])
  expect(router.state.location.pathname + router.state.location.search).toBe(path + '/records?job=99')
})

it.each([{ platform_current: false }, { platform_revision: '9' }, { platform_changed: true }, { platform_draft_id: '9' }])('微信详情与当前关联不符时停止发布 %o', async change => {
  await open(undefined, synced, author)
  vi.mocked(api).mockResolvedValueOnce(synced).mockResolvedValueOnce({ ...current, ...change })
  await click('发布与群发')
  expect(document.body.textContent).toContain('请重新读取平台稿')
  expect(document.body.textContent).not.toContain('下一步，确认发布')
  expect(writes()).toEqual([])
})

it('锁定后只查看任务，不允许重复提交', async () => {
  const locked = { ...synced, locked: true, publish_job_id: '777' }
  await open(undefined, locked, author)
  expect(document.body.textContent).toContain('排版预览')
  expect(document.body.textContent).not.toMatch(/发布与群发|发到手机/)
  expect(document.querySelector('a[href$="?job=777"]')).toBeTruthy()
})

it('只从当前号读取选题资料，过期计划保持定时且不允许直接确认', async () => {
  vi.mocked(oaAPI).mockResolvedValueOnce({ topic: { title: '日出', notes: '摄影笔记', links: ['https://example.org/'] }, plan: { date: '2020-01-01' } })
  await open(undefined, synced, author)
  expect(oaAPI).toHaveBeenCalledWith({ tid: '1', page: 'workspace' }, '/drafts/7/topic?appid=wx_a', expect.anything())
  expect(document.body.textContent).toContain('摄影笔记')
  await click('发布与群发')
  expect(document.body.textContent).toContain('请选择未来的时间')
  expect(button('下一步，确认发布').disabled).toBe(true)
})

it('其他页面已同步同版时直接预览，不重复推送', async () => {
  await open()
  vi.mocked(api).mockResolvedValueOnce(synced)
  await click('发到手机')
  expect(document.body.textContent).toContain('发送手机预览')
  expect(writes()).toEqual([])
})

it('最新平台稿有其他篇的修改，重新核对整组，不打开旧微信版本', async () => {
  await open(undefined, synced, author)
  vi.mocked(api).mockResolvedValueOnce({ ...synced, revision: '3', articles: [a, { ...b, title: '新次条' }] })
    .mockResolvedValueOnce({ revision: '3', articles: [] })
  await click('发布与群发')
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('新次条')
  expect(document.body.textContent).not.toContain('下一步，确认发布')
  expect(writes()).toEqual([])
})

it('推送结果待核对时停止后续操作', async () => {
  await open(undefined, draft, author)
  await click('发布与群发')
  vi.mocked(api).mockResolvedValueOnce({ ...draft, wechat_state: 'unknown' })
  await click('推送全部 2 篇到微信草稿箱')
  expect(button('发到手机').disabled).toBe(true)
  expect(button('发布与群发').disabled).toBe(true)
  expect(button('核对推送').disabled).toBe(false)
  expect(writes()).toHaveLength(1)
})

it('无编辑权不加载选题和接收人，旧微信稿入口保留', async () => {
  await open(undefined, synced, ['oa.publish'])
  expect(oaAPI).not.toHaveBeenCalled()
  expect(document.body.textContent).not.toMatch(/发到手机|发布与群发/)
  expect(document.body.textContent).toContain('查看微信草稿')
})

it.each([
  { action: '发布与群发', matched: false },
  { action: '发到手机', matched: undefined },
])('微信端改文或无可用基线时阻止 $action，展示当前微信稿并可重读', async ({ action, matched }) => {
  await open(undefined, synced, author)
  vi.mocked(api).mockResolvedValueOnce(synced).mockResolvedValueOnce({
    ...current, revision: 'wx-new', push_matched: matched, articles: [{ ...a, content: '<p>微信后台改文</p>' }, b],
  })
  await click(action)
  expect(document.body.textContent).not.toMatch(/下一步，确认发布|发送手机预览/)
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('微信后台改文')
  await click('重新读取微信稿')
  expect(document.body.textContent).toContain(action === '发到手机' ? '发送手机预览' : '下一步，确认发布')
  expect(writes()).toEqual([])
})

it('文章库按稳定 ID 直达第三篇',async()=>{
 await open('?draft_id=7&article_id=abc-13',{...draft,articles:[a,b,{...b,id:'abc-13',title:'丙'}]})
 expect(title().value).toBe('丙')
})
it('已被移除的文章不会误开头条',async()=>{
 await open('?draft_id=7&article_id=gone')
 expect(title()).toBeNull()
 expect(document.body.textContent).toContain('文章已移除')
})
