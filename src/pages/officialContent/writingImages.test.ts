import { Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import { history, undo } from '@tiptap/pm/history'
import { afterEach, expect, it, vi } from 'vitest'
import { insertProjectImages, insertSourceImages, writingInstruction } from './writingImages'

const direct = 'https://files.example.com/'
function uploadFixture(first: number) {
  let next = first
  return vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith('/draft-assets/prepare')) {
      const ticket = String(next++)
      return Response.json({ code: 200, data: { url: direct, ticket, provider: 'oss', fields: { key: ticket + '.png' } } })
    }
    if (url === direct) return new Response(null, { status: 204 })
    return Response.json({ code: 200, data: { id: JSON.parse(init.body as string).ticket } })
  })
}

const images = ['第一张', '第二张'].map(caption => ({ file: new File(['image'], caption + '.png', { type: 'image/png' }), role: 'body' as const, caption }))
const editor = () => {
  const instance = new Editor({ element: null, extensions: [StarterKit, Image], content: { type: 'doc', content: [
    { type: 'paragraph', content: [{ type: 'text', text: '原文' }] },
    { type: 'paragraph', content: [{ type: 'text', text: '后文' }] },
  ] } })
  vi.spyOn(instance, 'isDestroyed', 'get').mockReturnValue(false)
  instance.commands.setTextSelection({ from: 1, to: 3 })
  return instance
}
afterEach(() => vi.unstubAllGlobals())

it('keeps the captions in order for writing without leaking original file names', () => {
  const result = writingInstruction('介绍一下', images)
  expect(result).toContain('介绍一下')
  expect(result).toMatch(/第一张[\s\S]*第二张/)
  expect(result).not.toContain('.png')
})

it('inserts the original files after the selected paragraph in one edit without calling AI', async () => {
  const instance = editor()
  const fetch = uploadFixture(21)
  vi.stubGlobal('fetch', fetch)
  await insertSourceImages(instance, '/tenants/1/authorizers/a/content', true, images)
  expect(fetch.mock.calls.filter(([url]) => url.endsWith('/draft-assets')).map(call => call[0])).toEqual(['/api/oa/v1/tenants/1/authorizers/a/operations/tenants/1/authorizers/a/content/draft-assets', '/api/oa/v1/tenants/1/authorizers/a/operations/tenants/1/authorizers/a/content/draft-assets'])
  expect((fetch.mock.calls.find(([url]) => url === direct)![1].body as FormData).get('file')).toBe(images[0].file)
  expect(instance.state.doc.content.content.map(n => n.attrs.src || n.textContent)).toEqual([
    '原文', '/api/oa/v1/tenants/1/authorizers/a/operations/tenants/1/authorizers/a/content/draft-assets/21', '/api/oa/v1/tenants/1/authorizers/a/operations/tenants/1/authorizers/a/content/draft-assets/22', '后文'])
  instance.destroy()
})

it('undoes an immediate image deletion separately from the batch insertion', async () => {
  const instance = editor()
  instance.registerPlugin(history())
  vi.stubGlobal('fetch', uploadFixture(21))
  const original = instance.state.doc
  await insertSourceImages(instance, '/tenants/1/authorizers/a/content', true, images)
  const inserted = instance.state.doc
  instance.commands.setNodeSelection(inserted.firstChild!.nodeSize)
  instance.commands.deleteSelection()
  expect(instance.state.doc.childCount).toBe(3)
  undo(instance.state, instance.view.dispatch)
  expect(instance.state.doc.eq(inserted)).toBe(true)
  undo(instance.state, instance.view.dispatch)
  expect(instance.state.doc.eq(original)).toBe(true)
  instance.destroy()
})

it('uses the WeChat image uploader for legacy drafts', async () => {
  const instance = editor()
  const url = 'https://mmbiz.qpic.cn/sample'
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ code: 200, data: { url } }))
  vi.stubGlobal('fetch', fetch)
  await insertSourceImages(instance, '/tenants/1/authorizers/a/content', false, [images[0]])
  expect(fetch.mock.calls[0][0]).toBe('/api/oa/v1/tenants/1/authorizers/a/operations/tenants/1/authorizers/a/content/article-images')
  expect(instance.state.doc.child(1).attrs.src).toBe(url)
  instance.destroy()
})

it('keeps a changed article untouched when an upload completes late', async () => {
  const instance = editor()
  vi.stubGlobal('fetch', uploadFixture(21))
  const inserting = insertSourceImages(instance, '/tenants/1/authorizers/a/content', true, [images[0]])
  instance.view.dispatch(instance.state.tr.insertText('更新'))
  await expect(inserting).rejects.toThrow('已修改')
  expect(instance.state.doc.childCount).toBe(2)
  instance.destroy()
})

