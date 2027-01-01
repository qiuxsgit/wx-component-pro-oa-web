// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { it, expect, vi, afterEach, beforeEach } from 'vitest'
import { routes } from '../../router'
import { oaAPI, api, ApiError } from '../../lib/api'
import { canMove, cards, type Overview, type Job } from '../../lib/operations'
import '../../Workbench'

vi.mock('../../lib/api', async (original) => ({
  ...(await original<typeof import('../../lib/api')>()),
  oaAPI: vi.fn(),
  api: vi.fn(),
}))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
  vi.useRealTimers()
})
const data: Overview = {
  topics: [
    { id: '1', title: '日出', can_manage: true },
    { id: '2', title: '私人', can_manage: true },
  ],
  plans: [
    { id: '2', appid: 'a', draft_id: '5', topic_id: '1', version: '2', date: '2026-12-31' },
    { id: '3', appid: 'b', topic_id: '1', version: '1', date: '' },
  ],
  drafts: [
    {
      id: '5',
      appid: 'a',
      title: '路线',
      titles: ['路线'],
      count: 1,
      updated_at: '2026-12-30T00:00:00Z',
      locked: false,
      synced: true,
      job_id: '8',
    },
    {
      id: '6',
      appid: 'a',
      title: '旧稿',
      titles: ['旧稿'],
      count: 1,
      updated_at: '2026-12-30T00:00:00Z',
      locked: false,
      synced: false,
    },
  ],
  jobs: [],
}
const job: Job = {
  id: '8',
  appid: 'a',
  draft_id: '5',
  title: '路线',
  titles: ['路线'],
  count: 1,
  status: 'pending',
  scheduled_at: '2026-12-31T16:05:00Z',
  mode: 'publish',
  audience: '',
  submitted_at: '2026-12-30T00:00:00Z',
  version: 2,
  can_control: true,
}
it('同题按账号分列，任务覆盖计划，旧稿与私人选题保留一张', () => {
  const list = cards({ ...data, jobs: [job] })
  expect(list).toHaveLength(4)
  expect(list.find((x) => x.job)).toMatchObject({
    stage: '已定时',
    date: '2027-01-01',
    time: '00:05',
    topic: { id: '1' },
  })
  expect(list.find((x) => x.appid === 'b')?.stage).toBe('选题池')
  expect(list.find((x) => x.title === '旧稿')?.stage).toBe('创作中')
  expect(list.find((x) => x.title === '私人')?.appid).toBe('')
})
it.each(['unknown', 'partial', 'paused', 'failed'] as const)('%s 不计入成功', (status) => {
  expect(cards({ ...data, jobs: [{ ...job, status }] }).find((x) => x.job)?.stage).toBe('需要处理')
})
it.each([undefined, '9'])('失败后重新同步或再定时后取消，当前关联 %s 不被历史任务占用', (current) => {
  const list = cards({
    ...data,
    drafts: [{ ...data.drafts[0], job_id: current }],
    jobs: [
      { ...job, status: 'failed', can_control: false },
      ...(current ? [{ ...job, id: current, status: 'canceled' as const }] : []),
    ],
  })
  const active = list.find((c) => c.draft?.id === '5')!
  expect(active).toMatchObject({ stage: '创作中', date: '2026-12-31', topic: { id: '1' } })
  expect(canMove(active)).toBe(true)
  const history = list.filter((c) => c.job)
  expect(history).toHaveLength(1)
  expect(history[0]).toMatchObject({ stage: '需要处理', job: { id: '8' } })
  expect(history[0].draft).toBeUndefined()
  expect(history[0].plan).toBeUndefined()
})
it('续发批次不进定时月历，取消恢复计划', () => {
  expect(cards({ ...data, jobs: [{ ...job, executed_at: '2027-01-02T00:00:00Z' }] }).find((x) => x.job)?.stage).toBe(
    '处理中',
  )
  expect(cards({ ...data, jobs: [{ ...job, status: 'canceled' }] }).find((x) => x.draft?.id === '5')).toMatchObject({
    stage: '创作中',
    date: '2026-12-31',
  })
})
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
  }))
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 503 })))
})

