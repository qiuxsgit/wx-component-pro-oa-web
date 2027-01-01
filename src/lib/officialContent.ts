import DOMPurify from 'dompurify'
import { api, directImageFile, operationURL, type ApiPath, directUpload, type UploadForm } from './api'
import { authorizerPath } from './model'

export type MaterialType = 'image' | 'voice' | 'video' | 'news'
export type View = 'materials' | 'drafts' | 'wechat-drafts' | 'records' | 'settings'
export type CommentSetting = 'off' | 'all' | 'fans'

export interface Article {
  id?: string
  cover_asset_id?: string
  image_hint?: string
  title?: string
  author?: string
  digest?: string
  content?: string
  content_source_url?: string
  thumb_media_id?: string
  thumb_url?: string
  media_id?: string
  url?: string
  article_url?: string
  article_type?: string
  need_open_comment?: number
  only_fans_can_comment?: number
  show_cover_pic?: number
  is_deleted?: boolean | number
  idx?: number
  article_revision?: string
  pic_crop_235_1?: string
  pic_crop_1_1?: string
  cover_info?: { crop_percent_list?: Array<{ ratio: string; x1: string; y1: string; x2: string; y2: string }> }
  image_info?: { image_list?: Array<{ image_media_id?: string }> }
}

export interface ContentItem {
  media_id?: string
  article_id?: string
  name?: string
  title?: string
  description?: string
  update_time?: number
  view_url?: string
  articles?: Article[]
}

export interface Draft extends ContentItem {
  card_warning?: string
  media_id: string
  revision?: string
  articles: Article[]
  platform_draft_id?: string
  platform_current?: boolean
  push_matched?: boolean
  platform_revision?: string
  platform_changed?: boolean
  active_job_id?: string
  restricted?: boolean
}

export interface PlatformDraft extends ContentItem {
  cover_fetch_urls?: Record<string, string>
  id: string
  revision: string
  articles: Article[]
  updated_at?: number
  pushed_revision?: string
  last_pushed_at?: number
  wechat_media_id?: string
  wechat_state?: string
  publish_job_id?: string
  locked?: boolean
  push_error?: string
  failed_article_id?: string
}

export interface Page<T> { items: T[]; total: number }
export interface Capability { available: boolean; reason?: string }
export interface Capabilities { material: Capability; draft: Capability; publish: Capability; mass: Capability; service_account: boolean; verified: boolean; ai?: Capability }

export const statusLabels = {
  pending: '待执行', paused: '已暂停', partial: '部分成功', canceled: '已取消',
  submitting: '正在提交', processing: '微信处理中', succeeded: '已完成', failed: '发布失败',
  unknown: '待核对', deleted: '已删除', blocked: '已封禁',
}

export interface PublishJob extends ContentItem {
  id: string
  media_id: string
  platform_draft_id?: string
  articles: Article[]
  mode?: 'mass' | 'publish'
  scheduled_at?: string
  executed_at?: string
  operator_name?: string
  audience_label?: string
  planned?: number
  allow_reprint?: boolean
  version: number
  batches?: Array<{
    index: number; planned: number; status: keyof typeof statusLabels; msg_id?: string
    total_count?: number; filter_count?: number; sent_count?: number; error_count?: number; reason?: string
  }>
  deleted_indexes?: number[]
  status: keyof typeof statusLabels
  publish_id?: string
  msg_data_id?: string
  wechat_status?: number
  submit_code?: number
  submit_message?: string
  failure_reason?: string
  fail_idx?: number[]
  submitted_at: string
  result_confirmed_at?: string
  resolved_at?: string
}

export const contentPath = (tenant: string, appid: string): ApiPath => `${authorizerPath(tenant, appid)}/content`
export const contentPagePath = (path: ApiPath, view: View) => `${path}/${view}`
const editorPath = (path: ApiPath) => path.replace(/\/content$/, '/editor')
export const draftEditorPath = (path: ApiPath, mediaID?: string) =>
  `${editorPath(path)}${mediaID ? `?${new URLSearchParams({ media_id: mediaID })}` : ''}`
export const platformDraftEditorPath = (path: ApiPath, id?: string, articleID?: string) =>
  `${editorPath(path)}${id ? `?${new URLSearchParams({ draft_id: id, ...(articleID ? { article_id: articleID } : {}) })}` : ''}`
