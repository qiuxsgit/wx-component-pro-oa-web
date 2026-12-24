// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { DraftLeaveGuard } from './DraftLeaveGuard'

afterEach(() => { vi.unstubAllGlobals() })

it('未保存时可取消站内跳转，确认后才允许后退', async () => {
  const { router, dispose } = await setup()
  try {
    await act(async () => router.navigate('/records'))
    expect(router.state.location.pathname).toBe('/editor')
    expect(document.body.textContent).toContain('放弃未保存的草稿修改')
    await click('继续编辑')
    expect(router.state.location.pathname).toBe('/editor')
    await act(async () => router.navigate(-1))
    expect(router.state.location.pathname).toBe('/editor')
    await click('放弃并离开')
    expect(router.state.location.pathname).toBe('/drafts')
  } finally { dispose() }
})

it.each(['保存', '关闭'])('%s后直接替换地址，无需再次确认', async action => {
  const { router, closing, dispose } = await setup()
  try {
    closing.current = action === '关闭'
    const path = closing.current ? '/drafts' : '/editor?draft_id=8'
    await act(async () => router.navigate(path, { replace: true, state: closing.current ? null : { fromSave: true } }))
    expect(router.state.location.pathname + router.state.location.search).toBe(path)
    expect(document.querySelector('[role=dialog]')).toBeNull()
  } finally { dispose() }
})

async function click(text: string) {
  const button = Array.from(document.querySelectorAll('button')).find(node => node.textContent?.replaceAll(' ', '') === text)
  await act(async () => button!.click())
}

async function setup() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const style = window.getComputedStyle
  vi.stubGlobal('getComputedStyle', (element: Element) => style(element))
  const closing = { current: false }
  const router = createMemoryRouter([
    { path: '/editor', element: <DraftLeaveGuard closing={closing} /> },
    { path: '*', element: <div /> },
  ], { initialEntries: ['/drafts', '/editor'] })
  const root = createRoot(document.createElement('div'))
  await act(async () => root.render(<RouterProvider router={router} />))
  return { router, closing, dispose() { act(() => root.unmount()); router.dispose() } }
}
