import { FormatPainterOutlined } from '@ant-design/icons'
import type { Editor } from '@tiptap/react'
import { Button } from 'antd'
import { useEffect, useState } from 'react'
import { applyFormat, captureFormat, type Format } from './editorFormatting'

export function useFormatPainter(editor: Editor | null, enabled: boolean) {
  const [brush, setBrush] = useState<{ format: Format; repeat: boolean }>()
  if (brush && !enabled) setBrush(undefined)
  useEffect(() => {
    if (!editor || !brush) return
    function stop() { setBrush(undefined) }
    const view = editor.view
    const source = brush
    const paint = () => {
      if (!editor.isDestroyed && editor.isEditable) applyFormat(editor, source.format)
      if (!source.repeat) stop()
    }
    let frame = 0
    function release(e: PointerEvent) {
      if (e.button !== 0) return
      frame = requestAnimationFrame(paint)
    }
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        stop()
      } else if (e.key === 'Enter' && view.hasFocus()) {
        e.preventDefault()
        paint()
      }
    }
    function outside(e: PointerEvent) {
      if (e.target instanceof Element && !e.target.closest('[aria-label="格式刷"]') && !view.dom.contains(e.target)) stop()
    }
    view.dom.addEventListener('pointerup', release)
    document.addEventListener('keydown', key, true)
    document.addEventListener('pointerdown', outside, true)
    return () => {
      cancelAnimationFrame(frame)
      view.dom.removeEventListener('pointerup', release)
      document.removeEventListener('keydown', key, true)
      document.removeEventListener('pointerdown', outside, true)
    }
  }, [editor, brush])
  const title = brush ? (brush.repeat ? '连续格式刷 · Esc 退出' : '格式刷 · Esc 退出') : '格式刷 · 双击连续使用'
  const painter = <Button aria-label="格式刷" disabled={!enabled} type="text" size="small" icon={<FormatPainterOutlined />}
    title={title} aria-pressed={!!brush} onMouseDown={e => e.preventDefault()} onClick={e => {
      if (!editor || !enabled) return
      const format = captureFormat(editor.state)
      const repeat = e.detail === 2
      setBrush(previous => previous && !repeat ? undefined : format && { format, repeat })
    }} />
  return { painter, painting: brush && (brush.repeat ? 'repeat' : 'once') }
}