it('checks the WeChat size limit before uploading any files', async () => {
  const instance = editor()
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const file = new File([new Uint8Array(1024 * 1024 + 1)], '大图.png', { type: 'image/png' })
  await expect(insertSourceImages(instance, '/tenants/1/authorizers/a/content', false, [...images, { ...images[0], file }])).rejects.toThrow('1 MB')
  expect(fetch).not.toHaveBeenCalled()
  instance.destroy()
})

it('does not insert a partial group on an upload error', async () => {
  const instance = editor()
  const original = instance.state.doc
  vi.stubGlobal('fetch', uploadFixture(23)
    .mockResolvedValueOnce(Response.json({ code: 200, data: { url: direct, ticket: '23', provider: 'oss', fields: { key: '23.png' } } }))
    .mockResolvedValueOnce(Response.json({ code: 400, message: '上传失败' })))
  await expect(insertSourceImages(instance, '/tenants/1/authorizers/a/content', true, images)).rejects.toThrow('上传失败')
  expect(instance.state.doc).toBe(original)
  instance.destroy()
})

it('用一张附件原位替换配图，保留宽度和相邻文字并可撤销', async () => {
  const instance = editor()
  instance.registerPlugin(history())
  const image = instance.schema.nodes.image.create({ src: '/old', width: '60%', alt: '旧图' })
  instance.view.dispatch(instance.state.tr.insert(0, image))
  const original = instance.state.doc
  vi.stubGlobal('fetch', uploadFixture(22))
  await insertSourceImages(instance, '/tenants/1/authorizers/a/content', true, [images[1]], 0)
  expect(instance.state.doc.childCount).toBe(3)
  expect(instance.state.doc.child(0).attrs).toMatchObject({ src: '/api/oa/v1/tenants/1/authorizers/a/operations/tenants/1/authorizers/a/content/draft-assets/22', width: '60%', alt: '第二张' })
  expect(instance.state.doc.textContent).toBe(original.textContent)
  undo(instance.state, instance.view.dispatch)
  expect(instance.state.doc.eq(original)).toBe(true)
  instance.destroy()
})

it('替换目标不是图片时不上传附件', async () => {
  const instance = editor()
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  await expect(insertSourceImages(instance, '/tenants/1/authorizers/a/content', true, [images[0]], 0)).rejects.toThrow('配图')
  expect(fetch).not.toHaveBeenCalled()
  instance.destroy()
})

it('项目原图按授权子树和版本读取，保留原始字节，按段落插入并可单独撤销', async () => {
  const instance = editor()
  instance.registerPlugin(history())
  const original = instance.state.doc
  vi.stubGlobal('location', { pathname: '/oa/tenants/1/authorizers/a/editor' })
  const pick = { project_id: '1', node_id: '2', version: 3, after_paragraph: 2 }
  const refs = [{ project_id: '1', node_id: '9' }]
  const node = { id: '2', parent_id: '9', kind: 'image', version: 3, name: '截图.png' }
  const upload = uploadFixture(55)
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    if (url === direct + 'project.png') {
      expect(init.credentials).toBe('omit')
      return new Response(Buffer.from('iVBORw0KGgo=', 'base64'), { headers: { 'Content-Type': 'image/png' } })
    }
    if (url === direct) {
      const file = (init.body as FormData).get('file') as File
      expect(file.type).toBe('image/png')
      expect(Buffer.from(await file.arrayBuffer()).toString('base64')).toBe('iVBORw0KGgo=')
    }
    if (url === direct || url.includes('/draft-assets')) return upload(url, init)
    return Response.json({ code: 200, data: url.endsWith('/nodes') ? { items: [node] } : { ...node, image_url: 'https://preview.test/redirect', fetch_url: direct + 'project.png' } })
  })
  vi.stubGlobal('fetch', fetch)
  await expect(insertProjectImages(instance, '/tenants/1/authorizers/a/content', true, '1', [], [pick])).rejects.toThrow()
  await expect(insertProjectImages(instance, '/tenants/1/authorizers/a/content', true, '1', refs, [{ ...pick, version: 2 }])).rejects.toThrow()
  expect(fetch.mock.calls.some(([url]) => url.endsWith('draft-assets'))).toBe(false)
  await insertProjectImages(instance, '/tenants/1/authorizers/a/content', true, '1', refs, [pick])
  expect(instance.state.doc.child(2).attrs.src).toBe('/api/oa/v1/tenants/1/authorizers/a/operations/tenants/1/authorizers/a/content/draft-assets/55')
  undo(instance.state, instance.view.dispatch)
  expect(instance.state.doc.eq(original)).toBe(true)
  instance.destroy()
})
