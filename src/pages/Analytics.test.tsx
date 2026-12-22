// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { Analytics } from './Analytics'
import { Graph } from './AnalyticsGraph'
import { api } from '../lib/api'
import { deliveryTotals, summarize } from '../lib/analytics'

vi.mock('../lib/api', async (original) => ({ ...(await original<typeof import('../lib/api')>()), api: vi.fn() }))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

it('人数日均，篇数和留言求和，缺报不当作零', () => {
  const days = [
    { read_user: 2, send_page_count: 2 },
    { read_user: 4, send_page_count: 4 },
  ]
  expect(summarize(days, 'read_user')).toBe(3)
  expect(summarize(days, 'send_page_count')).toBe(6)
  expect(summarize(days, 'comment_count')).toBeUndefined()
  expect(summarize([...days, undefined], 'read_user')).toBeUndefined()
})

it('多批统计只合计微信回调给出的人数，过滤和失败分开', () => {
  const first = { total_count: 100, filter_count: 90, sent_count: 87, error_count: 3 }
  expect(deliveryTotals([first, first])).toEqual({ total_count: 200, filter_count: 180, sent_count: 174, error_count: 6 })
  expect(deliveryTotals([first, {}]).sent_count).toBeUndefined()
  expect(deliveryTotals([]).sent_count).toBeUndefined()
})

it('切换账号后清除已选分析页和统计内容', async () => {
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
  vi.mocked(api).mockImplementation(async (path) => ({
    end: '2026-02-07',
    days: { '2026-02-07': { read_user: 4 } },
    articles: [],
    mass: path.includes('/a/')
      ? [{ id: '11', date: '2026-02-07', title: '群发标题', target: '全部粉丝', batches: [{ index: 1 }] }]
      : [],
  }))
  const host = document.createElement('div')
  const root = createRoot(host)
  const render = (appid: string) =>
    act(async () =>
      root.render(
        <Analytics
          path={`/tenants/2/authorizers/${appid}/content`}
          workspace={{ tenant_id: '2', name: '测试', role: 'owner', permissions: ['oa.analytics.view'], status: 1 }}
          account={{ appid, account_type: 1, auth_status: 1, nick_name: '测试', head_img: '' }}
        />,
      ),
    )
  try {
    await render('a')
    expect(host.textContent).toContain('日均阅读人数')
    await act(async () =>
      Array.from(host.querySelectorAll('button'))
        .find((el) => el.textContent === '群发分析')!
        .click(),
    )
    expect(host.textContent).toContain('群发标题')
    expect(host.textContent).toContain('未返回')
    await render('b')
    expect(host.textContent).not.toContain('群发标题')
    expect(host.textContent).toContain('日均阅读人数')
  } finally {
    act(() => root.unmount())
  }
})

it('图表随容器重排，缺报断线，圆点和线宽不变', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  let resize: (width: number) => void
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(fn: (entries: { contentRect: { width: number; height: number } }[]) => void) {
        resize = (width) => fn([{ contentRect: { width, height: 200 } }])
      }
      observe() {}
      disconnect() {}
    },
  )
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    await act(async () =>
      root.render(<Graph values={[2, undefined, 4]} dates={['2026-02-01', '2026-02-02', '2026-02-03']} title="阅读人数" />),
    )
    const line = host.querySelector('path[stroke="var(--focus)"]')!
    expect(line.getAttribute('d')).not.toContain('L')
    const last = host.querySelectorAll('circle')[1]
    act(() => resize(700))
    expect(last.getAttribute('cx')).toBe('676')
    act(() => resize(900))
    expect(last.getAttribute('cx')).toBe('876')
    expect(last.getAttribute('r')).toBe('3.4')
    expect(line.getAttribute('stroke-width')).toBe('2.6')
  } finally {
    act(() => root.unmount())
  }
})
