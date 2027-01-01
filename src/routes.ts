import { matchRoutes } from 'react-router-dom'
import type { View } from './lib/officialContent'
import { routes } from './router'

export type Target = {
  tid: string
  appid: string
  page: 'overview' | 'access-keys' | 'docs' | `content/${View}` | 'editor' | 'menu' | 'mini-links' | 'auto-reply' | 'subscription-notices' | 'template-messages' | 'fans' | 'analytics'
}

export type WorkspaceTarget = {
  tid: string
  appid?: never
  page: 'workspace' | 'workspace/topics' | 'workspace/calendar'
}

export type OATarget = Target | WorkspaceTarget

export function consolePath(target?: OATarget): string {
  const path = '/api/oa/v1/handoff/console'
  return target ? `${path}?${new URLSearchParams(target.appid ? { tid: target.tid, appid: target.appid } : { tid: target.tid })}` : path
}

export function shouldStartHandoff(search: string): boolean {
  return new URLSearchParams(search).get('oa_handoff') !== '1'
}

function positiveID(value: string) {
  return /^[1-9]\d{0,18}$/.test(value) && (value.length < 19 || value <= '9223372036854775807')
}

export function routeTarget({ tid, appid }: { tid?: string; appid?: string }, page: unknown): OATarget | null {
  if (page === 'workspace' || page === 'workspace/topics' || page === 'workspace/calendar') {
    return tid && positiveID(tid) && appid === undefined ? { tid, page } : null
  }
  if (!tid || !positiveID(tid) || !appid || !/^[A-Za-z0-9_-]{1,32}$/.test(appid) || typeof page !== 'string') return null
  return { tid, appid, page: page as Target['page'] }
}

export function parseRoute(path: string): OATarget | null {
  const match = matchRoutes(routes, path)?.at(-1)
  return match ? routeTarget(match.params, match.route.handle) : null
}

export function oaPath({ tid, appid, page }: OATarget): string {
  if (!appid) return `/tenants/${tid}/${page}`
  const base = `/tenants/${tid}/authorizers/${appid}`
  return page === 'overview' ? base : `${base}/${page}`
}

export function operationsPage(search: string): WorkspaceTarget['page'] {
  const views = new URLSearchParams(search).getAll('view')
  const view = views.length === 1 ? views[0] : ''
  return view === 'topics' || view === 'calendar' ? `workspace/${view}` : 'workspace'
}

export function operationsPath(target: WorkspaceTarget, appid?: string) {
  if (!appid) return oaPath(target)
  const base = oaPath({ tid: target.tid, appid, page: 'overview' })
  return target.page === 'workspace' ? base : base + '?view=' + target.page.split('/')[1]
}

export function consoleUserPath(target: Target, page: 'profile' | 'tokens' | 'notifications' | 'logout') {
  return consolePath(target) + '&page=' + page
}

export function dispatchPath(tid: string, appid: string) {
  return consolePath({ tid, appid, page: 'overview' }) + '&page=dispatch'
}

export function mcpPushRequest(params: URLSearchParams) {
  const id = params.get('mcp_push')
  const revision = params.get('mcp_revision')
  if (params.getAll('draft_id').length === 1 && positiveID(params.get('draft_id')!) && !params.has('media_id') &&
    params.getAll('mcp_push').length === 1 && id && /^[A-Za-z0-9_-]{1,128}$/.test(id) &&
    params.getAll('mcp_revision').length === 1 && revision && positiveID(revision)) return { id, revision }
}

function businessQuery(page: OATarget['page'], search: string) {
  const params = new URLSearchParams(search)
  const result = new URLSearchParams()
  const unique = (key: string) => params.getAll(key).length === 1 ? params.get(key) : null
  if (page === 'overview') {
    const view = unique('view')
    if (view === 'topics' || view === 'calendar') result.set('view', view)
  } else if (page === 'content/drafts' && unique('view') === 'board') {
    result.set('view', 'board')
  } else if (page === 'content/records') {
    const job = unique('job')
    if (job && positiveID(job)) result.set('job', job)
  } else if (page === 'editor') {
    const draft = unique('draft_id')
    const media = unique('media_id')
    if (draft && positiveID(draft)) {
      result.set('draft_id', draft)
      const article = unique('article_id')
      if (article && /^[A-Za-z0-9_-]{1,128}$/.test(article)) result.set('article_id', article)
      const push = mcpPushRequest(params)
      if (push) {
        result.set('mcp_push', push.id)
        result.set('mcp_revision', push.revision)
      }
    } else if (media && /^[A-Za-z0-9_-]{1,256}$/.test(media)) result.set('media_id', media)
  }
  return result
}

export function loginPath(target: OATarget, search = window.location.search): string {
  const params = new URLSearchParams(target.appid ? { tid: target.tid, appid: target.appid, page: target.page } : { tid: target.tid, page: target.page })
  const query = businessQuery(target.page, search)
  // 交接失败时回调地址可能只剩标记，手动重试仍需恢复原稿或任务。
  if (query.size || shouldStartHandoff(search)) sessionStorage.setItem('oa:resume:' + oaPath(target), query.toString())
  return `/api/oa/v1/handoff/start?${params}`
}

export function resumePath(target: OATarget, search: string) {
  const path = oaPath(target)
  const key = 'oa:resume:' + path
  const saved = sessionStorage.getItem(key)
  sessionStorage.removeItem(key)
  const params = new URLSearchParams(search)
  params.delete('oa_handoff')
  const query = businessQuery(target.page, params.size ? params.toString() : saved ?? '')
  return query.size ? `${path}?${query}` : path
}
