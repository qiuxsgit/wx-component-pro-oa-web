import type { Editor } from '@tiptap/react'
import { closeHistory } from '@tiptap/pm/history'
import type { Attrs, Node } from '@tiptap/pm/model'
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'
import { addColumn, addRow, CellSelection, deleteColumn, deleteRow, isInTable, mergeCells, selectedRect, splitCell, TableMap } from '@tiptap/pm/tables'

export function tableAt(state: EditorState, pos: number) {
  const table = state.doc.nodeAt(pos)!
  const map = TableMap.get(table)
  return { table, map, tableStart: pos + 1, left: 0, top: 0, right: map.width, bottom: map.height }
}
export type TableInfo = ReturnType<typeof tableAt>

export function currentTable(state: EditorState) {
  return isInTable(state) ? selectedRect(state) : null
}

const round = (value: number) => Math.round(value * 100) / 100
function normalize(widths: number[]) {
  const total = widths.reduce((a, b) => a + b, 0)
  let used = 0
  return widths.map(width => {
    const from = round(used * 100 / total)
    used += width
    return round(round(used * 100 / total) - from)
  })
}

export function equalSizes(count: number) {
  return normalize(Array<number>(count).fill(1))
}

export function columnSizes(table: Node) {
  const map = TableMap.get(table)
  const widths = Array<number>(map.width).fill(0)
  for (const pos of new Set(map.map)) {
    const cell = table.nodeAt(pos)!
    const col = map.colCount(pos)
    if (cell.attrs.colspan === 1 && cell.attrs.width) widths[col] = parseFloat(cell.attrs.width)
    if (cell.attrs.parts) {
      const parts = cell.attrs.parts.split(',').map(Number)
      if (parts.length === cell.attrs.colspan) widths.splice(col, parts.length, ...parts)
    }
  }
  const spare = 100 - widths.reduce((a, b) => a + b, 0)
  const missing = widths.filter(w => !w).length
  return normalize(widths.map(w => w || (spare > 0 ? spare / missing : 100 / map.width)))
}

export function resizePair(widths: number[], index: number, delta: number) {
  const pair = widths[index] + widths[index + 1]
  const min = Math.min(8, pair / 3)
  const left = Math.max(min, Math.min(pair - min, widths[index] + delta))
  const next = widths.slice()
  next.splice(index, 2, round(left), round(pair - left))
  return next
}

export function selectCells(editor: Editor, info: TableInfo, top: number, left: number, bottom = top, right = left) {
  const { tableStart, map } = info
  const pos = (row: number, col: number) => tableStart + map.map[row * map.width + col]
  // Endpoint spans can silently expand an intended column or row into its neighbour.
  const anchor = pos(top, left), head = pos(bottom, right)
  const bounds = map.rectBetween(anchor - tableStart, head - tableStart)
  if (bounds.left < Math.min(left, right) || bounds.right > Math.max(left, right) + 1 ||
    bounds.top < Math.min(top, bottom) || bounds.bottom > Math.max(top, bottom) + 1) return false
  editor.view.dispatch(editor.state.tr.setSelection(CellSelection.create(editor.state.doc, anchor, head)))
  editor.view.focus()
  return true
}

export function insertTable(editor: Editor, rows: number, cols: number) {
  if (!editor.isEditable) return
  const { schema, tr } = editor.state
  const widths = equalSizes(cols)
  const content = Array.from({ length: rows }, (_, i) =>
    schema.node('tableRow', null, widths.map(width => schema.node('tableCell', {
      width: width + '%', border: '1px solid #dadfe2', background: i === 0 ? '#edf4f2' : null,
    }, schema.node('paragraph')))))
  const node = schema.node('table', { width: '100%', fontSize: '14px' }, content)
  tr.replaceSelectionWith(node)
  const from = tr.selection.from
  tr.doc.descendants((item, pos) => {
    if (item === node) tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1)))
    return pos < from && item !== node
  })
  editor.view.dispatch(closeHistory(tr))
  editor.view.focus()
}

