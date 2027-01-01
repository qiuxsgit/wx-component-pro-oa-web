// @vitest-environment jsdom
import { Editor } from '@tiptap/react'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import StarterKit from '@tiptap/starter-kit'
import { afterEach, expect, it } from 'vitest'
import { BlockAppearance } from './articleTypography'
import { changeTable, columnSizes, insertTable, resizePair, selectCells, tableAt, updateCells } from './articleTable'

const extensions = [StarterKit, Table, TableCell, TableRow, TableHeader, BlockAppearance]
let editor: Editor
afterEach(() => editor.destroy())

it('保持列宽总和，跨行列合并与拆分后不丢内容', () => {
  editor = new Editor({ extensions, content: '<table><tr><td style="width:52%">甲</td><td style="width:24%">乙</td><td style="width:24%">丙</td></tr><tr><td>丁</td><td>戊</td><td>己</td></tr></table><p>文末</p>' })
  const info = () => tableAt(editor.state, 0)
  const sizes = () => columnSizes(info().table)
  const start = sizes()
  expect(start).toEqual([52, 24, 24])
  changeTable(editor, info(), { widths: resizePair(start, 0, -10) })
  expect(sizes()).toEqual([42, 34, 24])
  expect(resizePair(start, 0, 100)[0]).toBeLessThan(76)
  selectCells(editor, info(), 0, 1, 1, 2)
  updateCells(editor, { background: '#ffeeaa', align: 'right', verticalAlign: 'bottom' })
  expect(editor.getHTML().match(/vertical-align: bottom/g)).toHaveLength(4)
  changeTable(editor, info(), 'merge')
  expect(editor.getHTML()).toContain('colspan="2"')
  expect(editor.getHTML()).toContain('rowspan="2"')
  expect(editor.state.doc.textContent).toContain('乙丙戊己')
  changeTable(editor, info(), 'split')
  expect(info().map.width).toBe(3)
  expect(editor.state.doc.textContent).toBe('甲乙丙丁戊己文末')
  changeTable(editor, info(), { col: 1 })
  expect(info().map.width).toBe(4)
  expect(sizes().reduce((a,b)=>a+b)).toBeCloseTo(100)
  editor.commands.undo()
  expect(info().map.width).toBe(3)
  expect(editor.state.doc.textContent).toBe('甲乙丙丁戊己文末')
})

it('插表后支持按边界添加和删除行列，锁定后不修改', () => {
  editor = new Editor({ extensions, content: '<p></p>' })
  insertTable(editor, 2, 3)
  const info = () => tableAt(editor.state, 0)
  expect(info().map.width).toBe(3)
  changeTable(editor, info(), { row: 1 })
  expect(info().map.height).toBe(3)
  selectCells(editor, info(), 1, 0, 1, 2)
  changeTable(editor, info(), 'deleteRow')
  expect(info().map.height).toBe(2)
  selectCells(editor, info(), 0, 1, 1, 1)
  changeTable(editor, info(), 'deleteColumn')
  expect(columnSizes(info().table)).toEqual([50, 50])
  editor.setEditable(false)
  const doc = editor.state.doc
  changeTable(editor, info(), 'deleteTable')
  updateCells(editor, { background: '#ffeeaa' })
  expect(editor.state.doc.eq(doc)).toBe(true)
})

it('首行跨列或首列跨行时，选择单列或单行不会扩大到相邻区域', () => {
  editor = new Editor({ extensions, content: '<table><tr><td colspan="2">标题</td><td>丙</td></tr>' +
    '<tr><td rowspan="2">甲</td><td>乙</td><td>丙</td></tr><tr><td>丁</td><td>戊</td></tr></table><p>末</p>' })
  const info = tableAt(editor.state, 0)
  expect(selectCells(editor, info, 0, 0, 2, 0)).toBe(false)
  expect(selectCells(editor, info, 1, 0, 1, 2)).toBe(false)
  expect(selectCells(editor, info, 0, 2, 2, 2)).toBe(true)
  changeTable(editor, info, 'deleteColumn')
  expect(editor.state.doc.textContent).toBe('标题甲乙丁末')
})

it('覆盖所有行的合并在保存重开和拆分后仍保留原列比例', () => {
  editor = new Editor({ extensions, content: '<table><tr><td style="width:52%">甲</td><td style="width:24%">乙</td><td style="width:24%">丙</td></tr><tr><td>丁</td><td>戊</td><td>己</td></tr></table><p>末</p>' })
  const info = () => tableAt(editor.state, 0)
  selectCells(editor, info(), 0, 0, 1, 1)
  changeTable(editor, info(), 'merge')
  editor.commands.setContent(editor.getHTML())
  expect(columnSizes(info().table)).toEqual([52,24,24])
  selectCells(editor, info(), 0, 0, 1, 1)
  changeTable(editor, info(), 'split')
  expect(columnSizes(info().table)).toEqual([52,24,24])
})

it('单行跨列时，列入口也不可扩大选择', () => {
  editor = new Editor({ extensions, content: '<table><tr><td colspan="2">横跨</td><td>丙</td></tr></table><p>末</p>' })
  expect(selectCells(editor, tableAt(editor.state, 0), 0, 0, 0, 0)).toBe(false)
})