export const platformDraftPath = (path: ApiPath, id: string): ApiPath =>
  `${path}/platform-drafts/${encodeURIComponent(id)}`

type SavedArticle = PlatformDraft & { saved_article_id: string }

export function savePlatformArticle(path: ApiPath, draft: PlatformDraft | undefined, article: Article, original?: Article, beforeID?: string) {
  if (!draft) return api<SavedArticle>(`${path}/platform-drafts`, { method: 'POST', body: { article } })
  const articles = `${platformDraftPath(path, draft.id)}/articles` as const
  if (original?.id) return api<SavedArticle>(`${articles}/${encodeURIComponent(original.id)}`, {
    method: 'PATCH', body: { article_revision: original.article_revision, article },
  })
  return api<SavedArticle>(articles, { method: 'POST', body: { revision: draft.revision, article, before_id: beforeID } })
}

export function deletePlatformArticle(path: ApiPath, draft: PlatformDraft, articleID: string) {
  return api<PlatformDraft>(`${platformDraftPath(path, draft.id)}/articles/${encodeURIComponent(articleID)}?revision=${encodeURIComponent(draft.revision)}`,
    { method: 'DELETE' })
}

// 只引用稳定的鉴权入口，让浏览器在每次读取时跟随临时重定向。
export const draftAssetPath = (path: ApiPath, id: string): ApiPath => `${path}/draft-assets/${encodeURIComponent(id)}`
export async function draftAssetFile(path: ApiPath, id: string, signedURL?: string) {
  if (signedURL) {
    try { return await directImageFile(signedURL, 'cover-original') }
    catch { /* Refresh the short-lived link once, after checking asset ownership again. */ }
  }
  const { url } = await api<{ url: string }>(`${draftAssetPath(path, id)}?use=fetch`)
  return directImageFile(url, 'cover-original')
}

export const draftAssetURL = (path: ApiPath, id: string) => operationURL(draftAssetPath(path, id))
export const contentQuery = (path: ApiPath, params: Record<string, string | number>): ApiPath =>
  `${path}?${new URLSearchParams(Object.entries(params).map(([key, value]) => [key, String(value)]))}`

export const wechatDraftStatus: Record<string, { label: string; color?: string }> = {
  draft: { label: '微信草稿' }, pushed: { label: '微信草稿' }, synced: { label: '微信草稿' },
  pushing: { label: '推送中', color: 'processing' }, pending: { label: '待核对', color: 'warning' },
  unknown: { label: '待核对', color: 'warning' }, partial: { label: '内容不一致', color: 'warning' },
  conflict: { label: '推送冲突', color: 'warning' }, missing: { label: '微信草稿不可用', color: 'warning' },
  publishing: { label: '发布中', color: 'processing' }, published: { label: '已发布', color: 'success' },
  publish_unknown: { label: '发布待核对', color: 'warning' }, publish_failed: { label: '发布失败', color: 'error' },
  failed: { label: '推送失败', color: 'error' },
}

