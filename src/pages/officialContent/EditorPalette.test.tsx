// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { Palette } from './EditorPalette'
import { recentColors } from './editorFormatting'

it('字体色板确认后才记历史，取消、仅改字号和无效色值不写入', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  const apply = vi.fn()
  const open = (key: number) => act(() => root.render(<Palette key={key} ink current="#abcdef" onApply={apply} />))
  const click = (selector: string) => act(() => host.querySelector<HTMLButtonElement>(selector)!.click())
  try {
    open(1)
    expect(host.querySelectorAll('.oa-color-grid button')).toHaveLength(48)
    click('[aria-label="#ffe99c"]')
    open(2)
    click('.oa-color-hex .ant-btn')
    expect(recentColors()).toEqual([])
    const input = host.querySelector('input')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '#z')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    click('.oa-color-hex .ant-btn')
    expect(recentColors()).toEqual([])
    expect(host.querySelector('[role=alert]')).toBeTruthy()
    click('[aria-label="#ffe99c"]')
    click('.oa-color-hex .ant-btn')
    expect(recentColors()).toEqual(['#ffe99c'])
    expect(apply.mock.lastCall).toEqual(['#ffe99c'])
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
