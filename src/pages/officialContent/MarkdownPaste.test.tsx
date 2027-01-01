// @vitest-environment jsdom
import { Editor } from '@tiptap/react'
import { AllSelection } from '@tiptap/pm/state'
import StarterKit from '@tiptap/starter-kit'
import { act, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useMarkdownPaste } from './MarkdownPaste'

let editor: Editor
let host: HTMLElement
let root: ReturnType<typeof createRoot>
let handle: ReturnType<typeof useMarkdownPaste>['handlePaste']
function Dialog({ current }: { current: Editor }) {
  const paste = useMarkdownPaste()
  useEffect(() => { handle = paste.handlePaste }, [paste.handlePaste])
  return paste.dialog(current)
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  editor = new Editor({ extensions: [StarterKit], content: '<p>甲乙丙</p>', editorProps: { handleScrollToSelection: () => true } })
  document.body.appendChild(editor.view.dom)
  editor.commands.setTextSelection({ from: 2, to: 3 })
  act(() => root.render(<Dialog current={editor} />))
})
afterEach(() => {
  act(() => root.unmount())
  editor.destroy()
  host.remove()
  vi.unstubAllGlobals()
})
function paste(text: string, html = '', files: File[] = []) {
  const event = { clipboardData: { getData: (type: string) => type === 'text/plain' ? text : html, files } } as unknown as ClipboardEvent
  let handled = false
  act(() => { handled = handle(editor.view, event) })
  return handled
}
function click(label: string) {
  const target = [...document.querySelectorAll<HTMLElement>('button,[role=tab]')].find(el => el.textContent === label)
  expect(target).toBeTruthy()
  act(() => target!.click())
}
it('先预览并可看原文，按原选区替换且一步撤销', () => {
  editor.commands.insertContent('乙')
  editor.commands.setTextSelection({ from: 2, to: 3 })
  expect(paste('**加粗**')).toBe(true)
  expect(document.querySelector('.oa-markdown-pane strong')?.textContent).toBe('加粗')
  click('原文')
  expect(document.querySelector('.oa-markdown-source')?.textContent).toBe('**加粗**')
  expect(editor.getText()).toBe('甲乙丙')
  editor.commands.setTextSelection(1)
  click('转换为文章')
  expect(editor.getHTML()).toBe('<p>甲<strong>加粗</strong>丙</p>')
  expect(editor.commands.undo()).toBe(true)
  expect(editor.getHTML()).toBe('<p>甲乙丙</p>')
  expect(editor.state.selection.toJSON()).toMatchObject({ anchor: 2, head: 3 })
})
it('保留原文可往返空行、缩进、标记和尖括号', () => {
  const raw = '# 标题\n\n    **<tag>**\n\t内容\n \t  混合缩进\n'
  paste(raw)
  click('保留原文')
  const saved = editor.getHTML()
  const reopened = new Editor({ extensions: [StarterKit], content: saved })
  try {
    expect(reopened.state.doc.content.content.map(node => node.textContent)).toEqual([
      '甲# 标题', '', '\u00a0'.repeat(4) + '**<tag>**', '\u00a0'.repeat(4) + '内容', '\u00a0'.repeat(7) + '混合缩进', '丙',
    ])
  } finally { reopened.destroy() }
  expect(editor.commands.undo()).toBe(true)
  expect(editor.getText()).toBe('甲乙丙')
})
it('关闭后恢复焦点，重开默认预览', async () => {
  paste('# 标题')
  click('原文')
  const close = document.querySelector<HTMLButtonElement>('.ant-modal-close')!
  act(() => close.click())
  await vi.waitFor(() => expect(editor.view.hasFocus()).toBe(true))
  expect(editor.getText()).toBe('甲乙丙')
  paste('# 新标题')
  expect(document.querySelector('[role=tab][aria-selected=true]')?.textContent).toBe('转换预览')
  click('转换为文章')
  expect(editor.getHTML()).toContain('<h1>新标题</h1>')
})
it.each(['locked', 'changed', 'switched'])('失效目标禁止写入 %s', mode => {
  paste('# 标题')
  const other = new Editor({ extensions: [StarterKit], content: '<p>其他</p>' })
  try {
    if (mode === 'locked') editor.setEditable(false)
    if (mode === 'changed') editor.commands.insertContent('新')
    if (mode === 'switched') act(() => root.render(<Dialog current={other} />))
    act(() => document.querySelector<HTMLButtonElement>('.ant-modal-footer .ant-btn-primary')?.click())
    expect(editor.getHTML()).not.toContain('标题')
    expect(other.getText()).toBe('其他')
  } finally { other.destroy() }
})
it('普通文本、文件、文章结构和代码内粘贴沿用原路径', () => {
  expect(paste('普通正文')).toBe(false)
  expect(paste('# 标题', '', [new File([], 'a.jpg')])).toBe(false)
  for (const html of ['<p data-pm-slice="0 0 []"># 标题</p>', '<mp-common-profile></mp-common-profile>', '<img>', '<table></table>']) {
    expect(paste('# 标题', html)).toBe(false)
  }
  editor.commands.setCodeBlock()
  expect(paste('# 标题')).toBe(false)
  editor.setEditable(false)
  expect(paste('# 标题')).toBe(false)
})
it('Esc 放弃粘贴并恢复编辑器焦点', async () => {
  paste('# 放弃')
  act(() => {
    document.querySelector('[role=dialog]')!.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true,
    }))
  })
  expect(document.querySelector('[role=dialog]')).toBeNull()
  expect(editor.getText()).toBe('甲乙丙')
  await vi.waitFor(() => expect(editor.view.hasFocus()).toBe(true))
})

it('全选正文后可转换粘贴', () => {
  editor.view.dispatch(editor.state.tr.setSelection(new AllSelection(editor.state.doc)))
  expect(paste('# 新文章')).toBe(true)
  click('转换为文章')
  expect(editor.getHTML()).toContain('<h1>新文章</h1>')
  expect(editor.getText()).not.toContain('甲')
})