export function safeExternalURL(value?: string) {
  if (!value || !/^https?:\/\//i.test(value)) return undefined
  try { return new URL(value).href } catch { return undefined }
}

export function materialURL(path: ApiPath, url?: string) {
  if (!url?.startsWith(`/api/v1${path}/materials/file?`)) return undefined
  return operationURL(url.slice('/api/v1'.length) as ApiPath)
}

export function previewCover(path: ApiPath, article: Article) {
  if (article.cover_asset_id) return draftAssetURL(path, article.cover_asset_id)
  const mediaID = article.thumb_media_id || article.image_info?.image_list?.[0]?.image_media_id
  return materialURL(path, article.thumb_url) || safeExternalURL(article.thumb_url) ||
    (mediaID ? operationURL(contentQuery(`${path}/materials/file`, { type: 'image', media_id: mediaID })) : undefined)
}

export function wechatImage(value?: string) {
  const url = safeExternalURL(value)
  if (!url) return undefined
  const host = new URL(url).hostname
  return /^(?:mmbiz\.qpic\.cn|mmbiz\.qlogo\.cn|mmbiz\.weixin\.qq\.com|res\.wx\.qq\.com)$/.test(host) ? url : undefined
}

export function sanitizedArticle(html = '', path?: ApiPath) {
  const clean = DOMPurify.sanitize(html, { USE_PROFILES: { html: true }, ADD_TAGS: ['mp-miniprogram', 'mp-common-profile'],
    FORBID_TAGS: ['style', 'form', 'input', 'button'], RETURN_DOM_FRAGMENT: true })
  if (!clean) return ''
  clean.querySelectorAll('[rowspan],[colspan]').forEach(node => {
    for (const name of ['rowspan', 'colspan']) {
      const span = node.getAttribute(name)
      if (span !== null && (!node.matches('td,th') || !/^(?:[1-9]\d{0,2}|1000)$/.test(span))) node.removeAttribute(name)
    }
  })
  clean.querySelectorAll<HTMLElement>('[style]').forEach(node => {
    for (const property of Array.from(node.style)) {
      if (property === 'vertical-align' && node.matches('td,th') && /^(top|middle|bottom)$/.test(node.style.verticalAlign)) continue
      // Removing the implicit border-image reset breaks serialization of the border shorthand.
      if (property.startsWith('border-image-') && node.style.border && node.style.borderImageSource === 'none') continue
      if (!/^(color|background-color|font-(size|style|weight|family)|text-(align|decoration)|line-height|letter-spacing|margin(-[a-z]+)?|padding(-[a-z]+)?|border(-block-start(-color|-style|-width)?|-[a-z]+|-(top|right|bottom|left)-(color|style|width))?|width|height|max-width)$/.test(property) ||
        /url\s*\(|image-set\s*\(|var\s*\(/i.test(node.style.getPropertyValue(property))) node.style.removeProperty(property)
    }
  })
  clean.querySelectorAll('img').forEach(img => {
    const asset = img.dataset.draftAsset
    const source = asset && /^\d+$/.test(asset) && path ? draftAssetURL(path, asset) :
      wechatImage(img.dataset.src) || safeExternalURL(img.getAttribute('src') ?? undefined)
    if (source) img.src = source
    else if (asset) img.removeAttribute('src')
    img.removeAttribute('srcset')
    img.referrerPolicy = 'no-referrer'
    img.loading = 'lazy'
  })
  clean.querySelectorAll('a').forEach(link => {
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
  })
  const wrap = document.createElement('div')
  wrap.append(clean)
  return wrap.innerHTML
}

export function articleSummary(article: Article) {
  if (article.digest) return article.digest
  const body = new DOMParser().parseFromString(article.content || '', 'text/html')
  return body.body.textContent?.trim().slice(0, 100) || ''
}

export function commentSetting(article: Article): CommentSetting {
  return !article.need_open_comment ? 'off' : article.only_fans_can_comment ? 'fans' : 'all'
}

export const commentLabels = { off: '关闭', all: '所有人可评论', fans: '仅粉丝可评论' }
export const dateText = (value?: number | string) => value ? new Date(typeof value === 'number' ? value * 1000 : value).toLocaleString('zh-CN', { hour12: false }) : '—'

export async function uploadContentFile(path: ApiPath, file: File, kind?: MaterialType, title?: string, description?: string) {
  const body = new FormData()
  body.set('file', file)
  if (kind) body.set('type', kind)
  if (title) body.set('title', title)
  if (description) body.set('description', description)
  return api<{ media_id?: string; view_url?: string; url?: string }>(kind ? `${path}/materials` : `${path}/article-images`, { method: 'POST', body })
}

export async function uploadDraftAsset(path: ApiPath, file: File) {
  const form = await api<UploadForm>(`${path}/draft-assets/prepare`, {
    method: 'POST', body: { name: file.name, size: file.size, content_type: file.type },
  })
  const key = await directUpload(form, file)
  return api<{ id: string }>(`${path}/draft-assets`, { method: 'POST', body: { ticket: form.ticket, key } })
}

export function notifyContent(path: ApiPath, view: View) {
  if (!('BroadcastChannel' in window)) return
  const channel = new BroadcastChannel(path)
  channel.postMessage(view)
  channel.close()
}

export function watchContent(path: ApiPath, refresh: (view: View) => void) {
  if (!('BroadcastChannel' in window)) return () => {}
  const channel = new BroadcastChannel(path)
  channel.onmessage = (message: MessageEvent<View>) => refresh(message.data)
  return () => channel.close()
}
