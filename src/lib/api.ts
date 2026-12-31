import { parseRoute, loginPath, type OATarget } from '../routes'

export type Operator = {
  operator_id: string
  nickname: string
  phone_masked: string
  workspace_name: string
  can_manage_keys: boolean
  permissions?: string[]
  accounts: { appid: string; name: string; head_img: string; type: '公众号' | '服务号' }[]
}

export type WorkspaceOperator = Pick<Operator, 'operator_id' | 'workspace_name' | 'permissions' | 'accounts'> & {
  role: 'owner' | 'admin' | 'user'
}

export async function getSiteBrand(signal: AbortSignal) {
  const response = await fetch('/api/oa/v1/site', { signal, cache: 'no-store', credentials: 'omit' })
  if (!response.ok) throw new Error('无法读取平台品牌')
  return await response.json() as {
    platform_name: string; icon_url: string; wechat_name: string; wechat_guide: string; wechat_qrcode_url: string
  }
}

export type NotificationAccount = import('./model').WeChatAccount & { verify_type?: number }

export class ApiError extends Error {
  constructor(message: string, readonly code: number, readonly subCode?: number, readonly requestId?: string) {
    super(message)
  }
}

export async function oaAPI<T>(target: OATarget, path: `/${string}`, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers)
  if (options.method && options.method !== 'GET') headers.set('X-Workspace-Request', '1')
  if (options.body) headers.set('Content-Type', 'application/json')
  const scope = target.appid ? `authorizers/${target.appid}` : 'workspace'
  const response = await fetch(`/api/oa/v1/tenants/${target.tid}/${scope}${path}`, {
    ...options, headers, credentials: 'same-origin',
  })
  if (!response.ok) {
    const error = response.status === 403 ? '当前账号没有此公众号或该操作的权限。请返回微信工作台核对。'
      : response.status === 404 ? '公众号工作台尚未启用，或记录已不存在。'
        : '暂时无法完成操作，请稍后重试。'
    if (!target.appid && path !== '/context') {
      if (response.status === 401) recoverSession()
      if ([400, 409].includes(response.status)) {
        const message = (await response.json() as { message?: string }).message
        if (message) throw new ApiError(message, response.status)
      }
    }
    throw new ApiError(error, response.status)
  }
  return await response.json() as T
}

export function operationURL(path: ApiPath) {
  // 账号资源沿用发起请求时的归属。项目、点数等空间级接口由当前页确定账号。
  let account = /^\/tenants\/\d+\/authorizers\/[A-Za-z0-9_-]+(?=\/|$)/.exec(path)?.[0]
  if (!account) {
    const target = parseRoute(location.pathname)
    if (!target?.appid) throw new ApiError('请从公众号工作台打开。', 400)
    account = `/tenants/${target.tid}/authorizers/${target.appid}`
  }
  return `/api/oa/v1${account}/operations${path}`
}

export type ApiPath = `/${string}`

interface Envelope<T> {
  code: number
  data: T
  subCode?: number
  message?: string
  requestId?: string
}

interface Options extends Omit<RequestInit, 'body'> {
  body?: object
}

function workspaceRequest(path: ApiPath, { body, ...options }: Options = {}) {
  const headers = new Headers(options.headers)
  const form = body instanceof FormData
  if (body !== undefined && !form) headers.set('Content-Type', 'application/json')
  if (options.method && options.method !== 'GET') headers.set('X-Workspace-Request', '1')
  return fetch(operationURL(path), {
    ...options,
    credentials: 'same-origin',
    headers,
    body: form ? body : body === undefined ? undefined : JSON.stringify(body),
  })
}

export async function api<T>(path: ApiPath, options?: Options): Promise<T> {
  return readEnvelope<T>(await workspaceRequest(path, options))
}