it('无统计权限不发起统计，关闭月历还原焦点，重新聚焦核验 200 缩小权限立即清空旧稿', async () => {
  let restricted = false
  vi.mocked(oaAPI).mockImplementation(async (_, path, init) => {
    if (path === '/context')
      return {
        operator_id: '1',
        role: 'user',
        workspace_name: '测试',
        permissions: restricted ? [] : ['oa.content.manage'],
        accounts: restricted ? accounts.slice(1) : accounts,
      }
    if (init?.method === 'POST') throw new ApiError('保存选题失败', 409)
    return restricted ? new Promise(() => {}) : data
  })
  await board(async (host) => {
    expect(host.textContent).toContain('旧稿')
    expect(vi.mocked(oaAPI).mock.calls.some(([, path]) => path === '/performance')).toBe(false)
    const month = button('查看月历')
    await act(async () => {
      month.focus()
      month.click()
    })
    expect(document.querySelector('[role=dialog]')).toBeTruthy()
    await act(async () => document.querySelector<HTMLButtonElement>('.ant-modal-close')!.click())
    expect(document.activeElement).toBe(month)
    await act(async () => button('记选题').click())
    const input = document.querySelector<HTMLInputElement>('input[aria-label="选题标题"]')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '待保存')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => button('保存选题').click())
    expect(input.value).toBe('待保存')
    expect(document.body.textContent).toContain('保存选题失败')
    restricted = true
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
    expect(document.body.textContent).not.toContain('旧稿')
    expect(document.querySelector('[role=dialog]')).toBeNull()
  })
})

const accounts = [
  { appid: 'a', name: '甲' },
  { appid: 'b', name: '乙' },
]
const context = { operator_id: '1', role: 'user', workspace_name: '测试', permissions: ['oa.content.manage'], accounts }
const button = (title: string) =>
  [...document.querySelectorAll('button')].find((el) => el.textContent?.trim() === title)!
async function board(run: (host: HTMLDivElement) => Promise<void>, page = 'topics') {
  const router = createMemoryRouter(routes, { initialEntries: ['/tenants/42/workspace/' + page] })
  await vi.waitFor(() => expect(router.state.initialized).toBe(true))
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(async () => root.render(<RouterProvider router={router} />))
    await run(host)
  } finally {
    await act(async () => root.unmount())
    host.remove()
    router.dispose()
  }
}

it('抽屉按同题切号加载，撤回仅提交本人取消勾选的未开稿分配', async () => {
  let patch: unknown
  vi.mocked(oaAPI).mockImplementation(async (_, path, options) => {
    if (path === '/context') return context
    if (path === '/overview') return data
    if (options?.method === 'PATCH') patch = JSON.parse(String(options.body))
    return { title: '日出', id: '1', version: '8', notes: '笔记', plans: data.plans, links: [] }
  })
  vi.mocked(api).mockResolvedValue({ articles: [{ title: '路线' }] })
  await board(async (host) => {
    const card = host.querySelector<HTMLButtonElement>('[data-stage="选题池"] button.op-ticket')!
    await act(async () => {
      card.focus()
      card.click()
    })
    expect(document.querySelector('.op-detail')?.textContent).toContain('笔记')
    await act(async () => document.querySelector<HTMLButtonElement>('.op-detail .op-ticket')!.click())
    expect(document.querySelector('.op-detail h1')?.textContent).toBe('路线')
    expect(vi.mocked(api).mock.calls[0][0]).toBe('/tenants/42/authorizers/a/content/platform-drafts/5')
    await act(async () => button('编辑与分配').click())
    const checks = document.querySelectorAll<HTMLInputElement>('.op-form input[type=checkbox]')
    expect(checks[0].disabled).toBe(true)
    await act(async () => checks[1].click())
    await act(async () => button('保存选题').click())
    expect(patch).toMatchObject({ version: '8', plans: [{ id: '3', appid: 'b', withdraw: true }] })
    expect(document.activeElement).toBe(card)
  })
})

it('定时月历按北京时间排序并保留选中任务，二次确认取消提交原版本', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-30T00:00:00Z'))
  const jobs = [
    { ...job, id: '20', draft_id: undefined, appid: 'b', title: '第二组', scheduled_at: '2027-01-01T01:00:00Z' },
    job,
    { ...job, id: '21', draft_id: undefined, status: 'partial' },
  ]
  vi.mocked(oaAPI).mockImplementation(async (_, path) => (path === '/context' ? context : { ...data, jobs }))
  vi.mocked(api).mockResolvedValue({})
  await board(async () => {
    await act(async () => button('查看月历').click())
    const events = document.querySelectorAll<HTMLButtonElement>('.ant-modal .op-event')
    expect(events.length).toBe(2)
    expect(events[0].textContent).toContain('00:05')
    await act(async () => events[1].click())
    await act(async () => button('取消定时').click())
    expect(api).not.toHaveBeenCalled()
    await act(async () => button('确认取消').click())
    expect(api).toHaveBeenCalledWith('/tenants/42/authorizers/b/content/publish-jobs/20/action', {
      method: 'POST',
      body: { action: 'cancel', version: 2 },
    })
  })
})

