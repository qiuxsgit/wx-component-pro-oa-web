import { Extension, InputRule } from '@tiptap/react'
import { Plugin } from '@tiptap/pm/state'
import MarkdownIt from 'markdown-it'
import { safeExternalURL } from '../../lib/officialContent'

export const articleInputRules = [
  'articleMarkdown', 'blockquote', 'bold', 'bulletList', 'heading', 'horizontalRule', 'image',
  'italic', 'link', 'orderedList', 'strike',
]

export const ArticleMarkdown = Extension.create({
  name: 'articleMarkdown',
  priority: 110,
  addInputRules() {
    return [new InputRule({
      find: /(?<![`\\])`([^`\n]+)` $/,
      handler: ({ state, range, match }) => {
        if (!match[1].trim()) return null
        const start = range.from
        const end = start + match[1].length
        const code = state.schema.marks.code
        state.tr.delete(end + 1, end + 2).delete(start, start + 1)
          .addMark(start, end, code.create()).removeStoredMark(code)
      },
    })]
  },
  addProseMirrorPlugins() {
    return [new Plugin({ props: {
      handleKeyDown(view, event) {
        if (event.key !== 'Enter' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey ||
          !view.editable || view.composing || event.isComposing || event.keyCode === 229) return false
        const { state } = view
        const { $from, empty } = state.selection
        if (!empty || $from.parent.type.name !== 'paragraph' || $from.parentOffset !== $from.parent.content.size) return false
        const fence = /^```([\w.+#-]*)$/.exec($from.parent.textBetween(0, $from.parentOffset, '', '\n'))
        const code = state.schema.nodes.codeBlock
        if (!fence || !$from.node(-1).canReplaceWith($from.index(-1), $from.indexAfter(-1), code)) return false
        const start = $from.start()
        view.dispatch(state.tr.delete(start, $from.pos).setBlockType(start, start, code, { language: fence[1] || null }).scrollIntoView())
        return true
      },
    } })]
  },
})

const parser = new MarkdownIt({ html: false, breaks: true }).disable('table')
function titleSuffix(title: string | null) {
  return title ? ` "${title.replace(/["\\]/g, '\\$&')}"` : ''
}

// Rendering the parsed image as text also keeps the destination of reference-style images.
parser.renderer.rules.image = (tokens, index) => {
  const image = tokens[index]
  return parser.utils.escapeHtml(`![${image.content}](${image.attrGet('src')}${titleSuffix(image.attrGet('title'))})`)
}

parser.core.ruler.after('inline', 'article_links', state => {
  for (const block of state.tokens) {
    let literalEnd = ''
    for (const token of block.children ?? []) {
      if (token.type === 'link_open') {
        const href = token.attrGet('href') ?? ''
        if (safeExternalURL(href)) continue
        const autolink = token.markup === 'autolink'
        token.type = 'text'
        token.content = autolink ? '<' : '['
        literalEnd = autolink ? '>' : `](${href}${titleSuffix(token.attrGet('title'))})`
      } else if (token.type === 'link_close' && literalEnd) {
        token.type = 'text'
        token.content = literalEnd
        literalEnd = ''
      }
    }
  }
})

const articleTokens = new Set([
  'heading_open', 'blockquote_open', 'strong_open', 'em_open', 's_open', 'link_open',
  'ordered_list_open', 'bullet_list_open', 'hr', 'code_inline', 'code_block', 'fence',
])

export function markdownArticle(text: string): string | null {
  if (/^\s*(?:[-+*]|\d+[.)]?)\s*$/.test(text)) return null
  const env = {}
  const tokens = parser.parse(text, env)
  if (!tokens.some(token => articleTokens.has(token.type) || token.children?.some(child => articleTokens.has(child.type)))) return null
  return parser.renderer.render(tokens, parser.options, env)
}