export async function postEventStream(path: ApiPath, body: object, signal: AbortSignal, onEvent: (value: unknown) => void, headers?: HeadersInit) {
  const response = await workspaceRequest(path, { method: 'POST', body, signal, headers })
  const contentType = response.headers.get('Content-Type')
  const sse = contentType?.startsWith('text/event-stream')
  if (!response.ok || (!sse && !contentType?.startsWith('application/x-ndjson'))) {
    await readEnvelope(response)
    throw new ApiError('AI 返回了无法读取的响应。', 502)
  }
  const reader = response.body?.getReader()
  if (!reader) throw new ApiError('AI 连接已中断，请重试。', 502)
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let pending = ''
  let data = ''
  const maxLength = 256 * 1024
  function accept(raw: string) {
    if (raw.length > maxLength) throw new ApiError('AI 返回的内容过长。', 502)
    const line = raw.replace(/\r$/, '')
    if (!sse) {
      if (line.trim()) onEvent(JSON.parse(line) as unknown)
    } else if (line.startsWith('data:')) {
      data += line.slice(5).replace(/^ /, '') + '\n'
      if (data.length > maxLength) throw new ApiError('AI 返回的内容过长。', 502)
    } else if (!line && data) {
      onEvent(JSON.parse(data) as unknown)
      data = ''
    }
  }
  try {
    for (;;) {
      const { value, done } = await reader.read()
      signal.throwIfAborted()
      if (done) {
        const trailing = pending + decoder.decode()
        if (!sse) accept(trailing)
        break
      }
      const lines = (pending + decoder.decode(value, { stream: true })).split('\n')
      pending = lines.pop() ?? ''
      for (const line of lines) accept(line)
      if (pending.length > maxLength) throw new ApiError('AI 返回的内容过长。', 502)
    }
  } catch (cause) {
    if (cause instanceof ApiError || signal.aborted) throw cause
    throw new ApiError('AI 连接已中断，请重试。', 502)
  } finally {
    void reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}

function recoverSession() {
  const target = parseRoute(location.pathname)
  if (target) location.replace(loginPath(target))
}

async function readEnvelope<T>(response: Response): Promise<T> {
  if (response.status === 401) {
    recoverSession()
    throw new ApiError('登录状态已过期，请重新登录。', 401)
  }
  if (response.status === 413) throw new ApiError('文件超过上传大小限制，请选择较小的文件。', 413)
  const fallback = response.status === 403 ? '没有此公众号或该操作的权限。' :
    response.status === 503 ? '公众号服务暂不可用，请稍后重试。' : '暂时无法连接，请稍后再试。'
  if (!response.headers.get('Content-Type')?.includes('application/json')) {
    throw new ApiError(fallback, response.status)
  }
  const envelope = await response.json() as Envelope<T>
  if (!response.ok || (envelope.code !== 200 && envelope.code !== 201)) {
    const error = new ApiError(envelope.message ?? fallback, envelope.code ?? response.status, envelope.subCode, envelope.requestId)
    if (envelope.subCode === 40101) recoverSession()
    throw error
  }
  return envelope.data
}

export function errorText(error: unknown): string {
  return error instanceof ApiError ? error.message : '暂时无法连接，请稍后再试。'
}

export interface UploadForm {
  url: string
  ticket: string
  provider: 'gfs' | 'oss'
  fields: Record<string, string>
}

export async function directUpload(form: UploadForm, file: File) {
  const body = new FormData()
  for (const [key, value] of Object.entries(form.fields)) body.set(key, value)
  body.set('file', file)
  const failure = new ApiError('图片上传失败，请重新上传。', 502)
  try {
    const response = await fetch(form.url, { method: 'POST', credentials: 'omit', body })
    if (!response.ok) throw failure
    if (form.provider === 'oss') return form.fields.key
    // GFS may send the int64 as a JSON number. Preserve its decimal text before parsing.
    const text = (await response.text()).replace(/("val"\s*:\s*)(\d+)/, '$1"$2"')
    const result = JSON.parse(text) as { code: number; data?: { val: string } }
    if (result.code !== 0 || !result.data?.val || !/^[1-9]\d*$/.test(result.data.val)) throw failure
    return result.data.val
  } catch {
    throw failure
  }
}

export async function directImageFile(url: string, name: string, signal?: AbortSignal) {
  const response = await fetch(url, { credentials: 'omit', redirect: 'error', signal })
  const type = response.headers.get('Content-Type')?.split(';')[0]
  if (!response.ok || (type !== 'image/jpeg' && type !== 'image/png')) {
    throw new ApiError('图片暂时无法读取，请重试。', 502)
  }
  return new File([await response.arrayBuffer()], name, { type })
}
