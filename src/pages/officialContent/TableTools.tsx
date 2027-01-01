import { BorderlessTableOutlined, ColumnWidthOutlined, DeleteOutlined, DownOutlined, MergeCellsOutlined, PlusOutlined, SplitCellsOutlined, TableOutlined } from '@ant-design/icons'
import type { Editor } from '@tiptap/react'
import { CellSelection, findTable, mergeCells, splitCell } from '@tiptap/pm/tables'
import { Button, Modal, Popover } from 'antd'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { changeTable, columnSizes, currentTable, equalSizes, insertTable, resizePair, selectCells, tableAt, type TableInfo } from './articleTable'

export function ToolPopup({ label, icon, children, disabled, text }: {
  label: string; icon: ReactNode; disabled?: boolean; text?: string
  children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLButtonElement>(null)
  const [offset, setOffset] = useState(0)
  function toggle(next: boolean) {
    const el = anchor.current
    const bar = el?.closest('.oa-quick')?.getBoundingClientRect()
    if (next && el && bar) {
      const button = el.getBoundingClientRect()
      setOffset(bar.left < window.innerWidth - bar.right ? bar.right - button.right + 14 : bar.left - button.left - 14)
    }
    setOpen(next)
  }
  return <Popover open={open && !disabled} onOpenChange={toggle} trigger="click" placement={offset ? offset < 0 ? 'left' : 'right' : 'bottom'}
    align={offset ? { offset: [offset, 0] } : undefined} destroyOnHidden
    content={<div className="oa-editor-panel" onKeyDown={e => { if (e.key === 'Escape') setOpen(false) }}>
      {open && children(() => setOpen(false))}
    </div>}>
    <Button ref={anchor} size="small" type="text" aria-label={label} title={label} aria-expanded={open} disabled={disabled}
      onMouseDown={e => e.preventDefault()}>{icon}{text}{text && <DownOutlined />}</Button>
  </Popover>
}

function InsertGrid({ insert }: { insert: (r: number, c: number) => void }) {
  const [[rows, cols], set] = useState([0, 0])
  return <><strong>{rows ? rows + ' 行 × ' + cols + ' 列' : '插入表格'}</strong>
    <div className="oa-insert-grid">{Array.from({ length: 48 }, (_, i) => {
      const r = Math.floor(i / 8) + 1, c = i % 8 + 1
      return <button type="button" key={i} className={r <= rows && c <= cols ? 'on' : ''} aria-label={r + ' 行 ' + c + ' 列'}
        onMouseEnter={() => set([r, c])} onFocus={() => set([r, c])} onClick={() => insert(r, c)} />
    })}</div></>
}

export function InsertTable({ editor, disabled }: { editor: Editor; disabled?: boolean }) {
  return <ToolPopup label="插入表格" icon={<TableOutlined />} disabled={disabled || !!currentTable(editor.state)}>
    {close => <InsertGrid insert={(r, c) => { close(); insertTable(editor, r, c) }} />}
  </ToolPopup>
}

function Widths({ editor, info }: { editor: Editor; info: TableInfo }) {
  const widths = columnSizes(info.table)
  return <div className="oa-column-widths"><strong>列宽</strong>{widths.map((value, i) =>
    <label key={i}>第 {i + 1} 列<input type="range" min={1} max={99} step={1} value={value}
      disabled={widths.length === 1} onChange={event => {
        const last = i === widths.length - 1
        const delta = (Number(event.target.value) - value) * (last ? -1 : 1)
        changeTable(editor, info, { widths: resizePair(widths, last ? i - 1 : i, delta) })
      }} /><output>{value}%</output></label>)}</div>
}

export function TableTools({ editor, quick, disabled, children }: {
  editor: Editor; quick?: boolean; disabled?: boolean; children?: ReactNode
}) {
  const info = currentTable(editor.state)
  if (!info) return null
  const { map, left, right, top, bottom } = info
  const count = map.cellsInRect(info).length
  const selected = editor.state.selection instanceof CellSelection
  const action = (key: 'merge' | 'split' | 'deleteRow' | 'deleteColumn', icon: ReactNode, label: string) =>
    <Button size="small" type="text" disabled={disabled} danger={key.startsWith('delete')} title={label}
      aria-label={label} onMouseDown={e => e.preventDefault()} onClick={() => changeTable(editor, info, key)}>
      {icon}{(!quick || key.startsWith('delete')) && label}</Button>
  const shape = mergeCells(editor.state) ? action('merge', <MergeCellsOutlined />, '合并单元格')
    : splitCell(editor.state) ? action('split', <SplitCellsOutlined />, '拆分单元格') : null
  if (quick) return <>{shape}{children}
    {selected && right - left === map.width && bottom - top < map.height && action('deleteRow', <DeleteOutlined />, '删除行')}
    {selected && bottom - top === map.height && right - left < map.width && action('deleteColumn', <DeleteOutlined />, '删除列')}</>
  return <div className="oa-tool-row oa-presets oa-table-tools" role="group" aria-label="表格工具">
    <div><span><TableOutlined /> 表格</span></div>
    <div>{children}</div>
    {shape && <div>{shape}</div>}
    <div><ToolPopup label="列宽" text="列宽" icon={<ColumnWidthOutlined />} disabled={disabled}>
      {() => <Widths editor={editor} info={info} />}</ToolPopup>
      <Button size="small" type="text" disabled={disabled || map.width === 1} onMouseDown={e => e.preventDefault()}
        onClick={() => changeTable(editor, info, { widths: equalSizes(map.width) })}><BorderlessTableOutlined />均分列宽</Button>
    </div>
    <small>{count > 1 ? '已选 ' + count + ' 格' : map.height + ' 行 × ' + map.width + ' 列'}</small>
  </div>
}

type Grid = { info: TableInfo; x: number[]; y: number[]; top: number; left: number; width: number; height: number }
type Edge = { axis: 'row' | 'col'; index: number }

function geometry(editor: Editor, el: HTMLTableElement, root: HTMLElement): Grid | undefined {
  const found = findTable(editor.state.doc.resolve(editor.view.posAtDOM(el, 0)))
  if (!found) return
  const info = tableAt(editor.state, found.pos)
  const bounds = el.getBoundingClientRect(), parent = root.getBoundingClientRect()
  const y = Array.from(el.rows, row => row.getBoundingClientRect().top - bounds.top)
  y.push(bounds.height)
  const x = [0]
  const sizes = columnSizes(info.table)
  for (const width of sizes) x.push(x[x.length - 1] + width * bounds.width / 100)
  // Use rendered edges even when the browser gave an unstyled column more space.
  for (const offset of new Set(info.map.map)) {
    const col = info.map.colCount(offset)
    if (col > 0) x[col] = (editor.view.nodeDOM(info.tableStart + offset) as HTMLElement).getBoundingClientRect().left - bounds.left
  }
  return { info, x, y, top: bounds.top - parent.top, left: bounds.left - parent.left, width: bounds.width, height: bounds.height }
}

export function TableEdges({ editor }: { editor: Editor }) {
  const [grid, setGrid] = useState<Grid>()
  const [warning, setWarning] = useState('')
  const [edge, setEdge] = useState<Edge>()
  const [drag, setDrag] = useState<{ i: number; x: number; widths: number[] }>()
  const [modal, holder] = Modal.useModal()
  useEffect(() => {
    const root = editor.view.dom.closest<HTMLElement>('.oa-rich-editor')!
    let active: HTMLTableElement | null = null
    let cols = 0
    function clear() { active = null; setWarning(''); setEdge(undefined); setGrid(undefined) }
    function hover(e: PointerEvent) {
      if (e.buttons || !(e.target instanceof Element) || e.target.closest('.oa-table-edges')) return
      const table = e.target.closest<HTMLTableElement>('.tiptap table')
      if (!table) {
        if (active) {
          const r = active.getBoundingClientRect()
          if (e.clientY < r.top - 32 || e.clientY > r.bottom + 14 || e.clientX < r.left - 24 || e.clientX > r.right + 14) clear()
        }
        return
      }
      if (active !== table) {
        active = table
        const data = geometry(editor, table, root)
        cols = data?.info.map.width ?? 0
        setGrid(data)
      }
      const cell = e.target.closest<HTMLTableCellElement>('td,th')
      if (!cell) return
      const r = cell.getBoundingClientRect()
      const row = cell.parentElement as HTMLTableRowElement
      if (Math.abs(e.clientY - r.top) < 5) setEdge({ axis: 'row', index: row.rowIndex })
      else if (Math.abs(e.clientY - r.bottom) < 5) {
        setEdge({ axis: 'row', index: row.rowIndex + cell.rowSpan })
      } else if (Math.abs(e.clientX - table.getBoundingClientRect().left) < 5) setEdge({ axis: 'col', index: 0 })
      else if (Math.abs(e.clientX - table.getBoundingClientRect().right) < 5) setEdge({ axis: 'col', index: cols })
      else setEdge(undefined)
    }
    root.addEventListener('pointermove', hover)
    root.addEventListener('pointerleave', clear)
    editor.on('update', clear)
    window.addEventListener('resize', clear)
    return () => {
      root.removeEventListener('pointermove', hover)
      root.removeEventListener('pointerleave', clear)
      editor.off('update', clear)
      window.removeEventListener('resize', clear)
    }
  }, [editor])
  if (!grid) return holder
  const { info, x, y, width, height, top, left } = grid
  const { map } = info
  const remove = () => modal.confirm({ centered: true, title: '删除整个表格？',
    content: '将删除这张 ' + map.height + ' 行 × ' + map.width + ' 列的表格及其中的全部内容。',
    okText: '删除表格', okButtonProps: { danger: true }, cancelText: '取消',
    onOk: () => changeTable(editor, info, 'deleteTable') })
  const line = edge && (edge.axis === 'col' ? x[edge.index] : y[edge.index])
  return <>{holder}<div className="oa-table-edges" style={{ top, left, width, height }} onMouseDown={e => e.preventDefault()}>
    {warning && <span className="oa-table-warning" role="alert">{warning}</span>}
    <button className="oa-table-trash" type="button" title="删除整个表格" aria-label="删除整个表格" onClick={remove}><DeleteOutlined /></button>
    {(['row', 'col'] as const).map(axis => {
      const cols = axis === 'col', bounds = cols ? x : y
      return bounds.slice(0, -1).map((from, i) => {
        const center = (from + bounds[i + 1]) / 2
        const label = '选择第 ' + (i + 1) + (cols ? ' 列' : ' 行')
        return <button key={axis + i} className={'oa-table-grip ' + axis} type="button" title={label} aria-label={label}
          style={cols ? { left: center } : { top: center }} onClick={e => {
            const prev = e.shiftKey && currentTable(editor.state)
            const extend = prev && prev.table === info.table
            const start = extend ? cols ? prev.left : prev.top : i
            const ok = cols ? selectCells(editor, info, 0, start, map.height - 1, i)
              : selectCells(editor, info, start, 0, i, map.width - 1)
            setWarning(ok ? '' : '请先拆分跨越所选行或列的合并单元格')
          }}>•••</button>
      })
    })}
    {x.slice(1,-1).map((pos, i) => <div role="separator" aria-orientation="vertical" tabIndex={0}
      aria-label={'第 ' + (i + 1) + ' 列宽度'} className="oa-drag-col" key={i} style={{ left: pos }}
      onKeyDown={e => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          changeTable(editor, info, { widths: resizePair(columnSizes(info.table), i, e.key === 'ArrowLeft' ? -1 : 1) })
        }
      }}
      onPointerEnter={event => {
        const dy = event.clientY - event.currentTarget.getBoundingClientRect().top
        if (!y.some(boundary => Math.abs(dy - boundary) < 5)) setEdge({ axis: 'col', index: i + 1 })
      }}
      onPointerDown={e => {
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        setEdge(undefined)
        setDrag({ i, x: pos, widths: columnSizes(info.table) })
      }}
      onPointerMove={e => {
        if (!drag || drag.i !== i) return
        const delta = e.clientX - e.currentTarget.getBoundingClientRect().left - 5
        const base = columnSizes(info.table)
        const widths = resizePair(base, i, Math.round(delta * 100 / width))
        setDrag({ i, widths, x: pos + (widths[i] - base[i]) * width / 100 })
      }}
      onPointerCancel={() => setDrag(undefined)}
      onPointerUp={() => {
        if (drag && drag.x !== pos) changeTable(editor, info, { widths: drag.widths })
        setDrag(undefined)
      }} />)}
    {drag && <div className="oa-col-guide" style={{ left: drag.x }}><output>{drag.widths[drag.i]}% / {drag.widths[drag.i+1]}%</output></div>}
    {edge && line !== undefined && <div className={'oa-insert-edge ' + edge.axis} style={edge.axis === 'col' ? { left: line } : { top: line }}>
      <button type="button" aria-label={edge.axis === 'col' ? '在此插入一列' : '在此插入一行'}
        onClick={() => changeTable(editor, info, edge.axis === 'row' ? { row: edge.index } : { col: edge.index })}><PlusOutlined /></button>
    </div>}
  </div></>
}
