// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { parseTemplateFields } from '../lib/notifications'
import { Notifications } from './Notifications'

const item = { title: '活动提醒', type: 2, template_id: '9007199254740999', content: '地点:{{thing1.DATA}}\n状态：{{phrase2.DATA}}', enums: { phrase2: ['已报名', '候补'] } }
const keywords = Array.from({ length: 6 }, (_, i) => ({ kid: i + 1, name: '字段' + i, example: '示例' + i, rule: '文本' }))
const ok = (data: unknown) => Response.json({ code: 200, data })
const list = (items: unknown[], total = items.length) => ok({ items, total })
const account = { appid: 'wxA', account_type: 1, service_type: 2, auth_status: 1, verify_type: 0, nick_name: '服务甲', head_img: '' }
const legacy = { title: '订单通知', template_id: 'old_id', content: '{{first.DATA}}\n金额：{{keyword1.DATA}}\n{{remark.DATA}}', primary_industry: '消费品', deputy_industry: '零售' }
const base = '/api/oa/v1/tenants/7/authorizers/wxA/operations/tenants/7/authorizers/wxA'
const read = (url: string) => {
  if (url.endsWith('/categories')) return list([{ id: 3, name: '教育' }, { id: 4, name: '体育' }])
  if (url.includes('/public-templates')) return list([{ tid: '123', title: '报名通知', category_id: 3, type: 2 }], 25)
  if (url.includes('/keywords')) return list(keywords)
  if (url.endsWith('/targets')) return list([{ appid: 'wxMp', name: '商城', ownership: '9007199254740999' }])
  return list(url.includes('/template-messages/') ? [legacy] : [item])
}
const request = vi.fn<(url: string, options: RequestInit) => Promise<Response>>(async url => read(url))
let root: Root
beforeEach(() => {
  const computed = window.getComputedStyle
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('getComputedStyle', (element: Element) => computed(element))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('fetch', request.mockReset())
  root = createRoot(document.body.appendChild(document.createElement('div')))
})
afterEach(async () => {
  await act(async () => root.unmount())
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})
const render = (appid = 'wxA', canManage = true, canSend = true, kind: 'oa_template' | 'oa_subscribe' = 'oa_subscribe', canPick = false) =>
  act(async () => root.render(<Notifications tid="7" account={{ ...account, appid }} kind={kind} canManage={canManage} canSend={canSend} canViewFans={canPick} />))
const button = (text: string) => Array.from(document.querySelectorAll('button')).find(b => b.textContent.replace(/\s/g, '') === text)
const click = (el: string | Element) => act(async () => ((typeof el === 'string' ? button(el) : el) as HTMLElement).click())
const input = (label: string, value: string) => act(async () => {
  const node = document.querySelector('input[aria-label="' + label + '"]')!
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(node, value)
  node.dispatchEvent(new Event('input', { bubbles: true }))
})
async function choose(label: string, option: string) {
  await act(async () => { document.querySelector('[aria-label="' + label + '"]')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })) })
  await click([...document.querySelectorAll('.ant-select-item-option-content')].find(el => el.textContent === option)!)
}
const publicTab = () => click(document.querySelector('.ant-segmented-item:last-child')!)
const writes = () => request.mock.calls.filter(([, init]) => init.method === 'POST')

it('保留字段原序，拒绝部分识别、重复和畸形占位符', () => {
  expect(parseTemplateFields('时间:{{date2.DATA}}\n地点:{{thing1.DATA}}').map(f => f.key)).toEqual(['date2', 'thing1'])
  for (const line of ['地点', '地点:{{thing1}}', '地点:{{date2.DATA}}', '地点:{{bad-key.DATA}}']) {
    expect(parseTemplateFields('时间:{{date2.DATA}}\n' + line)).toEqual([])
  }
})

it('管理、发送权限独立，无法识别完整字段时禁止发送', async () => {
  await render('wxA', true, false)
  expect(button('测试发送')).toBeUndefined()
  expect(button('删除')).toBeTruthy()
  await render('wxB', false, true)
  expect(button('删除')).toBeUndefined()
  expect(button('测试发送')!.disabled).toBe(false)
  await publicTab()
  expect(button('选用')).toBeUndefined()
  expect(button('查看关键词')).toBeTruthy()
  request.mockResolvedValueOnce(list([{ ...item, content: '{{missing}}' }]))
  await render('wxC')
  expect(button('测试发送')!.disabled).toBe(true)
})

