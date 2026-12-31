// @vitest-environment jsdom
import { Editor } from '@tiptap/react'
import { DOMSerializer } from '@tiptap/pm/model'
import StarterKit from '@tiptap/starter-kit'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { contentPath } from '../lib/officialContent'
import { readCard } from '../lib/articleCards'
import { articleCardNodes, cardHTML } from './officialContent/ArticleCardNode'
import { CardDialog } from './officialContent/CardDialog'
import { ActionFields } from './officialMenu/ActionFields'

vi.mock('../lib/useRequest', () => ({ useRequest: () => [{ status: 'success', data: { items: [] } }] }))

const upgrade = 'https://h5.oa.huacuinet.cn/wechat-upgrade'
const input = () => document.querySelector<HTMLInputElement>('input[aria-label="备用网页"]')!
const button = (text: string) => [...document.querySelectorAll('button')].find(b => b.textContent === text)
let root: Root
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  const style = window.getComputedStyle
  vi.stubGlobal('getComputedStyle', (el: Element) => style(el))
  root = createRoot(document.body.appendChild(document.createElement('div')))
})
afterEach(async () => {
  await act(async () => root.unmount())
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

it('菜单只在可编辑的小程序动作提供快捷填入，保留其他字段', async () => {
  const item = { name: '入口', type: 'miniprogram', url: 'https://example.org', appid: 'wxA', pagepath: 'pages/home' }
  const update = vi.fn()
  const render = (type: string, readOnly = false) => act(async () => root.render(
    <ActionFields item={{ ...item, type }} tenant="1" appid="wx" readOnly={readOnly} update={update} />,
  ))
  await render('view')
  expect(button('填入微信升级页')).toBeUndefined()
  await render('miniprogram', true)
  expect(input().readOnly).toBe(true)
  expect(button('填入微信升级页')).toBeUndefined()
  await render('miniprogram')
  expect(input().value).toBe(item.url)
  expect(update).not.toHaveBeenCalled()
  await act(async () => button('填入微信升级页')!.click())
  expect(update).toHaveBeenCalledWith({ ...item, url: upgrade })
})

it.each(['compact', 'image', 'text'] as const)('文章 %s 形式的小程序链接保留升级页地址', kind => {
  const card = { kind, name: '测试', appid: 'wx0189abcd0189abcd', path: 'pages/home',
    signature: '简介', title: '打开', asset: '123', href: upgrade }
  const link = DOMSerializer.renderSpec(document, cardHTML(card)).dom as HTMLElement
  expect(readCard(link)).toMatchObject({ kind, href: upgrade, appid: card.appid, path: card.path })
})

it('文章的小程序链接可快捷填入、校验和手动修改，保存后可回读', async () => {
  const editor = new Editor({ extensions: [StarterKit, ...articleCardNodes],
    content: '<p><a data-miniprogram-appid="wx0189abcd0189abcd" data-miniprogram-path="pages/home" href="https://example.org">打开</a></p>' })
  editor.commands.setNodeSelection(1)
  const close = vi.fn()
  await act(async () => root.render(<CardDialog editor={editor} workspaceID="1" profile={false}
    path={contentPath('1', 'wx')} platform onClose={close} />))
  expect(input().value).toBe('https://example.org')
  await act(async () => button('填入微信升级页')!.click())
  expect(input().value).toBe(upgrade)
  async function save(value: string) {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), value)
      input().dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => button('保存修改')!.click())
  }
  await save('javascript:invalid')
  expect(close).not.toHaveBeenCalled()
  expect(document.body.textContent).toContain('请输入有效的 HTTP(S) 网页链接')
  await save(' https://example.org/custom ')
  expect(close).toHaveBeenCalledOnce()
  expect(editor.getHTML()).toContain('href="https://example.org/custom"')
  editor.destroy()
})
