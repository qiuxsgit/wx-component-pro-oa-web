import { Extension } from '@tiptap/react'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import hljs from 'highlight.js/lib/core'
import bash from 'highlight.js/lib/languages/bash'
import c from 'highlight.js/lib/languages/c'
import cpp from 'highlight.js/lib/languages/cpp'
import csharp from 'highlight.js/lib/languages/csharp'
import css from 'highlight.js/lib/languages/css'
import dockerfile from 'highlight.js/lib/languages/dockerfile'
import go from 'highlight.js/lib/languages/go'
import ini from 'highlight.js/lib/languages/ini'
import java from 'highlight.js/lib/languages/java'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import markdown from 'highlight.js/lib/languages/markdown'
import nginx from 'highlight.js/lib/languages/nginx'
import php from 'highlight.js/lib/languages/php'
import powershell from 'highlight.js/lib/languages/powershell'
import properties from 'highlight.js/lib/languages/properties'
import python from 'highlight.js/lib/languages/python'
import rust from 'highlight.js/lib/languages/rust'
import sql from 'highlight.js/lib/languages/sql'
import typescript from 'highlight.js/lib/languages/typescript'
import xml from 'highlight.js/lib/languages/xml'
import yaml from 'highlight.js/lib/languages/yaml'

const syntax = hljs.newInstance()
const grammars = { bash, c, cpp, csharp, css, dockerfile, go, ini, java, javascript, json, markdown, nginx, php, powershell, properties, python, rust, sql, typescript, xml, yaml }
for (const [name, grammar] of Object.entries(grammars)) syntax.registerLanguage(name, grammar)
syntax.registerAliases('shell', { languageName: 'bash' })
syntax.registerAliases('c++', { languageName: 'cpp' })
syntax.registerAliases('c#', { languageName: 'csharp' })
syntax.registerLanguage('env', h => ({
  aliases: ['.env', 'dotenv'],
  contains: [
    h.HASH_COMMENT_MODE,
    { scope: 'keyword', begin: /^\s*export\b/ },
    { scope: 'attr', begin: /[\w.-]+(?=\s*=)/ },
    { begin: /=/, end: /$/, contains: [
      h.QUOTE_STRING_MODE, h.APOS_STRING_MODE, h.HASH_COMMENT_MODE,
      { scope: 'variable', begin: /\$\{[^}]+\}|\$\w+/ },
      { scope: 'literal', begin: /\b(?:true|false)\b/ }, h.NUMBER_MODE,
      { scope: 'string', begin: /[^$#\s'"]+/ },
    ] },
  ],
}))

const colors = new Map<string, string>()
for (const [color, scopes] of [
  ['#9a3494', 'keyword selector-tag doctag tag'],
  ['#1855b4', 'title type built_in attr attribute property name section symbol variable selector-class selector-id'],
  ['#087454', 'string regexp bullet link addition'],
  ['#ab480e', 'number literal meta'],
  ['#6c778b', 'comment quote'],
]) {
  for (const scope of scopes.split(' ')) colors.set('hljs-' + scope, color)
}

type ColorRange = { from: number; to: number; color: string }

function colorRanges(text: string, language: string): ColorRange[] {
  const template = document.createElement('template')
  template.innerHTML = syntax.highlight(text, { language, ignoreIllegals: true }).value.replace(/\r/g, '&#13;')
  const ranges: ColorRange[] = []
  let offset = 0
  function walk(parent: ParentNode, inherited?: string) {
    for (const node of parent.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        const end = offset + (node as Text).length
        if (inherited && end > offset) ranges.push({ from: offset, to: end, color: inherited })
        offset = end
      } else if (node instanceof Element) {
        const scope = Array.from(node.classList).find(name => colors.has(name))
        walk(node, scope ? colors.get(scope) : inherited)
      }
    }
  }
  walk(template.content)
  return ranges
}

function supported(language: unknown): language is string {
  return typeof language === 'string' && !!syntax.getLanguage(language)
}

export function articleCodeLanguage(code: Element): string | undefined {
  const language = Array.from(code.classList).find(name => name.startsWith('language-'))?.slice(9)
  return supported(language) ? language : undefined
}

export function highlightArticle(html: string): string {
  if (!/<pre[\s>]/i.test(html)) return html
  const template = document.createElement('template')
  template.innerHTML = html
  let changed = false
  for (const code of template.content.querySelectorAll('pre > code[class]')) {
    const language = articleCodeLanguage(code)
    if (!language) continue
    const text = code.textContent
    const fragment = document.createDocumentFragment()
    let end = 0
    for (const token of colorRanges(text, language)) {
      fragment.append(text.slice(end, token.from))
      const span = document.createElement('span')
      span.setAttribute('style', 'color: ' + token.color)
      span.textContent = text.slice(token.from, token.to)
      fragment.append(span)
      end = token.to
    }
    fragment.append(text.slice(end))
    code.replaceChildren(fragment)
    changed = true
  }
  return changed ? template.innerHTML : html
}

export const ArticleHighlight = Extension.create({
  name: 'articleHighlight',
  addProseMirrorPlugins() {
    const cache = new WeakMap<ProseMirrorNode, ColorRange[]>()
    function decorations(doc: ProseMirrorNode) {
      const result: Decoration[] = []
      doc.descendants((node, pos) => {
        if (node.type.name !== 'codeBlock') return !node.isTextblock
        if (supported(node.attrs.language)) {
          let ranges = cache.get(node)
          if (!ranges) {
            ranges = colorRanges(node.textContent, node.attrs.language)
            cache.set(node, ranges)
          }
          for (const { from, to, color } of ranges) {
            result.push(Decoration.inline(pos + 1 + from, pos + 1 + to, { style: 'color: ' + color }))
          }
        }
        return false
      })
      return DecorationSet.create(doc, result)
    }
    const key = new PluginKey<DecorationSet>('articleHighlight')
    return [new Plugin({
      key,
      state: {
        init: (_, state) => decorations(state.doc),
        apply: (tr, value) => tr.docChanged ? decorations(tr.doc) : value,
      },
      props: { decorations: state => key.getState(state) },
    })]
  },
})