export function selectedCells(state: EditorState) {
  const info = currentTable(state)
  if (!info) return []
  return info.map.cellsInRect(info).map(offset => ({
    pos: info.tableStart + offset, node: info.table.nodeAt(offset)!,
  }))
}

export function updateCells(editor: Editor, patch: Attrs) {
  if (!editor.isEditable) return
  const tr = editor.state.tr
  for (const { pos, node } of selectedCells(editor.state)) {
    tr.setNodeMarkup(pos, null, { ...node.attrs, ...patch })
    if (patch.align) node.descendants((child, offset) => {
      if (child.attrs.textAlign) tr.setNodeMarkup(pos + 1 + offset, null, { ...child.attrs, textAlign: null })
    })
  }
  if (tr.docChanged) editor.view.dispatch(closeHistory(tr))
  editor.view.focus()
}

type TableAction = 'merge' | 'split' | 'deleteColumn' | 'deleteRow' | 'deleteTable' |
  { row: number } | { col: number } | { widths: number[] }

export function changeTable(editor: Editor, info: TableInfo, action: TableAction) {
  const { state, view } = editor
  const { tableStart, table, map } = info
  if (!editor.isEditable || state.doc.nodeAt(tableStart - 1) !== table) return
  if (action === 'deleteTable') {
    view.dispatch(closeHistory(state.tr.delete(tableStart - 1, tableStart - 1 + table.nodeSize)))
    view.focus()
    return
  }
  let sizes = columnSizes(table)
  const commit = (tr: Transaction) => {
    const next = tr.doc.nodeAt(tableStart - 1)!
    const grid = TableMap.get(next)
    for (const offset of new Set(grid.map)) {
      const cell = next.nodeAt(offset)!
      const col = grid.colCount(offset)
      const columns = sizes.slice(col, col + cell.attrs.colspan)
      const width = round(columns.reduce((a, b) => a + b, 0)) + '%'
      const parts = columns.length > 1 ? columns.join(',') : null
      if (cell.attrs.width !== width || cell.attrs.colwidth || cell.attrs.parts !== parts) {
        tr.setNodeMarkup(tableStart + offset, null, { ...cell.attrs, width, parts, colwidth: null, border: cell.attrs.border || table.firstChild?.firstChild?.attrs.border || null })
      }
    }
    view.dispatch(closeHistory(tr))
    view.focus()
  }
  if (typeof action !== 'string') {
    const tr = state.tr
    if ('widths' in action) sizes = action.widths
    if ('row' in action) addRow(tr, info, action.row)
    if ('col' in action) {
      sizes.splice(action.col, 0, 100 / map.width)
      sizes = normalize(sizes)
      addColumn(tr, info, action.col)
    }
    commit(tr)
    return
  }
  const sel = selectedRect(state)
  if (action === 'merge') mergeCells(state, commit)
  if (action === 'deleteColumn' && sel.right - sel.left < map.width) {
    sizes.splice(sel.left, sel.right - sel.left)
    sizes = normalize(sizes)
    deleteColumn(state, commit)
  }
  if (action === 'deleteRow' && sel.bottom - sel.top < map.height) deleteRow(state, commit)
  if (action === 'split') {
    const first = table.nodeAt(map.map[sel.top * map.width + sel.left])!
    splitCell(state, tr => {
      // Distribute one paragraph per cell when reversing a simple merge.
      const cols = sel.right - sel.left
      if (first.childCount === cols * (sel.bottom - sel.top)) {
        const next = tr.doc.nodeAt(tableStart - 1)!
        const grid = TableMap.get(next)
        for (let i = first.childCount - 1; i >= 0; i--) {
          const offset = grid.map[(sel.top + Math.floor(i / cols)) * grid.width + sel.left + i % cols]
          tr.replaceWith(tableStart + offset + 1, tableStart + offset + next.nodeAt(offset)!.nodeSize - 1, first.child(i))
        }
      }
      commit(tr)
    })
  }
}
