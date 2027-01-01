// @vitest-environment jsdom
import { Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { expect, it } from 'vitest'
import { ArticleHighlight, highlightArticle } from './articleHighlight'

const samples = [
  ['json', '{"enabled":true}'], ['env .env dotenv', 'APP=hello'],
  ['properties', 'app.name=hello'], ['yaml yml', 'app: true'],
  ['xml', '<app id="1"/>'], ['ini', '[app]'], ['toml', 'port = 3'],
  ['python py', 'def main():'], ['java', 'class Main {}'], ['go golang', 'package main'],
  ['javascript js', 'const n = 1'], ['typescript ts', 'interface App {}'],
  ['c', 'int main(void) {}'], ['cpp c++', 'class App {};'],
  ['csharp cs c#', 'public class App {}'], ['php', '<?php echo "hello";'],
  ['rust rs', 'fn main() {}'], ['html', '<p>hello</p>'], ['css', 'p { color: red; }'],
  ['markdown md', '# hello'], ['bash sh shell', 'echo "hi"'], ['powershell ps1', 'Get-Item .'],
  ['dockerfile', 'FROM alpine'], ['nginx', 'server { listen 80; }'], ['sql', 'SELECT 1'],
]

function block(language: string, text: string) {
  const pre = document.createElement('pre')
  const code = pre.appendChild(document.createElement('code'))
  if (language) code.className = 'language-' + language
  code.textContent = text
  return pre.outerHTML
}

it.each(samples.flatMap(([names, sample]) => names.split(' ').map(name => [name, sample])))(
  '%s 保留代码文本并输出可重复保存的内联颜色', (name, sample) => {
    const source = sample + '\n  '
    const result = highlightArticle(block(name.toUpperCase(), source))
    const container = document.createElement('div')
    container.innerHTML = result
    expect(container.querySelector('span')?.style.color).toBeTruthy()
    expect(container.textContent).toBe(source)
    expect(highlightArticle(result)).toBe(result)
  },
)

it('无语言、未知语言及代码块之外的文本保持原样', () => {
  const html = '<p><code class="language-js">let x</code></p>' + block('', '  x\n') + block('unknown', '<i>x</i>')
  expect(highlightArticle(html)).toBe(html)
})

it('代码里的 HTML 始终作为文本', () => {
  const source = '<img src=x onerror="throw 1">&amp;\n<script>x</script>'
  const container = document.createElement('div')
  container.innerHTML = highlightArticle(block('html', source))
  expect(container.querySelector('img, script')).toBeNull()
  expect(container.textContent).toBe(source)
})

it('编辑事务更新文字装饰，序列化时使用同一配色', () => {
  const editor = new Editor({ extensions: [StarterKit, ArticleHighlight], content: block('js', 'const n = 1') })
  try {
    const saved = document.createElement('div')
    saved.innerHTML = highlightArticle(editor.getHTML())
    expect(editor.view.dom.querySelector('span')?.style.color).toBe(saved.querySelector('span')?.style.color)
    editor.commands.insertContentAt({ from: 1, to: 12 }, '// comment')
    expect(editor.view.dom.querySelector('span')?.textContent).toBe('// comment')
    expect(editor.getHTML()).not.toContain('<span')
  } finally {
    editor.destroy()
  }
})
