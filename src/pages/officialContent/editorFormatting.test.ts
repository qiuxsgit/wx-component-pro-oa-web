// @vitest-environment jsdom
import { Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { TableKit } from '@tiptap/extension-table'
import { expect, it } from 'vitest'
import { BlockAppearance, TextAppearance } from './articleTypography'
import { selectCells, tableAt } from './articleTable'
import { applyFormat, captureFormat, recentColors, rememberColor } from './editorFormatting'

it('只保留最近八色，重复置顶且空值不记录', () => {
  for (let i = 0; i <= 8; i++) rememberColor('#12345' + i)
  rememberColor('#123456')
  rememberColor('')
  expect(recentColors()).toEqual(['#123456', '#123458', '#123457', '#123455', '#123454', '#123453', '#123452', '#123451'])
})

it('划选格式刷保留目标链接、文本和撤销边界', () => {
  const editor = new Editor({ extensions: [StarterKit, BlockAppearance, TextAppearance],
    content: '<p><a href="https://a.cn"><strong>来源</strong></a></p><p><a href="https://b.cn">目标</a></p>' })
  editor.commands.setTextSelection({ from: 1, to: 3 })
  const format = captureFormat(editor.state)!
  editor.commands.setTextSelection({ from: 5, to: 7 })
  const previous = editor.state.doc
  applyFormat(editor, format)
  const marks = editor.state.doc.child(1).firstChild!.marks
  expect(marks.some(m => m.type.name === 'bold')).toBe(true)
  expect(marks.find(m => m.type.name === 'link')?.attrs.href).toBe('https://b.cn')
  expect(editor.state.doc.textContent).toBe('来源目标')
  editor.commands.undo()
  expect(editor.state.doc.eq(previous)).toBe(true)
  editor.destroy()
})

it('刷多格时保留宽度和内容，撤销还原', () => {
  const editor = new Editor({ extensions: [StarterKit, BlockAppearance, TextAppearance, TableKit],
    content: '<table><tr><td style="background-color:#ffeeaa;text-align:right;vertical-align:top"><b>甲</b></td><td style="width:20%">乙</td><td>丙</td></tr></table><p>末</p>' })
  const info = tableAt(editor.state, 0)
  selectCells(editor, info, 0, 0)
  const format = captureFormat(editor.state)!
  selectCells(editor, info, 0, 1, 0, 2)
  applyFormat(editor, format)
  const row = editor.state.doc.firstChild!.firstChild!
  expect(row.child(1).attrs).toMatchObject({ width: '20%', align: 'right', verticalAlign: 'top' })
  expect(row.child(2).attrs.background).toBe(row.child(0).attrs.background)
  expect(row.child(2).firstChild!.firstChild!.marks[0].type.name).toBe('bold')
  expect(row.textContent).toBe('甲乙丙')
  editor.commands.undo()
  expect(editor.state.doc.firstChild!.eq(info.table)).toBe(true)
  editor.destroy()
})

it('格内划选仅刷选中文字，不取首字样式也不修改整格', () => {
  const editor = new Editor({ extensions: [StarterKit, BlockAppearance, TextAppearance, TableKit],
    content: '<table><tr><td>甲<b>乙</b></td><td>丙丁</td></tr></table><p>末</p>' })
  const second = (col: number) => tableAt(editor.state, 0).map.map[col] + 4
  const select = (col: number) => editor.commands.setTextSelection({ from: second(col), to: second(col) + 1 })
  select(0)
  const format = captureFormat(editor.state)!
  expect(format.font.bold).toBe(true)
  select(1)
  applyFormat(editor, format)
  const target = editor.state.doc.firstChild!.firstChild!.child(1).firstChild!
  expect(target.child(0).text).toBe('丙')
  expect(target.child(1).marks[0].type.name).toBe('bold')
  editor.destroy()
})
