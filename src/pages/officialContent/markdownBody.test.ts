// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { hasUnsupportedBody } from './draftEditing'

it('微信稿可重新编辑带语法颜色的代码，其他排版保护保持不变', () => {
  const body = '<pre><code class="language-py"><span style="color: #087454">print</span>(1)</code></pre>'
  expect(hasUnsupportedBody(body)).toBe(false)
  expect(hasUnsupportedBody(body.replace('#087454', 'rgb(8, 116, 84);'))).toBe(false)
  expect(hasUnsupportedBody(body.replace('#087454', '#087454; position: fixed'))).toBe(true)
  expect(hasUnsupportedBody('<span style="color: #087454">正文</span>')).toBe(true)
})

it.each(['', ' class="language-unknown"'])('保留无法重建高亮的微信稿只读保护 %s', attributes => {
  const body = '<pre><code' + attributes + '><span style="color: #087454">手工标色</span></code></pre>'
  expect(hasUnsupportedBody(body)).toBe(true)
})