it('从待排期用键盘为旧稿安排下月以后的计划日，沿用原稿 ID', async () => {
  let request: unknown
  vi.mocked(oaAPI).mockImplementation(async (_, path, options) => {
    if (path === '/context') return context
    if (path === '/plans/date') request = JSON.parse(String(options?.body))
    return data
  })
  await board(async (host) => {
    await act(async () => button('待排期 · 2').click())
    const old = [...host.querySelectorAll<HTMLButtonElement>('.op-review button')].find((b) =>
      b.textContent?.includes('旧稿'),
    )!
    await act(async () => {
      old.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    const input = document.querySelector<HTMLInputElement>('input[aria-label="计划日"]')!
    expect(input.type).toBe('text')
    await act(async () => input.focus())
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '2032-02-29')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
    await act(async () => button('保存计划').click())
    expect(request).toEqual({ draft_id: '6', appid: 'a', date: '2032-02-29', version: '0' })
    expect(api).not.toHaveBeenCalled()
  }, 'calendar')
})

it('编辑器创建任务后刷新当前工作空间卡片', async () => {
  let published = false
  vi.mocked(oaAPI).mockImplementation(async (_, path) =>
    path === '/context' ? context : { ...data, jobs: published ? [job] : [] },
  )
  const channels = new Map<string, BroadcastChannel>()
  vi.stubGlobal('BroadcastChannel', class {
    constructor(name: string) { channels.set(name, this as unknown as BroadcastChannel) }
    close() {}
  })
  await board(async (host) => {
    expect(host.querySelector('[data-stage="已定时"] button.op-ticket')).toBeNull()
    published = true
    const channel = channels.get('/tenants/42/authorizers/a/content')!
    await act(async () => channel.onmessage!(new MessageEvent('message', { data: 'drafts' })))
    expect(host.querySelector('[data-stage="已定时"] button.op-ticket')?.textContent).toContain('路线')
  })
})

it('历史微信版本发布成功，较新版原稿保留计划和继续写入口', async () => {
  vi.mocked(oaAPI).mockImplementation(async (_, path) => {
    if (path === '/context') return context
    if (path === '/overview') return {
      ...data,
      drafts: [{ ...data.drafts[0], job_id: undefined, title: '新版', synced: false }],
      jobs: [{ ...job, status: 'succeeded', title: '历史版本' }],
    }
    return { plans: [], links: [] }
  })
  vi.mocked(api).mockResolvedValue({ articles: [{ title: '新版' }] })
  await board(async (host) => {
    expect(host.querySelector('[data-stage="已完成"]')?.textContent).toContain('历史版本')
    const card = host.querySelector<HTMLButtonElement>('[data-stage="创作中"] button.op-ticket')!
    expect(card.textContent).toContain('新版')
    await act(async () => card.click())
    expect(document.body.textContent).toContain('计划日 · 2026-12-31')
    expect(document.body.textContent).toContain('继续写')
  })
})

it('看板和完成任务抽屉独立展示统计错误，重试后显示真实零值', async () => {
  let fail = true
  vi.mocked(oaAPI).mockImplementation(async (_, path) => {
    if (path === '/context') return { ...context, permissions: [...context.permissions, 'oa.analytics.view'] }
    if (path === '/overview') return { ...data, jobs: [{ ...job, status: 'succeeded', msg_data_id: '9' }] }
    if (path === '/performance') {
      if (fail) throw new ApiError('统计服务异常', 503)
      return [{ appid: 'a', msgid: '9_1', read_user: 0 }]
    }
    return { plans: [], links: [] }
  })
  vi.mocked(api).mockResolvedValue({ articles: [{ title: '路线' }] })
  await board(async (host) => {
    expect(host.textContent).toContain('统计服务异常')
    expect(host.textContent).not.toContain('阅读 待更新')
    await act(async () => host.querySelector<HTMLButtonElement>('[data-stage="已完成"] button.op-ticket')!.click())
    const detail = document.querySelector('.op-detail')!
    expect(detail.textContent).toContain('统计服务异常')
    fail = false
    const retry = [...detail.querySelectorAll('button')].find((b) => b.textContent?.replaceAll(' ', '') === '重试')!
    await act(async () => retry.click())
    expect(detail.textContent).toContain('阅读 0')
    expect(host.textContent).toContain('阅读 0')
    expect(host.textContent).not.toContain('统计服务异常')
  })
})
