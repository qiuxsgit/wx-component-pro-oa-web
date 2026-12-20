export type Target = { tid: string; appid: string; page: 'overview' | 'access-keys' | 'docs' }

export const standaloneSite = typeof window !== 'undefined' && !/^\/oa(?:\/|$)/.test(window.location.pathname)

export function consolePath(target?: Target, standalone = standaloneSite): string {
  if (!standalone) return target ? `/tenants/${target.tid}/authorizers/${target.appid}` : '/'
  const path = '/api/oa/v1/handoff/console'
  return target ? `${path}?${new URLSearchParams({ tid: target.tid, appid: target.appid })}` : path
}

export function shouldStartHandoff(search: string): boolean {
  return new URLSearchParams(search).get('oa_handoff') !== '1'
}

export function parseRoute(path: string, standalone = standaloneSite): Target | null {
  const match = /^\/oa\/tenants\/([1-9][0-9]{0,18})\/authorizers\/([A-Za-z0-9_-]{1,32})(?:\/(access-keys|docs))?\/?$/.exec(standalone ? `/oa${path}` : path)
  if (!match) return null
  const [, tid, appid, page] = match
  if (tid.length === 19 && tid > '9223372036854775807') return null
  return { tid, appid, page: page === 'access-keys' || page === 'docs' ? page : 'overview' }
}

export function oaPath({ tid, appid, page }: Target, standalone = standaloneSite): string {
  const base = `${standalone ? '' : '/oa'}/tenants/${tid}/authorizers/${appid}`
  return page === 'overview' ? base : `${base}/${page}`
}
