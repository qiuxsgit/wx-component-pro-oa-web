import { describe, expect, it } from 'vitest'
import { consolePath, consoleUserPath, oaPath, parseRoute, shouldStartHandoff } from './routes'

describe('公众号工作台路径', () => {
  it('保留完整工作空间 ID 并恢复栏目', () => {
    const path = '/oa/tenants/9223372036854775807/authorizers/wx_example/access-keys'
    const target = { tid: '9223372036854775807', appid: 'wx_example', page: 'access-keys' } as const
    expect(parseRoute(path)).toEqual(target)
    expect(oaPath(target)).toBe(path)
  })

  it.each(['/oa/tenants/0/authorizers/wx_example', '/oa/tenants/1/authorizers/wx%2Fother', '/oa/tenants/1/authorizers/wx_example/unknown', '//other.example/oa/tenants/1/authorizers/wx'])('拒绝无效目标 %s', path => {
    expect(parseRoute(path)).toBeNull()
  })
})

it('独立域的栏目链接不含旧前缀，失败回调不再自动发起登录', () => {
  const target = { tid: '42', appid: 'wx_123', page: 'docs' } as const
  const path = '/tenants/42/authorizers/wx_123/docs'
  expect(parseRoute(path, true)).toEqual(target)
  expect(parseRoute(`/oa${path}`, true)).toBeNull()
  expect(parseRoute(path, false)).toBeNull()
  expect(oaPath(target, true)).toBe(path)
  expect(shouldStartHandoff('?oa_handoff=1')).toBe(false)
  expect(shouldStartHandoff('')).toBe(true)
})

it('返回微信工作台使用服务端解析的目标，不拼接外部地址', () => {
  const target = { tid: '42', appid: 'wx_a', page: 'docs' } as const
  expect(consolePath(target, true)).toBe('/api/oa/v1/handoff/console?tid=42&appid=wx_a')
  expect(consolePath(undefined, true)).toBe('/api/oa/v1/handoff/console')
  expect(consolePath(target, false)).toBe('/tenants/42/authorizers/wx_a')
})

it.each(['content', 'editor', 'menu', 'auto-reply'] as const)('兼容独立和同源的运营栏目 %s', page => {
  const target = { tid: '9223372036854775807', appid: 'wx_a', page }
  for (const standalone of [true, false]) {
    const path = (standalone ? '' : '/oa') + '/tenants/9223372036854775807/authorizers/wx_a/' + page
    expect(oaPath(target, standalone)).toBe(path)
    expect(parseRoute(path, standalone)).toEqual(target)
  }
})

it.each([['profile', 'settings/profile'], ['notifications', 'notifications'], ['logout', 'workbench?logout=1']] as const)(
  '账号菜单 %s 在两种部署模式下都指向当前工作空间', (page, path) => {
    const target = { tid: '42', appid: 'wx_a', page: 'overview' } as const
    expect(consoleUserPath(target, page, false)).toBe('/tenants/42/' + path)
    expect(consoleUserPath(target, page, true)).toBe('/api/oa/v1/handoff/console?tid=42&appid=wx_a&page=' + page)
  })
