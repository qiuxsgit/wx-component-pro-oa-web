// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import type { PublishJob } from '../../lib/officialContent'
import { Publications } from './Publications'

vi.mock('../../lib/api', async importOriginal => ({ ...await importOriginal<typeof import('../../lib/api')>(), api: vi.fn() }))
const job: PublishJob = { id: '9007199254740993', media_id: 'wx', mode: 'mass', audience_label: '会员',
  status: 'paused', articles: [{ title: '标题', digest: '摘要' }, { title: '次篇', digest: '摘要' }], version: 9,
  submitted_at: '', batches: [
    { index: 1, planned: 10000, status: 'succeeded', msg_id: '999999999999999999' },
    { index: 2, planned: 18, status: 'paused', reason: '超出限额' },
  ],
}
const path = '/tenants/1/authorizers/wx/content'
let root: ReturnType<typeof createRoot>
afterEach(async () => {
  await act(async () => root.unmount())
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

async function open(data: PublishJob, canMass: boolean) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('matchMedia', () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }))
  const style = window.getComputedStyle
  vi.stubGlobal('getComputedStyle', (element: Element) => style(element))
  root = createRoot(document.createElement('div'))
  vi.mocked(api).mockImplementation(async url => url.includes('?') ? { items: [], total: 0 } : data)
  await act(async () => root.render(<Publications path={path} openJob={job.id} onCloseJob={vi.fn()}
    account={{ appid: 'wx', account_type: 1, nick_name: '测试号', head_img: '', auth_status: 1 }}
    publishedCapability={{ available: true }}
    access={{ canManage: false, canPublish: true, canMass, canDelete: true, canSelect: false, service: true, canPreview: false }} />))
}
const click = async (text: string) => {
  const button = Array.from(document.querySelectorAll('button')).find(b => b.textContent?.replaceAll(' ', '') === text)
  expect(button).toBeDefined()
  await act(async () => button!.click())
}

it('暂停详情展示真实批次与未返回人数，并发版本仅提交给恢复接口', async () => {
  await open(job, true)
  expect(document.body.textContent).toContain('超出限额')
  expect(document.body.textContent).toContain('999999999999999999')
  expect(document.querySelector('.oa-batches')?.textContent).toContain('未返回')
  await click('继续发送')
  expect(document.body.textContent).toContain('已完成的批次不会重复发送')
  await act(async () => Array.from(document.querySelectorAll<HTMLButtonElement>('.ant-modal-footer .ant-btn-primary')).at(-1)!.click())
  expect(api).toHaveBeenCalledWith(path + '/publish-jobs/' + job.id + '/action', { method: 'POST', body: { action: 'resume', version: 9 } })
})

it('只有发布权限不可恢复群发，部分成功可按原始篇序删除', async () => {
  await open({ ...job, status: 'partial', deleted_indexes: [1] }, false)
  expect(document.body.textContent).not.toContain('继续发送')
  await click('删除图文')
  expect(document.body.textContent).toContain('卡片')
  await click('删除此篇')
  expect(api).toHaveBeenCalledWith(path + '/publish-jobs/' + job.id + '/delete', { method: 'POST', body: { index: 2 } })
})

it('待执行状态已有实际提交时间时禁止取消、改期或手动抢发', async () => {
  await open({ ...job, status: 'pending', executed_at: '2026-12-22T01:00:00Z' }, true)
  expect(document.body.textContent).not.toMatch(/改 *期|取消定时|立即执行.*立即执行/)
})

it('删除不影响图文快照阅读', async () => {
  await open({ ...job, status: 'succeeded', deleted_indexes: [1], articles: [{ title: '快照', content: '历史原文', is_deleted: 1 }] }, true)
  expect(document.querySelector('.oa-phone-article')?.textContent).toContain('历史原文')
  expect(document.body.textContent).not.toContain('删除图文')
})

it('按回调汇总成功与失败人数，缺失项不当作零', async () => {
  await open({ ...job, status: 'succeeded', batches: [
    { index: 1, planned: 10000, status: 'succeeded', sent_count: 9500, error_count: 7 },
    { index: 2, planned: 18, status: 'succeeded', sent_count: 17 },
  ] }, false)
  expect(document.body.textContent).toContain('成功人数 9517')
  expect(document.body.textContent).toContain('失败人数 未返回')
})