it('类目分页从零开始，切换类目重置，按需加载关键词', async () => {
  await render()
  await publicTab()
  await click(document.querySelector('.ant-pagination-item-2 a')!)
  expect(document.querySelector('tbody td')?.textContent).toBe('21')
  expect(request.mock.calls.at(-1)![0]).toContain('category_id=3&start=20&limit=20')
  await choose('服务类目', '体育')
  expect(request.mock.calls.at(-1)![0]).toContain('category_id=4&start=0&limit=20')
  expect(request.mock.calls.some(([url]) => url.includes('/keywords'))).toBe(false)
})

it('按顺序添加 2 至 5 个关键词，校验场景，回读失败保留 ID 且不能重复添加', async () => {
  await render()
  await publicTab()
  await click('选用')
  const boxes = document.querySelectorAll<HTMLInputElement>('[role=dialog] input[type=checkbox]')
  expect(button('查看关键词')).toBeUndefined()
  expect([...boxes].map(b => b.checked)).toEqual([true, true, true, true, true, false])
  expect(phone()).toContain('示例4')
  expect(phone()).not.toContain('示例5')
  expect(boxes[5].disabled).toBe(true)
  await click(boxes[4])
  expect(boxes[5].disabled).toBe(false)
  await input('服务场景', ' ')
  expect(button('添加模板')!.disabled).toBe(true)
  await input('服务场景', '1234567890123456')
  expect(button('添加模板')!.disabled).toBe(true)
  await input('服务场景', '123456789012345')
  await act(async () => { document.querySelector('[draggable=true]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true })) })
  const drag = document.querySelectorAll('[draggable=true]')
  await act(async () => {
    drag[3].dispatchEvent(new Event('dragstart', { bubbles: true }))
    drag[2].dispatchEvent(new Event('drop', { bubbles: true }))
  })
  expect(phone()).toMatch(/示例1.*示例0.*示例3.*示例2/)
  request.mockResolvedValueOnce(ok({ template_id: 'new_ID' })).mockRejectedValueOnce(new Error())
  const add = button('添加模板')!
  await act(async () => { add.click(); add.click() })
  expect(writes()).toHaveLength(1)
  expect(JSON.parse(String(writes()[0][1].body))).toEqual({ tid: '123', kid_list: [2, 1, 4, 3], scene_desc: '123456789012345' })
  expect(document.querySelector('[role=dialog] .ant-typography')?.textContent).toContain('new_ID')
  expect(button('添加模板')).toBeUndefined()
  expect(button('刷新我的模板')).toBeTruthy()
})

it.each([
  ['网络断开', () => Promise.reject(new Error())],
  ['明确结果未知', () => Response.json({ code: 502, subCode: 50203 })],
  ['HTTP 502 缺少业务码', () => Response.json({}, { status: 502 })],
  ['accepted 为字符串', () => ok({ accepted: 'false' })],
] as const)('%s 时不重发或误报受理，切换账号清空', async (_, response) => {
  await render()
  await click('测试发送')
  await input('接收人 OpenID', 'oA')
  await input('thing1', '会场')
  await choose('phrase2', '候补')
  await click('预览确认')
  expect(document.querySelector('[role=dialog]')!.textContent).toContain('oA')
  request.mockImplementationOnce(async () => response())
  const send = button('确认发送')!
  await act(async () => { send.click(); send.click() })
  expect(writes()).toHaveLength(1)
  const [url, init] = writes()[0]
  expect(url).toBe(base + '/subscription-notices/test-send')
  expect(new Headers(init.headers).get('X-Workspace-Request')).toBe('1')
  expect(JSON.parse(String(init.body))).toEqual({ template_id: item.template_id, touser: 'oA', data: { thing1: { value: '会场' }, phrase2: { value: '候补' } } })
  expect(document.body.textContent).not.toContain('微信已受理')
  expect(document.body.textContent).toContain('结果未知')
  expect(button('确认发送')).toBeUndefined()
  await render('wxB')
  expect(document.body.textContent).not.toContain('oA')
  await click('测试发送')
  expect(document.querySelector<HTMLInputElement>('[aria-label="接收人 OpenID"]')!.value).toBe('')
})

it('旧账号响应迟到不能覆盖新列表', async () => {
  let finish!: (response: Response) => void
  request.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  await render()
  await render('wxB')
  await act(async () => finish(list([{ ...item, title: '旧账号' }])))
  expect(document.body.textContent).not.toContain('旧账号')
  expect(document.body.textContent).toContain(item.title)
})

it('删除前核对账号和私有 ID，刷新失败保留删除成功状态', async () => {
  await render()
  await click('删除')
  const dialog = document.querySelector('[role=dialog]')!
  expect(dialog.textContent).toContain('wxA')
  expect(dialog.textContent).toContain(item.template_id)
  expect(writes()).toHaveLength(0)
  request.mockResolvedValueOnce(ok({})).mockRejectedValueOnce(new Error())
  await click('确认删除')
  expect(writes()[0][0]).toContain('/templates/delete')
  expect(JSON.parse(String(writes()[0][1].body))).toEqual({ template_id: item.template_id })
  expect(document.body.textContent).toContain('模板已删除')
  request.mockResolvedValueOnce(list([]))
  await click('刷新我的模板')
  expect(writes()).toHaveLength(1)
  expect(document.body.textContent).toContain('暂无模板')
})

it('微信明确拒绝后可返回修改，关闭后清除输入，重新打开弹窗再检查权限撤回', async () => {
  await render()
  const trigger = button('测试发送')!
  await click(trigger)
  await input('接收人 OpenID', 'oUser')
  await input('thing1', '活动室')
  await choose('phrase2', '已报名')
  await click('预览确认')
  request.mockResolvedValueOnce(Response.json({ code: 400, subCode: 40005, message: '用户未订阅或次数用尽（43101）' }))
  await click('确认发送')
  expect(document.body.textContent).toContain('43101')
  await click('返回修改')
  expect(document.querySelector<HTMLInputElement>('[aria-label="thing1"]')!.value).toBe('活动室')
  await click('取消')
  expect(document.activeElement === trigger).toBe(true)
  await click('测试发送')
  expect(document.querySelector<HTMLInputElement>('[aria-label="接收人 OpenID"]')!.value).toBe('')
  await render('wxA', true, false)
  expect(document.querySelector('[role=dialog]')).toBeNull()
  expect(writes()).toHaveLength(1)
})

it('无效授权、非服务号和未认证账号不请求，未开通提示与权限错误独立', async () => {
  for (const props of [{ auth_status: 2 }, { service_type: 0 }, { verify_type: -1 }]) {
    await act(async () => root.render(<Notifications tid="7" kind="oa_template" account={{ ...account, ...props }} canManage canSend canViewFans={false} />))
    expect(document.body.textContent).toMatch(/授权|服务号|认证/)
  }
  expect(request).not.toHaveBeenCalled()
  request.mockResolvedValueOnce(Response.json({ code: 400, subCode: 40005, message: '微信拒绝请求，请核对通知开通状态' }))
  await render()
  expect(document.body.textContent).toContain('开通状态')
  expect(button('重试')).toBeTruthy()
  await render('wxA', false, true, 'oa_template')
  expect(button('按编号添加')).toBeUndefined()
  expect(document.body.textContent).not.toContain('开通状态')
})

it('传统模板可按编号添加，按原名排序和移除，只有管理权限不提供发送', async () => {
  await render('wxA', true, false, 'oa_template')
  expect(document.body.textContent).not.toMatch(/公共模板库|一次性/)
  expect(document.body.textContent).toContain('零售')
  expect(button('测试发送')).toBeUndefined()
  await click('按编号添加')
  await input('模板编号', 'TM_11')
  for (const value of ['金额', '时间', '商品']) {
    await input('关键词原名', value)
    await act(async () => { document.querySelector('[aria-label="关键词原名"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
  }
  await click(document.querySelector('[aria-label="移除时间"]')!)
  await act(async () => { document.querySelector('[draggable=true]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true })) })
  request.mockResolvedValueOnce(ok({ template_id: 'old_id' }))
  await click('添加模板')
  expect(writes()[0][0]).toBe(base + '/template-messages/templates')
  expect(JSON.parse(String(writes()[0][1].body))).toEqual({ template_id_short: 'TM_11', keyword_name_list: ['商品', '金额'] })
  expect(document.body.textContent).toContain('模板已添加')
})

const jump = (name: string) => click([...document.querySelectorAll('.ant-radio-wrapper')].find(n => n.textContent === name)!)
async function editLegacy() {
  await render('wxA', false, true, 'oa_template')
  await click('测试发送')
  await input('接收人 OpenID', 'oUser')
  for (const key of ['first', 'keyword1', 'remark']) await input(key, key + '_value')
}
it('旧字段保留原编码，小程序和网页互斥，确认页核对发送方和跳转目标，提交只带所选版本', async () => {
  await editLegacy()
  await jump('网页')
  await input('网页链接', 'https://example.com')
  await jump('小程序')
  await input('页面路径', 'pages/a?id=1')
  expect(button('预览确认')!.disabled).toBe(true)
  await choose('目标小程序', '商城 · wxMp')
  await click('预览确认')
  const text = document.querySelector('[role=dialog]')!.textContent!
  for (const value of ['wxA', 'oUser', 'wxMp', 'pages/a?id=1', '关注', '营销']) expect(text).toContain(value)
  expect(text).not.toMatch(/example.com|订阅机会/)
  request.mockResolvedValueOnce(Response.json({ code: 400, subCode: 40005, message: '请核对小程序关联' }))
  await click('确认发送')
  await click('返回修改')
  expect(document.body.textContent).toContain('请核对小程序关联')
  expect(JSON.parse(String(writes()[0][1].body))).toEqual({ touser: 'oUser', template_id: 'old_id',
    data: { first: { value: 'first_value' }, keyword1: { value: 'keyword1_value' }, remark: { value: 'remark_value' } },
    miniprogram: { appid: 'wxMp', pagepath: 'pages/a?id=1' }, target_ownership: '9007199254740999' })
  await jump('网页')
  expect(document.querySelector<HTMLInputElement>('[aria-label="网页链接"]')!.value).toBe('')
  await input('网页链接', 'https://example.org')
  await click('预览确认')
  request.mockResolvedValueOnce(ok({ accepted: true, msgid: '9007199254740999' }))
  await click('确认发送')
  const body = JSON.parse(String(writes()[1][1].body))
  expect(body.url).toBe('https://example.org')
  expect(body.miniprogram).toBeUndefined()
  expect(body.target_ownership).toBeUndefined()
  expect(document.body.textContent).toContain('微信已受理')
})
it('无目标提示核对分配，切换栏目清除输入', async () => {
  await editLegacy()
  request.mockResolvedValueOnce(list([]))
  await jump('小程序')
  expect(document.body.textContent).toContain('分配')
  expect(button('预览确认')!.disabled).toBe(true)
  await render()
  expect(document.querySelector('[role=dialog]')).toBeNull()
  await click('测试发送')
  expect(document.querySelector<HTMLInputElement>('[aria-label="接收人 OpenID"]')!.value).toBe('')
})

it.each(['添加', '删除'])('%s超时后仅提示核实，不能重复提交', async action => {
  await render('wxA', true, false, 'oa_template')
  if (action === '添加') {
    await click('按编号添加')
    await input('模板编号', 'TM_11')
  } else await click('删除')
  const submit = action === '添加' ? '添加模板' : '确认删除'
  request.mockResolvedValueOnce(Response.json({}, { status: 408 }))
  await click(submit)
  expect(document.body.textContent).toContain(action + '结果未知')
  expect(button(submit)).toBeUndefined()
  expect(writes()).toHaveLength(1)
})

const phone = () => document.querySelector('[aria-label="手机微信预览"]')!.textContent!
const recipient = () => document.querySelector<HTMLInputElement>('[aria-label="接收人 OpenID"]')!.value

it('只读可看完整列表和前五项预览，清空选择后不回填', async () => {
  await render('wxA', false)
  await publicTab()
  await click('查看关键词')
  expect(phone()).toContain('示例4')
  expect(phone()).not.toContain('示例5')
  expect(document.body.textContent).toContain('示例5')
  expect(document.querySelector('[role=dialog] input')).toBeNull()
  await render('wxB')
  await publicTab()
  await click('选用')
  for (const box of document.querySelectorAll('[role=dialog] input:checked')) await click(box)
  await input('服务场景', '报名')
  expect(phone()).toContain('未选择关键词')
  expect(button('添加模板')!.disabled).toBe(true)
  await click('取消')
  await click('选用')
  expect(phone()).toContain('示例4')
})

it('预览匹配标签并保留冒号，输入后不混用示例，无名单权限仅手输', async () => {
  request.mockResolvedValueOnce(list([{ ...item, example: '状态:已报名\n地点：一楼 10:30\n状态:候补' }]))
  await render()
  await click('测试发送')
  expect(button('选择粉丝')).toBeUndefined()
  expect(phone()).toContain('一楼 10:30')
  expect(phone()).not.toContain('已报名')
  expect(phone()).not.toContain('thing1')
  await input('thing1', '大堂')
  expect(phone()).toContain('大堂')
  expect(phone()).not.toContain('10:30')
  expect(writes()).toHaveLength(0)
})

it('名单按当前账号查询，选择回填后可覆盖，确认只发送最终输入', async () => {
  await render('wxA', false, true, 'oa_subscribe', true)
  await click('测试发送')
  await input('接收人 OpenID', 'keep')
  await input('thing1', '会场')
  request.mockResolvedValueOnce(list([]))
  await click('选择粉丝')
  expect(phone()).toContain('会场')
  const search = document.querySelector('[aria-label="搜索接收人"]')!
  await act(async () => { search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
  expect(recipient()).toBe('keep')
  request.mockRejectedValueOnce(new Error('失败'))
  await click('选择粉丝')
  expect(button('返回手输')).toBeTruthy()
  request.mockResolvedValueOnce(list([{ id: 'off', remark: '已取关' }, { id: '1', openid: 'picked', remark: '运营' }]))
  await input('搜索接收人', '运营')
  await click('查询')
  const [url, init] = request.mock.calls.at(-1)!
  expect(url).toContain('/authorizers/wxA/fans/list')
  expect(JSON.parse(String(init.body))).toEqual({ status: 'active', word: '运营', offset: 0, count: 4 })
  expect(document.body.textContent).not.toContain('已取关')
  await click(document.querySelector('[aria-label="选择 picked"]')!)
  expect(recipient()).toBe('picked')
  await input('接收人 OpenID', 'manual_2')
  await choose('phrase2', '候补')
  await click('预览确认')
  expect(phone()).toContain('会场')
  request.mockResolvedValueOnce(ok({ accepted: true }))
  await click('确认发送')
  expect(JSON.parse(String(request.mock.calls.at(-1)![1].body)).touser).toBe('manual_2')
})

it('名单请求晚于权限变化则丢弃', async () => {
  await render('wxA', false, true, 'oa_subscribe', true)
  await click('测试发送')
  let finish!: (response: Response) => void
  request.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  await click('选择粉丝')
  const signal = request.mock.calls.at(-1)![1].signal
  await render('wxA', false, true)
  expect(signal?.aborted).toBe(true)
  await act(async () => finish(list([{ openid: 'stale' }])))
  expect(document.querySelector('[role=dialog]')).toBeNull()
})

it('服务号预览随跳转方式变化，旧搜索结果不覆盖当前名单', async () => {
  await render('wxA', true, true, 'oa_subscribe', true)
  await click('测试发送')
  expect(phone()).not.toContain('查看详情')
  await click(document.querySelector('input[value="网页"]')!)
  expect(phone()).toContain('查看详情')
  await click(document.querySelector('input[value="小程序"]')!)
  expect(phone()).toContain('进入小程序查看')
  let finish!: (response: Response) => void
  request.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  await click('选择粉丝')
  await input('搜索接收人', '最新')
  request.mockResolvedValueOnce(list([{ openid: 'newFan' }]))
  await click('查询')
  await act(async () => finish(list([{ openid: 'staleFan' }])))
  expect(document.body.textContent).toContain('newFan')
  expect(document.body.textContent).not.toContain('staleFan')
})

it('焦点移到名单底部后 Esc 仍返回手输', async () => {
  await render('wxA', true, true, 'oa_subscribe', true)
  await click('测试发送')
  await input('接收人 OpenID', 'keep')
  request.mockResolvedValueOnce(list([]))
  await click('选择粉丝')
  const back = button('返回手输')!
  back.focus()
  await act(async () => { back.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
  expect(recipient()).toBe('keep')
})
