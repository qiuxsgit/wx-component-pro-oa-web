// @vitest-environment jsdom
import { Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { afterEach, expect, it } from 'vitest'
import { ArticleMarkdown, articleInputRules, markdownArticle } from './articleMarkdown'

let editor: Editor
function openEditor(content = '') {
  editor = new Editor({ extensions: [StarterKit, ArticleMarkdown], enableInputRules: articleInputRules, content })
}
afterEach(() => editor?.destroy())

function type(text: string) {
  for (const char of text) {
    const { from, to } = editor.state.selection
    const insert = () => editor.state.tr.insertText(char, from, to)
    if (!editor.view.someProp('handleTextInput', handler => handler(editor.view, from, to, char, insert))) {
      editor.view.dispatch(insert())
    }
  }
}

function key(key: string, options: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, ...options })
  editor.view.someProp('handleKeyDown', handler => handler(editor.view, event))
}

it.each([['1. ', 'ol'], ['- ', 'ul']])('%s 列表可续项、缩进三级、升一级，并从空项逐级退出', (marker, tag) => {
  openEditor()
  type(marker + '一')
  key('Enter')
  type('二')
  key('Tab')
  key('Enter')
  type('三')
  key('Tab')
  const nested = `${tag} > li > ${tag} > li > ${tag} > li`
  expect(editor.view.dom.querySelector(nested)?.textContent).toBe('三')
  key('Tab', { shiftKey: true })
  expect(editor.view.dom.querySelector(nested)).toBeNull()
  key('Enter')
  key('Enter')
  expect(editor.state.selection.$from.depth).toBe(3)
  key('Enter')
  expect(editor.state.selection.$from.depth).toBe(1)
})

it('中文相邻时闭合后仍保留标记，输入半角空格才转换，接下来的文字无代码标记', () => {
  openEditor()
  type('前`示 例`')
  expect(editor.getHTML()).toBe('<p>前`示 例`</p>')
  type(' 后')
  expect(editor.getHTML()).toBe('<p>前<code>示 例</code> 后</p>')
})

it.each(['`` ', '`未闭合 ', '``示例`` ', '`单个`　'])('保留原文 %s', text => {
  openEditor()
  type(text)
  expect(editor.state.doc.textContent).toBe(text)
  expect(editor.getHTML()).not.toContain('<code>')
})

it.each(['java', '', 'C++', 'C#', '.env', 'unknown-lang'])('行末按回车时进入 %s 代码块', language => {
  openEditor()
  type('```' + language)
  expect(editor.state.selection.$from.parent.type.name).toBe('paragraph')
  key('Enter')
  const { $from } = editor.state.selection
  expect($from.parent.type.name).toBe('codeBlock')
  expect($from.parent.attrs.language || '').toBe(language)
  expect($from.parent.textContent).toBe('')
  expect($from.parentOffset).toBe(0)
  type('  `正文` ')
  expect(editor.state.doc.textContent).toBe('  `正文` ')
})

it('选区在行中或输入法回车时保留围栏', () => {
  openEditor('<p>```js尾</p>')
  editor.commands.setTextSelection(6)
  key('Enter')
  expect(editor.view.dom.querySelector('pre')).toBeNull()
  editor.commands.setContent('<p>```js</p>')
  editor.commands.setTextSelection(6)
  key('Enter', { isComposing: true })
  expect(editor.view.dom.querySelector('pre')).toBeNull()
})

it('行内换行不能被围栏转换吞掉', () => {
  openEditor('<p><br>```go</p>')
  editor.commands.setTextSelection(7)
  key('Enter')
  expect(editor.view.dom.querySelector('pre')).toBeNull()
  expect(editor.view.dom.querySelector('br')).toBeTruthy()
})

it.each(['普通句子。', '-', '123', '1.', '- ', '第一行\n第二行', '![说明](https://example.com/image.png)'])('普通粘贴不拦截 %s', source => {
  expect(markdownArticle(source)).toBeNull()
})

it('转换标题、引用、粗斜体、链接、列表和分隔线，代码保留语言、空格和尖括号', () => {
  const source = '# 标题\n\n> **粗体** *斜体* `变量` [网址](https://example.com)\n\n1. 第一项\n   - 子项\n\n---\n\n```C++\n  a < b && c\n```'
  const doc = new DOMParser().parseFromString(markdownArticle(source)!, 'text/html')
  for (const selector of ['h1', 'blockquote strong', 'em', 'p code', 'a[href="https://example.com"]', 'ol li ul li', 'hr']) {
    expect(doc.querySelector(selector), selector).toBeTruthy()
  }
  expect(doc.querySelector('pre > code')?.className).toBe('language-C++')
  expect(doc.querySelector('pre')?.textContent).toBe('  a < b && c\n')
})

it('外部图片标记与 HTML 保留文字，链接只接受 HTTP(S)', () => {
  const image = '![**封面**](https://example.com/a_(b).jpg "图")'
  const source = '# 文章\n\n' + image + '\n\n<img src=x onerror=evil()>\n\n[脚本](javascript:evil) [邮箱](mailto:a@b.cn) [相对](/abc) [协议相对](//example.com)'
  const doc = new DOMParser().parseFromString(markdownArticle(source)!, 'text/html')
  expect(doc.querySelector('img, a, script')).toBeNull()
  expect(doc.body.textContent).toContain(image)
  expect(doc.body.textContent).toContain('<img src=x onerror=evil()>')
})

it('混合正文里的表格保留文字与行界，兼容微信编辑器', () => {
  const table = '| 列一 | 列二 |\n| --- | --- |\n| 值一 | 值二 |'
  const doc = new DOMParser().parseFromString(markdownArticle('# 标题\n\n' + table)!, 'text/html')
  expect(doc.querySelector('table')).toBeNull()
  expect(doc.querySelector('p')?.textContent).toBe(table)
  expect(doc.querySelectorAll('p br')).toHaveLength(2)
})

it('引用式图片转换后仍能从纯文本读回图片标记和地址', () => {
  const source = '# 标题\n\n![封面][hero]\n\n[hero]: https://example.com/cover.jpg'
  const doc = new DOMParser().parseFromString(markdownArticle(source)!, 'text/html')
  expect(doc.querySelector('img, a')).toBeNull()
  expect(doc.body.textContent).toContain('![封面](https://example.com/cover.jpg)')
})

it('相对图片的标签保留字面标记', () => {
  const image = '![**封面**](/cover.jpg)'
  const doc = new DOMParser().parseFromString(markdownArticle('# 标题\n\n' + image)!, 'text/html')
  expect(doc.querySelector('img, strong, a')).toBeNull()
  expect(doc.body.textContent).toContain(image)
})

it('混合正文中的相对链接保留地址和标题文字', () => {
  const link = '[素材](/article "补充说明")'
  const doc = new DOMParser().parseFromString(markdownArticle('# 标题\n\n' + link)!, 'text/html')
  expect(doc.querySelector('a')).toBeNull()
  expect(doc.querySelector('p')?.textContent).toBe(link)
})
