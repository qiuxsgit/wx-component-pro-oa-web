export type Target = { tid: string; appid: string; page: 'overview' | 'access-keys' | 'docs' }

export function parseRoute(path: string): Target | null {
  const match = /^\/oa\/tenants\/([1-9][0-9]{0,18})\/authorizers\/([A-Za-z0-9_-]{1,32})(?:\/(access-keys|docs))?\/?$/.exec(path)
  if (!match) return null
  const [, tid, appid, page] = match
  if (tid.length === 19 && tid > '9223372036854775807') return null
  return { tid, appid, page: page === 'access-keys' || page === 'docs' ? page : 'overview' }
}

export function oaPath({ tid, appid, page }: Target): string {
  const base = `/oa/tenants/${tid}/authorizers/${appid}`
  return page === 'overview' ? base : `${base}/${page}`
}
