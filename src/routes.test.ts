import { describe, expect, it } from 'vitest'
import { oaPath, parseRoute } from './routes'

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
