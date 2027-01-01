import { FileMarkdownOutlined } from '@ant-design/icons'
import type { Editor } from '@tiptap/react'
import { closeHistory } from '@tiptap/pm/history'
import { DOMParser as SchemaParser, Fragment, Slice, type Node, type Schema } from '@tiptap/pm/model'
import { AllSelection, TextSelection, type Selection } from '@tiptap/pm/state'
import { isInTable } from '@tiptap/pm/tables'
import type { EditorView } from '@tiptap/pm/view'
import { Button, Modal, Tabs } from 'antd'
import { useState } from 'react'
import { cardSelector } from '../../lib/articleCards'
import { highlightArticle } from './articleHighlight'
import { markdownArticle } from './articleMarkdown'

interface PendingPaste {
  view: EditorView
  doc: Node
  selection: Selection
  source: string
  html: string
}

function plainSlice(source: string, schema: Schema) {
  const blocks = source.split(/\r\n?|\n/).map(line => {
    // HTML paragraphs collapse boundary spaces and indentation when saved and reopened.
    const text = line.replaceAll('\t', '    ').replace(/^ +| +$| {2,}/g, spaces => '\u00a0'.repeat(spaces.length))
    return schema.nodes.paragraph.create(null, text ? schema.text(text) : undefined)
  })
  return new Slice(Fragment.fromArray(blocks), 1, 1)
}

function articleSlice(html: string, schema: Schema) {
  const body = new DOMParser().parseFromString(html, 'text/html').body
  const { content } = SchemaParser.fromSchema(schema).parse(body)
  // Paragraph edges join the surrounding sentence. Headings and lists retain their own structure.
  return new Slice(content, content.firstChild?.type.name === 'paragraph' ? 1 : 0,
    content.lastChild?.type.name === 'paragraph' ? 1 : 0)
}

export function useMarkdownPaste() {
  const [pending, setPending] = useState<PendingPaste>()

  function handlePaste(view: EditorView, event: ClipboardEvent) {
    const data = event.clipboardData
    const { doc, selection, storedMarks } = view.state
    const { $from } = selection
    if (!view.editable || !data || data.files.length) return false
    if (!(selection instanceof AllSelection) && (!(selection instanceof TextSelection) || isInTable(view.state) ||
      $from.parent.type.spec.code || (storedMarks ?? $from.marks()).some(mark => mark.type.spec.code))) return false
    const markup = data.getData('text/html')
    if (markup) {
      const template = document.createElement('template')
      template.innerHTML = markup
      if (template.content.querySelector(`[data-pm-slice], img, table, ${cardSelector}`)) return false
    }
    const source = data.getData('text/plain')
    const html = markdownArticle(source)
    if (!html) return false
    setPending({ view, doc, selection, source, html: highlightArticle(html) })
    return true
  }

  function dialog(editor: Editor | null) {
    if (!pending || !editor || editor.isDestroyed || editor.view !== pending.view) return null
    const { view, doc, selection, html, source } = pending
    function finish(choice?: 'convert' | 'source') {
      setPending(undefined)
      if (view.isDestroyed || !view.editable || view.state.doc !== doc) return
      if (choice) {
        const slice = choice === 'convert' ? articleSlice(html, view.state.schema) : plainSlice(source, view.state.schema)
        if (!view.state.selection.eq(selection)) view.dispatch(view.state.tr.setSelection(selection))
        view.dispatch(closeHistory(view.state.tr).replaceSelection(slice))
        view.dispatch(closeHistory(view.state.tr))
      }
      requestAnimationFrame(() => { if (!view.isDestroyed && view.editable) view.focus() })
    }
    return <Modal open centered width={568} onCancel={() => finish()}
      title={<span className="oa-markdown-title"><FileMarkdownOutlined />检测到 Markdown，是否转换为文章？</span>}
      footer={<><Button onClick={() => finish('source')}>保留原文</Button>
        <Button type="primary" autoFocus onClick={() => finish('convert')}>转换为文章</Button></>}>
      <Tabs className="oa-markdown-tabs" defaultActiveKey="preview" items={[
        { key: 'preview', label: '转换预览', children: <div className="oa-markdown-pane oa-rich-body"
          onClick={event => { if (event.target instanceof Element && event.target.closest('a')) event.preventDefault() }}
          onAuxClick={event => { if (event.target instanceof Element && event.target.closest('a')) event.preventDefault() }}
          dangerouslySetInnerHTML={{ __html: html }} /> },
        { key: 'source', label: '原文', children: <pre className="oa-markdown-pane oa-markdown-source">{source}</pre> },
      ]} />
    </Modal>
  }
  return { handlePaste, dialog }
}
