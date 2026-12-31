// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import { PublishDialog } from './PublishDialog'

vi.mock('../../lib/api', async importOriginal => ({ ...await importOriginal<typeof import('../../lib/api')>(), api: vi.fn() }))
const path = '/tenants/1/authorizers/wx/content'
const draft = { media_id: 'wechat', revision: 'rev', platform_changed: true, platform_revision: '9007199254740993', articles: [{ title: '稿件' }] }
let root: ReturnType<typeof createRoot>
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('matchMedia', () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }))
  const style = window.getComputedStyle
  vi.stubGlobal('getComputedStyle', (element: Element) => style(element))
  root = createRoot(document.createElement('div'))
})
afterEach(async () => {
  await act(async () => root.unmount())
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  vi.restoreAllMocks()
})
const click = async (label: string) => {
  const button = Array.from(document.querySelectorAll('button')).find(node => node.textContent?.replaceAll(' ', '') === label)
  expect(button).toBeDefined()
  await act(async () => button!.click())
}

it('版本差异确认取消后仍停留设置，明确同意后按微信版本提交仅发布', async () => {
  vi.mocked(api).mockResolvedValue({ id: '1' })
  const showRecords = vi.fn()
  await act(async () => root.render(<PublishDialog path={path} draft={draft}
    account={{ appid: 'wx', account_type: 1, nick_name: '订阅号', head_img: '', auth_status: 1 }}
    access={{ canManage: false, canPublish: true, canMass: false, canDelete: false, canSelect: false, service: false, canPreview: false }}
    onClose={vi.fn()} reload={vi.fn()} showRecords={showRecords} />))
  await click('下一步，确认发布')
  expect(document.body.textContent).toContain('仍要使用当前微信草稿吗？')
  expect(document.body.textContent).not.toContain('确认立即发布')
  await act(async () => document.querySelector<HTMLButtonElement>('.ant-popconfirm-buttons button')!.click())
  expect(api).not.toHaveBeenCalled()
  await click('下一步，确认发布')
  await click('使用微信草稿继续')
  expect(api).not.toHaveBeenCalled()
  await click('确认立即发布')
  expect(api).toHaveBeenCalledWith(path + '/publish-jobs', { method: 'POST', body: {
    media_id: 'wechat', revision: 'rev', confirmed_revision: draft.platform_revision, mode: 'publish',
  } })
  expect(showRecords).toHaveBeenCalledWith('1')
})

it('从粉丝名单进入时仅预估选择的人，确认后按固定名单群发并保留账号转载默认值', async () => {
  const ids = ['wx1', 'wx2']
  vi.mocked(api).mockImplementation(async url => url.endsWith('mass-settings') ? { speed: 3, allow_reprint: true } :
    url.endsWith('publish-audience') ? { count: 2, batches: 1 } : { id: '123' })
  await act(async () => root.render(<PublishDialog path={path} draft={{ ...draft, platform_changed: false }}
    account={{ appid: 'wx', account_type: 1, nick_name: '服务号', head_img: '', auth_status: 1 }}
    access={{ canManage: false, canPublish: true, canMass: true, canDelete: false, canSelect: true, service: true, canPreview: false }}
    initialIDs={ids} onClose={vi.fn()} reload={vi.fn()} showRecords={vi.fn()} />))
  await act(async () => new Promise(resolve => setTimeout(resolve, 300)))
  expect(document.body.textContent).toContain('已选 2 位粉丝')
  await click('下一步，确认群发')
  expect(document.body.textContent).toContain('固定名单')
  await click('确认立即群发')
  expect(api).toHaveBeenCalledWith(path + '/publish-jobs', { method: 'POST', body: {
    media_id: 'wechat', revision: 'rev', mode: 'mass', audience: { kind: 'openids', openids: ids }, allow_reprint: true,
  } })
})

it('全量人数尚未同步时明确说明面向全部粉丝', async () => {
  vi.mocked(api).mockImplementation(async url => url.endsWith('mass-settings') ? { speed: 1 } : { count: 0, batches: 1 })
  await act(async () => root.render(<PublishDialog path={path} draft={{ ...draft, platform_changed: false }}
    account={{ appid: 'wx', account_type: 1, nick_name: '服务号', head_img: '', auth_status: 1 }}
    access={{ canManage: false, canPublish: false, canMass: true, canDelete: false, canSelect: false, service: true, canPreview: false }}
    onClose={vi.fn()} reload={vi.fn()} showRecords={vi.fn()} />))
  await act(async () => new Promise(resolve => setTimeout(resolve, 300)))
  expect(document.body.textContent).toContain('仍将面向全部粉丝')
})

it('超期计划日不直接提交，确认时错过下一档后保留受众重新选时', async () => {
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-31T20:02:00+08:00'))
  const ids = ['wx1', 'wx2']
  vi.mocked(api).mockImplementation(async url => url.endsWith('mass-settings') ? { speed: 3 } :
    url.endsWith('publish-audience') ? { count: 2, batches: 1 } : { id: '123' })
  await act(async () => root.render(<PublishDialog path={path} planDate="2027-03-01" draft={{ ...draft, platform_changed: false }}
    account={{ appid: 'wx', account_type: 1, nick_name: '服务号', head_img: '', auth_status: 1 }}
    access={{ canManage: false, canPublish: true, canMass: true, canDelete: false, canSelect: true, service: true, canPreview: false }}
    initialIDs={ids} onClose={vi.fn()} reload={vi.fn()} showRecords={vi.fn()} />))
  await act(async () => new Promise(resolve => setTimeout(resolve, 300)))
  await click('今晚20:00')
  await click('下一步，确认群发')
  expect(document.body.textContent).toContain('最晚可选 2027-02-28 20:00')
  await click('下一档20:05')
  await click('下一步，确认群发')
  clock.mockReturnValue(Date.parse('2027-01-31T20:05:00+08:00'))
  await click('确认定时群发')
  expect(vi.mocked(api).mock.calls.some(([url]) => url.endsWith('/publish-jobs'))).toBe(false)
  expect(document.body.textContent).toContain('已选 2 位粉丝')
  await click('明早09:00')
  await click('下一步，确认群发')
  await click('确认定时群发')
  expect(api).toHaveBeenCalledWith(path + '/publish-jobs', { method: 'POST', body: {
    media_id: 'wechat', revision: 'rev', scheduled_at: '2027-02-01T09:00:00+08:00',
    mode: 'mass', audience: { kind: 'openids', openids: ids }, allow_reprint: false,
  } })
})

it('选中档位到期时同步禁用下一步', async () => {
  vi.useFakeTimers()
  try {
    vi.setSystemTime(new Date('2027-01-31T20:04:59+08:00'))
    await act(async () => root.render(<PublishDialog path={path} planDate="2027-01-31" draft={{ ...draft, platform_changed: false }}
      account={{ appid: 'wx', account_type: 1, nick_name: '订阅号', head_img: '', auth_status: 1 }}
      access={{ canManage: false, canPublish: true, canMass: false, canDelete: false, canSelect: false, service: false, canPreview: false }}
      onClose={vi.fn()} reload={vi.fn()} showRecords={vi.fn()} />))
    await click('下一档20:05')
    const next = () => [...document.querySelectorAll('button')].find(b => b.textContent === '下一步，确认发布')!
    expect(next().disabled).toBe(false)
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(next().disabled).toBe(true)
  } finally {
    vi.useRealTimers()
  }
})
