import { expect, it } from 'vitest'
import { consolePath, consoleUserPath, oaPath, operationsPage, operationsPath, parseRoute, shouldStartHandoff } from './routes'

const tid = '9223372036854775807'
const appid = 'wx_example'
const base = `/tenants/${tid}/authorizers/${appid}`

it('账号首页只接受选题库、运营日历两个视图，保留独立工作空间旧链接', () => {
  for (const view of ['topics', 'calendar'] as const) {
    const target = { tid, page: operationsPage('?view=' + view) }
    expect(operationsPath(target, appid)).toBe(base + '?view=' + view)
    expect(operationsPath(target)).toBe('/tenants/' + tid + '/workspace/' + view)
  }
  expect(operationsPage('?view=topics&view=calendar')).toBe('workspace')
  expect(operationsPage('?view=content')).toBe('workspace')
})

it.each(['overview', 'access-keys', 'docs', 'content/drafts', 'content/wechat-drafts', 'content/records',
  'content/materials', 'content/settings', 'editor', 'menu', 'auto-reply', 'fans', 'analytics'] as const)('独立站匹配 %s 并保留完整空间 ID', page => {
  const target = { tid, appid, page }
  const path = page === 'overview' ? base : base + '/' + page
  expect(parseRoute(path)).toEqual(target)
  expect(oaPath(target)).toBe(path)
})

it.each(['/oa' + base, base + '/content', base + '/content?view=drafts', base + '/content/unknown', base + '/unknown',
  '/tenants/0/authorizers/wx', '/tenants/9223372036854775808/authorizers/wx', '/tenants/1/authorizers/wx%2Fother',
  '//other.example/tenants/1/authorizers/wx'])('拒绝无效目标 %s', path => {
  expect(parseRoute(path)).toBeNull()
})

it('失败回调不再自动发起登录，返回控制台时由服务端解析目标', () => {
  expect(shouldStartHandoff('?oa_handoff=1')).toBe(false)
  expect(shouldStartHandoff('')).toBe(true)
  expect(consolePath()).toBe('/api/oa/v1/handoff/console')
  const target = { tid, appid, page: 'overview' } as const
  for (const page of ['profile', 'notifications', 'logout'] as const) {
    expect(consoleUserPath(target, page)).toBe(`/api/oa/v1/handoff/console?tid=${tid}&appid=${appid}&page=${page}`)
  }
})

it.each(['workspace', 'workspace/topics', 'workspace/calendar'] as const)('空间路由 %s 不借用账号', page => {
  const path = '/tenants/' + tid + '/' + page
  expect(parseRoute(path)).toEqual({ tid, page })
  expect(oaPath({ tid, page })).toBe(path)
  expect(parseRoute(base + '/' + page)).toBeNull()
  expect(parseRoute('/tenants/1/workspace/editor')).toBeNull()
})
