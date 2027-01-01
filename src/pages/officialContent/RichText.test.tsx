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

async function open(html: string, locked = false) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  dispose = () => { act(() => root.unmount()); host.remove() }
  let editor: Editor | null = null
  const onChange = vi.fn<(html: string) => void>()
  await act(async () => root.render(<RichText platform locked={locked} heading={null} path={contentPath('1', 'wx_a')} workspaceID="1"
    focused={createRef()} html={html} onEditor={value => { editor = value }} onChange={onChange} />))
  return { editor: editor as Editor | null, onChange }
}

afterEach(() => {
  dispose()
  vi.unstubAllGlobals()
})

function enter(editor: Editor, shiftKey = false) {
  editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey, bubbles: true, cancelable: true }))
}

it.each(['lead', 'blockquote', 'callout'])('%s 中 Shift+Enter 换行，Enter 恢复正文，保存后能重开', async preset => {
  const { editor, onChange } = await open(`<p data-oa-preset="${preset}">111</p>`)
  act(() => {
    editor!.commands.setTextSelection(4)
    for (const line of ['22', '32423']) {
      enter(editor!, true)
      editor!.commands.insertContent(line)
    }
    enter(editor!)
    editor!.commands.insertContent('正文')
  })
  const saved = onChange.mock.lastCall![0]
  expect(saved).toBe(`<p data-oa-preset="${preset}">111<br>22<br>32423</p><p>正文</p>`)
  dispose()
  const reopened = await open(saved)
  expect(reopened.editor!.getHTML()).toBe(saved)
  expect(reopened.onChange).not.toHaveBeenCalled()
})

it('引言中间按 Enter 保留前半段的样式，后半段切回普通正文', async () => {
  const { editor } = await open('<p data-oa-preset="lead" data-oa-accent="#247568" style="border-left: 4px solid #247568; padding: 13px 15px; background-color: #eef7f5">开头后文</p>')
  act(() => {
    editor!.commands.setTextSelection(3)
    enter(editor!)
  })
  expect(editor!.state.doc.firstChild?.attrs.preset).toBe('lead')
  expect(editor!.getHTML()).toContain('>开头</p><p>后文</p>')
})

it('空的引言按 Enter 直接恢复正文，不留下空色块', async () => {
  const { editor } = await open('<p data-oa-preset="lead"></p>')
  act(() => { enter(editor!) })
  expect(editor!.getHTML()).toBe('<p></p>')
})

it('代码块内 Tab 缩进四个空格，Shift+Tab 撤回本行缩进', async () => {
  const { editor } = await open('<pre><code class="language-java">main() {\n\n}</code></pre><p></p>')
  const tab = (shiftKey = false) => act(() => {
    editor!.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true }))
  })
  act(() => { editor!.commands.setTextSelection(10) })
  tab()
  expect(editor!.state.doc.firstChild?.textContent).toBe('main() {\n    \n}')
  tab(true)
  expect(editor!.state.doc.firstChild?.textContent).toBe('main() {\n\n}')
})

it('列表段落加号跟随光标上方，不占用左侧编号位置', async () => {
  const { editor } = await open('<ol><li><p>编号</p></li></ol><p></p>')
  const view = editor!.view
  const rect = new DOMRect(120, 100, 0, 20)
  vi.spyOn(view.dom.closest('.oa-rich-editor')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 600, 400))
  vi.spyOn(view.dom.querySelector('li p')!, 'getBoundingClientRect').mockReturnValue(rect)
  vi.spyOn(view, 'coordsAtPos').mockReturnValue(rect)
  act(() => { view.dom.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true })) })
  const bar = document.querySelector<HTMLElement>('[aria-label="段落快捷操作"]')!
  expect(bar.style.left).toBe('120px')
  expect(parseFloat(bar.style.top)).toBeLessThan(rect.top)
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

it('跨行列与垂直对齐可回读，未编辑不回写', async () => {
  const html = '<table><tr><th colspan="2" style="vertical-align: top">标题</th></tr>' +
    '<tr><td rowspan="2" style="vertical-align: bottom">甲</td><td>乙</td></tr><tr><td>丙</td></tr></table><p>末尾</p>'
  const { editor, onChange } = await open(html)
  expect(editor?.isEditable).toBe(true)
  expect(onChange).not.toHaveBeenCalled()
  act(() => { editor!.commands.insertContent('改') })
  const saved = onChange.mock.lastCall![0]
  const doc = new DOMParser().parseFromString(saved, 'text/html')
  expect(doc.querySelector<HTMLElement>('td[rowspan="2"]')?.style.verticalAlign).toBe('bottom')
  expect(doc.querySelector<HTMLElement>('th[colspan="2"]')?.style.verticalAlign).toBe('top')
  expect(hasUnsupportedBody(saved, true)).toBe(false)
  expect(hasUnsupportedBody(html.replace('top', 'fixed'), true)).toBe(true)
})

