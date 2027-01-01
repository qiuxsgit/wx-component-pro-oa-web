// @vitest-environment jsdom
import { act, createRef } from 'react'
import { createRoot } from 'react-dom/client'
import type { Editor } from '@tiptap/react'
import { afterEach, expect, it, vi } from 'vitest'
import { contentPath } from '../../lib/officialContent'
import { previewArticle } from '../../lib/articleCards'
import { RichText } from './RichText'

afterEach(() => vi.unstubAllGlobals())

it.each([true, false].flatMap(platform => [
  { platform, language: 'py', code: 'if a < b:\n    print("中文")' },
  { platform, language: 'javascript', code: 'const result = "通过"\nconsole.log(result)\n' },
]))('正文输入和手机预览保留代码与颜色，重开不回写，平台稿 $platform，$language', async ({ platform, language, code }) => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  const path = contentPath('1', 'wx_demo')
  const onChange = vi.fn<(html: string) => void>()
  let editor: Editor
  const render = async (html: string) => {
    await act(async () => root.render(<RichText key={html} html={html} platform={platform} heading={null} path={path}
      workspaceID="1" focused={createRef()} onEditor={value => { if (value) editor = value }} onChange={onChange} />))
  }
  const type = (text: string) => act(() => {
    const view = editor.view
    for (const char of text) {
      const { from, to } = view.state.selection
      const insert = () => view.state.tr.insertText(char)
      if (!view.someProp('handleTextInput', run => run(view, from, to, char, insert))) view.dispatch(insert())
    }
  })
  try {
    await render('')
    type('中文`inline code`')
    expect(host.querySelector('.tiptap code')).toBeNull()
    type(' 后文')
    expect(host.querySelector('.tiptap code')?.textContent).toBe('inline code')
    expect(host.querySelector('.tiptap p')?.textContent).toBe('中文inline code 后文')
    act(() => { editor.commands.splitBlock() })
    type('```' + language)
    expect(host.querySelector('.tiptap pre')).toBeNull()
    act(() => { editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) })
    type(code)
    const saved = onChange.mock.lastCall![0]
    const preview = new DOMParser().parseFromString(previewArticle(saved, path), 'text/html')
    expect(preview.querySelector<HTMLElement>(`pre > code.language-${language} span`)?.style.color).toBeTruthy()
    expect(preview.querySelector('pre')?.textContent).toBe(code)
    onChange.mockClear()
    await render(saved)
    expect(onChange).not.toHaveBeenCalled()
    expect(host.querySelector('.tiptap pre code span')).toBeTruthy()
    expect(host.querySelector('.tiptap pre')?.textContent).toBe(code)
    await render(saved.replaceAll('\n', '<br>'))
    expect(host.querySelector('.tiptap pre')?.textContent).toBe(code)
    expect(onChange).not.toHaveBeenCalled()
  } finally {
    act(() => root.unmount())
    host.remove()
  }
})
