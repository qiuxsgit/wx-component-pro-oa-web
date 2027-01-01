// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { it, expect, vi, afterEach } from 'vitest'
import { api } from '../../lib/api'
import { AccountBoard } from './AccountBoard'

vi.mock('../../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api')>()),
  api: vi.fn(),
}))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})
it('只在当前号按列请求，交叉触底不会重复追加，卡片仅标题进入', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  const triggers = new Map<Element, () => void>()
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(
        private cb: IntersectionObserverCallback,
        private opts: IntersectionObserverInit,
      ) {}
      observe(el: Element) {
        triggers.set(this.opts.root as Element, () =>
          this.cb(
            [{ target: el, isIntersecting: true } as IntersectionObserverEntry],
            this as unknown as IntersectionObserver,
          ),
        )
      }
      disconnect() {}
    },
  )
  vi.mocked(api).mockImplementation(async (url) => {
    const p = new URL(url, 'http://local').searchParams
    if (p.get('lane') !== 'writing') return { items: [], total: 0 }
    const id = p.get('cursor') ? '2' : '1'
    return {
      items: [{ id, kind: 'draft', title: '文章' + id, count: 1, status: '', updated_at: '2026-12-31T00:00:00Z' }],
      total: 2,
      next_cursor: id === '1' ? 'more' : '',
    }
  })
  const host = document.createElement('div'),
    root = createRoot(host)
  try {
    await act(async () =>
      root.render(
        <AccountBoard
          path="/tenants/1/authorizers/a/content"
          workspace={{ tenant_id: '1', permissions: ['oa.content.manage'], name: 'test', status: 1, role: 'user' }}
          account={{ appid: 'a', account_type: 1, nick_name: '甲', head_img: '', auth_status: 1 }}
          revision={0}
          query=""
        />,
      ),
    )
    expect(api).toHaveBeenCalledTimes(4)
    const lane = host.querySelector('[data-lane="writing"] .board-scroll')!
    const next = triggers.get(lane)!
    await act(async () => {
      next()
      next()
    })
    expect(api).toHaveBeenCalledTimes(5)
    expect(vi.mocked(api).mock.calls.every(([url]) => url.startsWith('/tenants/1/authorizers/a/content/board?'))).toBe(
      true,
    )
    expect(lane.querySelectorAll('a[target="_blank"]')).toHaveLength(2)
    expect(lane.querySelector('.board-ticket')?.tagName).toBe('DIV')
    expect(lane.querySelector('a')?.getAttribute('href')).toContain('draft_id=1')
    vi.mocked(api).mockResolvedValue({ items: [], total: 0 })
    await act(async () =>
      root.render(
        <AccountBoard
          path="/tenants/1/authorizers/a/content"
          workspace={{ tenant_id: '1', permissions: ['oa.publish'], name: 'test', status: 1, role: 'user' }}
          account={{ appid: 'a', account_type: 1, nick_name: '甲', head_img: '', auth_status: 1 }}
          revision={0}
          query=""
        />,
      ),
    )
    expect(host.textContent).not.toContain('文章1')
    expect(host.querySelector('[data-lane="topics"]')).toBeNull()
  } finally {
    act(() => root.unmount())
  }
})

it('单列失败只重试当前列，刷新看板后忽略迟到响应', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const rootNode = document.createElement('div'),
    root = createRoot(rootNode)
  const render = (revision: number) =>
    root.render(
      <AccountBoard
        path="/tenants/1/authorizers/a/content"
        workspace={{ tenant_id: '1', permissions: ['oa.content.manage'], name: 'test', status: 1, role: 'user' }}
        account={{ appid: 'a', account_type: 1, nick_name: '甲', head_img: '', auth_status: 1 }}
        revision={revision}
        query=""
      />,
    )
  let respond!: (value: unknown) => void
  let attempts = 0
  vi.mocked(api).mockImplementation(async (url) => {
    if (!url.includes('lane=completed')) return { items: [], total: 0 }
    attempts++
    if (attempts === 1) throw Error('网络错误')
    if (attempts === 2)
      return new Promise((resolve) => {
        respond = resolve
      })
    return {
      items: [
        {
          id: '8',
          kind: 'job',
          title: '新任务',
          mode: 'mass',
          count: 1,
          status: 'succeeded',
          updated_at: '2026-12-31T00:00:00Z',
        },
      ],
      total: 1,
    }
  })
  try {
    await act(async () => render(1))
    const retry = rootNode.querySelector<HTMLButtonElement>('[data-lane="completed"] button')!
    expect(retry.textContent).toMatch(/重\s*试/)
    await act(async () => retry.click())
    expect(api).toHaveBeenCalledTimes(5)
    await act(async () => render(2))
    await act(async () => respond({ items: [{ id: '7', kind: 'job', title: '旧任务' }], total: 1 }))
    expect(rootNode.textContent).toContain('已群发')
    expect(rootNode.textContent).not.toContain('旧任务')
  } finally {
    act(() => root.unmount())
  }
})
