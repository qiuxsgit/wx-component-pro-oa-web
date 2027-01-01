// @vitest-environment jsdom
import { act, createRef } from 'react'
import { createRoot } from 'react-dom/client'
import type { Editor } from '@tiptap/react'
import { afterEach, expect, it, vi } from 'vitest'
import { contentPath } from '../../lib/officialContent'
import { hasUnsupportedBody } from './draftEditing'
import { RichText } from './RichText'

const table = '<table style="width: 100%; font-size: 14px"><tbody><tr>' +
  '<td style="border: 1px solid #dadfe2; text-align: left; width: 52%; background-color: #edf4f2">项目</td>' +
  '<td style="text-align: center; width: 24%">计划</td><td style="width: 24%">实际</td>' +
  '</tr><tr><td>开发</td><td>10</td><td>20</td></tr></tbody></table>'
const ending = '<blockquote><p>结语</p></blockquote>'
let dispose: () => void

async function open(html: string) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  dispose = () => { act(() => root.unmount()); host.remove() }
  let editor: Editor | null = null
  const onChange = vi.fn<(html: string) => void>()
  await act(async () => root.render(<RichText platform heading={null} path={contentPath('1', 'wx_a')} workspaceID="1"
    focused={createRef()} html={html} onEditor={value => { editor = value }} onChange={onChange} />))
  return { editor: editor as Editor | null, onChange }
}

afterEach(() => {
  dispose()
  vi.unstubAllGlobals()
})

it('平台稿可编辑单元格，保存后保留表格样式和前后文并可重新打开', async () => {
  const original = '<p>开头</p>' + table + ending
  const { editor, onChange } = await open(original)
  expect(editor?.isEditable).toBe(true)
  expect(onChange).not.toHaveBeenCalled()
  let pos = -1
  editor!.state.doc.descendants((node, start) => { if (node.text === '20') pos = start })
  act(() => { editor!.view.dispatch(editor!.state.tr.insertText('25', pos, pos + 2)) })
  const saved = onChange.mock.lastCall![0]
  const doc = new DOMParser().parseFromString(saved, 'text/html')
  expect(doc.body.textContent).toBe('开头项目计划实际开发1025结语')
  expect(doc.querySelectorAll('tr')).toHaveLength(2)
  expect(doc.querySelector('table')?.style.fontSize).toBe('14px')
  expect(doc.querySelector('table')?.style.width).toBe('100%')
  const cells = doc.querySelectorAll('td')
  expect(cells[0].style.borderWidth).toBe('1px')
  expect(cells[0].style.backgroundColor).toBe('rgb(237, 244, 242)')
  expect(cells[0].style.width).toBe('52%')
  expect(cells[1].style.textAlign).toBe('center')
  act(() => { editor!.commands.undo() })
  expect(onChange.mock.lastCall?.[0]).toBe(original)
  dispose()
  const reopened = await open(saved)
  expect(reopened.editor?.isEditable).toBe(true)
  expect(reopened.editor?.getHTML()).toBe(saved)
  expect(reopened.onChange).not.toHaveBeenCalled()
})

it.each([ending, table])('打开以引用或表格结束的草稿不会自动回写 %#', async html => {
  const { onChange } = await open(html)
  expect(onChange).not.toHaveBeenCalled()
})

it('无法编辑的排版只预览，不把编辑器转换后的正文写回草稿', async () => {
  expect(hasUnsupportedBody(table)).toBe(true)
  const { editor, onChange } = await open(table.replace('width: 52%', 'position: fixed') + ending)
  expect(editor).toBeNull()
  expect(onChange).not.toHaveBeenCalled()
})
