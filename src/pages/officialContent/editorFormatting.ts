import type { Editor } from '@tiptap/react'
import { CellSelection } from '@tiptap/pm/tables'
import { closeHistory } from '@tiptap/pm/history'
import type { Attrs, Mark } from '@tiptap/pm/model'
import type { EditorState } from '@tiptap/pm/state'
import { blockKeys, type ArticleAppearance } from './articleTypography'
import { selectedCells } from './articleTable'

const recentKey = 'oa.editor.recent-colors.v1'
const hex = /^#[\da-f]{6}$/i
export function recentColors(): string[] {
  try {
    const colors: string[] = JSON.parse(localStorage.getItem(recentKey) || '[]')
    return colors.filter(c => typeof c === 'string' && hex.test(c)).slice(0, 8)
  } catch { return [] }
}

export function rememberColor(value: string) {
  const color = value.toLowerCase()
  if (!hex.test(color)) return
  const colors = [color, ...recentColors().filter(c => c !== color)].slice(0, 8)
  try { localStorage.setItem(recentKey, JSON.stringify(colors)) } catch { /* Private browsing may block storage. */ }
}

const flags = ['bold', 'italic', 'underline'] as const
const letters = ['fontSize', 'fontFamily', 'color', 'background'] as const
export type FontStyle = ArticleAppearance & Partial<Record<typeof flags[number], boolean>>
export type Format = { font: FontStyle; block?: Attrs; cell?: Attrs }

export function captureFormat(state: EditorState, cells = state.selection.empty || state.selection instanceof CellSelection): Format | undefined {
  const { $from, from, empty } = state.selection
  const first = cells && selectedCells(state)[0]
  const block = first ? first.node.firstChild : $from.parent
  if (!block?.isTextblock) return
  const text = first ? block.firstChild : empty ? null : state.doc.nodeAt(from)
  const marks = text?.marks ?? state.storedMarks ?? $from.marks()
  const span = marks.find(m => m.type.name === 'oaTextAppearance')?.attrs
  const attrs = first ? first.node.attrs : {}
  const font: FontStyle = {}
  for (const name of flags) font[name] = marks.some(m => m.type.name === name)
  for (const key of letters) font[key] = span?.[key] ?? block.attrs[key] ?? attrs[key] ?? null
  if (first) {
    delete font.background
    return { font, cell: { align: attrs.align, verticalAlign: attrs.verticalAlign, background: attrs.background } }
  }
  const paragraph = Object.fromEntries([...blockKeys, 'preset', 'accent', 'textAlign'].map(key => [key, block.attrs[key]]))
  return { font, block: paragraph }
}

export function applyFormat(editor: Editor, format: Format, cells = editor.state.selection.empty || editor.state.selection instanceof CellSelection) {
  if (!editor.isEditable) return
  const { state } = editor
  const { selection, schema, tr } = state
  const targets = cells ? selectedCells(state) : []
  const { font, cell, block } = format
  const whole = targets.length > 0 || selection.empty
  const text = Object.fromEntries(letters.filter(k => k in font).map(k => [k, font[k]]))
  const style = schema.marks.oaTextAppearance
  const formatMarks = (marks: readonly Mark[]) => {
    for (const name of flags) {
      if (font[name] === undefined) continue
      const mark = schema.marks[name]
      marks = font[name] ? mark.create().addToSet(marks) : mark.removeFromSet(marks)
    }
    if (Object.keys(text).length) {
      const attrs = { ...style.isInSet(marks)?.attrs, ...text }
      marks = Object.values(attrs).some(Boolean) ? style.create(attrs).addToSet(marks) : style.removeFromSet(marks)
    }
    return marks
  }
  const ranges = targets.length ? targets.map(({ pos, node }) => {
    const attrs = { ...node.attrs, ...cell }
    for (const k of ['fontSize', 'fontFamily', 'color'] as const) if (k in font) attrs[k] = font[k]
    if (!node.hasMarkup(node.type, attrs)) tr.setNodeMarkup(pos, null, attrs)
    return { from: pos + 1, to: pos + node.nodeSize - 1 }
  }) : [selection.empty && selection.$from.parent.isTextblock ?
    { from: selection.$from.start(), to: selection.$from.end() } : selection]
  for (const { from, to } of ranges) {
    state.doc.nodesBetween(from, to, (node, pos) => {
      if (whole && (node.type.name === 'paragraph' || node.type.name === 'heading')) {
        const attrs = { ...node.attrs }
        if (!targets.length) Object.assign(attrs, block ?? text)
        if (cell) attrs.textAlign = null
        if (!node.hasMarkup(node.type, attrs)) tr.setNodeMarkup(pos, null, attrs)
      }
      if (!node.isText || node.marks.some(m => m.type.name === 'code')) return
      const start = Math.max(from, pos), end = Math.min(to, pos + node.nodeSize)
      const next = formatMarks(node.marks)
      for (const mark of node.marks) if (!mark.isInSet(next)) tr.removeMark(start, end, mark)
      for (const mark of next) if (!mark.isInSet(node.marks)) tr.addMark(start, end, mark)
    })
  }
  if (selection.empty && selection.$from.parent.isTextblock) tr.setStoredMarks(formatMarks(state.storedMarks ?? selection.$from.marks()))
  if (tr.docChanged || tr.storedMarksSet) editor.view.dispatch(closeHistory(tr))
  editor.view.focus()
}