it('表格工具替换第二行，多选、合并与普通格的操作互斥', async () => {
  const { editor } = await open(table + ending)
  const toolbar = () => document.querySelector('[aria-label="表格工具"]')!
  expect(toolbar()).toBeTruthy()
  expect(toolbar().querySelector('[aria-label="合并单元格"]')).toBeNull()
  expect(toolbar().querySelector('[aria-label="拆分单元格"]')).toBeNull()
  const { selectCells, tableAt } = await import('./articleTable')
  act(() => selectCells(editor!, tableAt(editor!.state, 0), 0, 0, 0, 1))
  expect(toolbar().querySelector('[aria-label="拆分单元格"]')).toBeNull()
  act(() => toolbar().querySelector<HTMLButtonElement>('[aria-label="合并单元格"]')!.click())
  expect(toolbar().querySelector('[aria-label="合并单元格"]')).toBeNull()
  expect(toolbar().querySelector('[aria-label="拆分单元格"]')).toBeTruthy()
  expect(editor?.getHTML()).toContain('colspan="2"')
})

it('格式刷支持连续和退出，锁定状态不提供写入操作', async () => {
  const { editor } = await open('<p>内容</p>')
  const painter = document.querySelector<HTMLButtonElement>('[aria-label="正文格式"] [aria-label="格式刷"]')!
  expect(painter).toBeTruthy()
  act(() => { painter.click(); painter.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 })) })
  expect(painter.getAttribute('aria-pressed')).toBe('true')
  expect(painter.title).toContain('连续')
  act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
  expect(painter.getAttribute('aria-pressed')).toBe('false')
  expect(editor?.getText()).toBe('内容')
  dispose()
  await open('<p>锁定</p>', true)
  expect(document.querySelector<HTMLButtonElement>('[aria-label="格式刷"]')?.disabled).toBe(true)
  expect(document.querySelector<HTMLButtonElement>('[aria-label="插入表格"]')?.disabled).toBe(true)
})

it('选文、光标、单元格按场景显示浮条，取消后工具收起', async () => {
  const { editor } = await open('<p>文字选择</p>' + table + ending)
  const area = editor!.view.dom
  const refresh = async () => act(async () => { area.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true })) })
  act(() => { editor!.commands.setTextSelection({ from: 1, to: 3 }) })
  await refresh()
  expect(document.querySelector('[aria-label="文字快捷操作"] [aria-label="格式刷"]')).toBeTruthy()
  act(() => { editor!.commands.setTextSelection(2) })
  await refresh()
  expect(document.querySelector('[aria-label="插入与段落工具"]')).toBeTruthy()
  expect(document.querySelector('[aria-label="文字快捷操作"]')).toBeNull()
  act(() => { editor!.commands.setTextSelection(10) })
  await refresh()
  expect(document.querySelector('[aria-label="单元格快捷操作"] [aria-label="单元格字体"]')).toBeTruthy()
  act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
  expect(document.querySelector('[aria-label="单元格快捷操作"]')).toBeNull()
})

it('空表格不会被当成空正文丢弃', async () => {
  const { editor, onChange } = await open('')
  const { insertTable } = await import('./articleTable')
  act(() => insertTable(editor!, 3, 3))
  expect(onChange.mock.lastCall![0]).toContain('<table')
  expect(document.querySelector('[aria-label="表格工具"]')).toBeTruthy()
})

it('粘贴时只保留单元格上合法的行列跨度', async () => {
  const { editor } = await open('<p>文字</p>')
  const paste = editor!.view.props.transformPastedHTML!
  const html = paste.call(editor!.view.props, '<p rowspan="3">内容</p><table><tr><td rowspan="-1" colspan="2.5">甲</td><td rowspan="0" colspan="2000">乙</td><td colspan="2">丙</td></tr></table>', editor!.view)
  expect(html.match(/(?:row|col)span="[^"]*"/g)).toEqual(['colspan="2"'])
})
