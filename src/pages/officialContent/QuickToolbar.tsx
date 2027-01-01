import { MoreOutlined, PlusOutlined } from '@ant-design/icons'
import type { Editor } from '@tiptap/react'
import { CellSelection } from '@tiptap/pm/tables'
import { TextSelection } from '@tiptap/pm/state'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { currentTable, selectedCells } from './articleTable'
import { CellAppearance, FillButton, FontButton } from './EditorPalette'
import { applyFormat, captureFormat } from './editorFormatting'
import { TableTools, ToolPopup } from './TableTools'

export function QuickToolbar({ editor, painter, heading, marks, link, clear, more }: {
  editor: Editor; painter: ReactNode; heading: ReactNode; marks: ReactNode; link: ReactNode; clear: ReactNode; more: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(false)
  const { selection } = editor.state
  const cell = !!currentTable(editor.state) && (selection.empty || selection instanceof CellSelection)
  const line = !cell && selection.empty
  useEffect(() => {
    const dom = editor.view.dom
    const inside = (event: Event) => event.target instanceof Element &&
      (dom.contains(event.target) || event.target.closest('.oa-quick,.oa-rich-toolbar,.oa-table-edges,.ant-popover,.ant-select-dropdown,.ant-dropdown'))
    function down(event: PointerEvent) {
      if (dom.contains(event.target as Node) || !inside(event)) setActive(false)
    }
    function up(event: PointerEvent) {
      if (dom.contains(event.target as Node)) setActive(true)
    }
    function key(event: KeyboardEvent) {
      if (!event.isComposing && /^(Arrow|Shift|Home|End|Tab)/.test(event.key)) setActive(true)
    }
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape') setActive(false)
    }
    function update() {
      if (editor.state.selection instanceof CellSelection) setActive(true)
    }
    function typing() { setActive(false) }
    document.addEventListener('pointerdown', down)
    document.addEventListener('pointerup', up)
    document.addEventListener('keydown', dismiss)
    dom.addEventListener('keyup', key)
    dom.addEventListener('beforeinput', typing)
    editor.on('selectionUpdate', update)
    return () => {
      document.removeEventListener('pointerdown', down)
      document.removeEventListener('pointerup', up)
      document.removeEventListener('keydown', dismiss)
      dom.removeEventListener('keyup', key)
      dom.removeEventListener('beforeinput', typing)
      editor.off('selectionUpdate', update)
    }
  }, [editor])

  useLayoutEffect(() => {
    const bar = ref.current
    if (!bar) return
    const root = bar.parentElement!
    const view = editor.view
    const place = () => {
      if (editor.isDestroyed || selection !== editor.state.selection) return
      const bounds = root.getBoundingClientRect()
      const width = bar.offsetWidth
      const height = bar.offsetHeight
      const sticky = root.querySelector('.oa-rich-toolbar')!.getBoundingClientRect().bottom
      let top: number, left: number, bottom: number
      if (cell) {
        const boxes = selectedCells(editor.state).map(c => (view.nodeDOM(c.pos) as HTMLElement).getBoundingClientRect())
        top = Math.min(...boxes.map(box => box.top))
        bottom = Math.max(...boxes.map(box => box.bottom))
        left = (Math.min(...boxes.map(box => box.left)) + Math.max(...boxes.map(box => box.right))) / 2
        if (currentTable(editor.state)?.top === 0) top -= 19
      } else {
        const caret = typeof Range.prototype.getClientRects === 'function' ? view.coordsAtPos(selection.head)
          : (view.nodeDOM(selection.$head.before()) as HTMLElement).getBoundingClientRect()
        top = caret.top
        bottom = caret.bottom
        left = caret.left
      }
      const below = top - height - 8 < sticky
      const y = below ? bottom + 8 : top - height - 8
      if (line) {
        // Keep the insert button clear of text on the adjacent line, including list items.
        const row = document.elementsFromPoint?.(left, y + height / 2)
          .find(el => view.dom.contains(el) && el.matches('p,li,pre,h1,h2,h3,h4,h5,h6'))
        if (row) {
          const range = document.createRange()
          range.selectNodeContents(row)
          for (const rect of range.getClientRects()) {
            if (rect.top < y + height && rect.bottom > y && rect.left < left + width / 2) {
              left = Math.max(left, rect.right + width / 2 + 4)
            }
          }
        }
      }
      bar.dataset.below = String(below)
      bar.style.visibility = bottom < sticky || top > window.innerHeight ? 'hidden' : ''
      const x = Math.min(bounds.width - width - 4, Math.max(4, left - bounds.left - width / 2))
      bar.style.left = x + 'px'
      bar.style.setProperty('--tip', Math.max(12, Math.min(width - 12, left - bounds.left - x)) + 'px')
      bar.style.top = y - bounds.top + 'px'
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(root)
    observer.observe(bar)
    document.addEventListener('scroll', place, true)
    return () => { observer.disconnect(); document.removeEventListener('scroll', place, true) }
  })

  if (!active || (!cell && (!(selection instanceof TextSelection) || !selection.$head.parent.isTextblock))) return null
  return <div className={'oa-quick' + (line ? ' oa-line-add' : '')} ref={ref} role="toolbar"
    aria-label={cell ? '单元格快捷操作' : line ? '段落快捷操作' : '文字快捷操作'}>
    {cell ? <TableTools editor={editor} quick>
      <CellAppearance editor={editor} /><FontButton editor={editor} cells />{painter}
    </TableTools> : <>
      {!line && <>{heading}{marks}
        <FontButton editor={editor} />
        <FillButton label="文字底色" current={captureFormat(editor.state, false)?.font.background}
          onApply={background => applyFormat(editor, { font: { background } }, false)} />
        {link}{painter}{clear}</>}
      <ToolPopup label={line ? '插入与段落工具' : '更多'} icon={line ? <PlusOutlined /> : <MoreOutlined />}>
        {() => <div className="oa-more-tools">{line && <div>{heading}{link}</div>}{more}</div>}
      </ToolPopup>
    </>}
  </div>
}
