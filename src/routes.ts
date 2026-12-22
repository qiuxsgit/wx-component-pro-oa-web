export type Target = { tid: string; appid: string; page: 'overview' | 'access-keys' | 'docs' | 'content' | 'editor' | 'menu' | 'auto-reply' | 'fans' | 'analytics' }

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
  const match = /^\/oa\/tenants\/([1-9][0-9]{0,18})\/authorizers\/([A-Za-z0-9_-]{1,32})(?:\/(access-keys|docs|content|editor|menu|auto-reply|fans|analytics))?\/?$/.exec(standalone ? `/oa${path}` : path)
  if (!match) return null
  const [, tid, appid, page] = match
  if (tid.length === 19 && tid > '9223372036854775807') return null
  return { tid, appid, page: (page || 'overview') as Target['page'] }
}

export function oaPath({ tid, appid, page }: Target, standalone = standaloneSite): string {
  const base = `${standalone ? '' : '/oa'}/tenants/${tid}/authorizers/${appid}`
  return page === 'overview' ? base : `${base}/${page}`
}

export function consoleUserPath(target: Target, page: 'profile' | 'notifications' | 'logout', standalone = standaloneSite) {
  if (standalone) return consolePath(target, true) + '&page=' + page
  const path = { profile: 'settings/profile', notifications: 'notifications', logout: 'workbench?logout=1' }[page]
  return `/tenants/${target.tid}/${path}`
}

export function dispatchPath(tid: string, appid: string, standalone = standaloneSite) {
  const base = consolePath({ tid, appid, page: 'overview' }, standalone)
  return standalone ? `${base}&page=dispatch` : `${base}/dispatch`
}

function businessQuery(page: Target['page'], search: string) {
  const params = new URLSearchParams(search)
  const result = new URLSearchParams()
  const unique = (key: string) => params.getAll(key).length === 1 ? params.get(key) : null
  const id = (key: string) => {
    const value = unique(key)
    if (value && /^[1-9]\d{0,18}$/.test(value) && (value.length < 19 || value <= '9223372036854775807')) result.set(key, value)
  }
  if (page === 'content') {
    const view = unique('view')
    if (view && ['drafts', 'wechat-drafts', 'records', 'materials', 'settings'].includes(view)) result.set('view', view)
    if (view === 'records') id('job')
  } else if (page === 'editor') {
    id('draft_id')
    const media = unique('media_id')
    if (!result.size && media && /^[A-Za-z0-9_-]{1,256}$/.test(media)) result.set('media_id', media)
  }
  return result
}

export function loginPath(target: Target, search = window.location.search, standalone = standaloneSite): string {
  const params = new URLSearchParams({ tid: target.tid, appid: target.appid, page: target.page })
  const query = businessQuery(target.page, search)
  if (!standalone) {
    query.forEach((value, key) => params.set(key, value))
    return `/oa-entry?${params}`
  }
  sessionStorage.setItem('oa:resume:' + oaPath(target, true), query.toString())
  return `/api/oa/v1/handoff/start?${params}`
}

export function resumePath(target: Target, search: string) {
  const path = oaPath(target, true)
  const key = 'oa:resume:' + path
  const saved = sessionStorage.getItem(key)
  sessionStorage.removeItem(key)
  const params = new URLSearchParams(search)
  params.delete('oa_handoff')
  const query = !params.size && saved ? businessQuery(target.page, saved) : params
  return query.size ? `${path}?${query}` : path
}

export function switchedPath(target: Target, search: string, standalone = standaloneSite) {
  const view = businessQuery(target.page, search).get('view')
  return oaPath(target, standalone) + (view ? `?view=${view}` : '')
}
