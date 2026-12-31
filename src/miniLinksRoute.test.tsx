// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { parseRoute, loginPath } from './routes'

it('小程序关联可在登录后回到当前公众号', () => {
  const target = parseRoute('/tenants/1/authorizers/wx1/mini-links')
  expect(target?.page).toBe('mini-links')
  expect(loginPath(target!)).toContain('page=mini-links')
})
