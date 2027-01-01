import { safeExternalURL, type Article, type PlatformDraft } from '../../lib/officialContent'
import { articleCodeLanguage } from './articleHighlight'
import { inlineStyleAllowed } from './articleTypography'
import { cardSelector, readCard } from '../../lib/articleCards'

export interface DraftEntry {
  article: Article
  original?: Article
  localID?: string
  cover?: File
  coverOriginal?: File
  coverFetchURL?: string
  uploadedId?: string
}

const fields = ['title', 'author', 'digest', 'content', 'content_source_url', 'thumb_media_id', 'cover_asset_id', 'image_hint', 'need_open_comment', 'only_fans_can_comment'] as const
type EditFields = Pick<Article, typeof fields[number]>

export function editFields(article: Article, base: Article = {}): EditFields {
  return Object.fromEntries(fields.filter(field => article[field] !== undefined && article[field] !== base[field]).map(field => [field, article[field]]))
}

export function stageArticle(entries: DraftEntry[], index: number, current: DraftEntry): DraftEntry[] {
  return entries.map((entry, i) => i === index ? current : entry)
}

export function platformArticleInput(item: DraftEntry): Article {
  const article = editFields(item.article, item.original)
  if (item.uploadedId) article.cover_asset_id = item.uploadedId
  if (article.content_source_url) article.content_source_url = article.content_source_url.trim()
  if (article.content?.includes('data-draft-asset')) {
    const doc = new DOMParser().parseFromString(article.content, 'text/html')
    doc.querySelectorAll('img[data-draft-asset]').forEach(image => image.removeAttribute('src'))
    article.content = doc.body.innerHTML
  }
  return article
}

export function platformDraftState(draft?: PlatformDraft) {
  return {
    pushed: !!draft?.pushed_revision && draft.pushed_revision === draft.revision,
    locked: !!draft?.locked,
  }
}

export function selectedDraftArticles(articles: readonly Article[], selected?: readonly string[], key: (article: Article, index: number) => string = article => article.id ?? '') {
  const keys = articles.map(key).filter(Boolean)
  return selected === undefined ? keys : keys.filter(id => selected.includes(id))
}

export function targetDraftSave(mediaID: string | undefined, originalCount: number, count: number) {
  if (!mediaID) return 'create'
  return count > originalCount ? 'copy' : 'update'
}

export function hasUnsupportedBody(body?: string, platform = false) {
  if (!body) return false
  const doc = new DOMParser().parseFromString(body, 'text/html')
  return Array.from(doc.body.querySelectorAll('*')).some(node => {
    if (node.matches(cardSelector)) {
      const card = readCard(node)
      return !card || (!platform && !!card.asset)
    }
    if (!node.matches('p,div,span,br,b,strong,i,em,u,s,strike,a,ul,ol,li,blockquote,h1,h2,h3,h4,h5,h6,hr,img,code,pre') &&
      !(platform && node.matches('table,thead,tbody,tr,td,th'))) return true
    const style = node.getAttribute('style')?.trim()
    if (!style) return false
    const code = node.localName === 'span' && node.closest('pre > code')
    if (code && articleCodeLanguage(code)) {
      const color = /^color\s*:\s*([^;]+);?$/i.exec(style)
      if (color && inlineStyleAllowed('span', 'color', color[1])) return false
    }
    if (node.parentElement?.matches(cardSelector) && readCard(node.parentElement)?.kind === 'compact') return false
    // Check the saved declarations directly. CSSOM expands padding and borders differently across DOM implementations.
    if (platform) return style.split(';').some(declaration => {
      if (!declaration.trim()) return false
      const colon = declaration.indexOf(':')
      return colon < 0 || !inlineStyleAllowed(node.localName, declaration.slice(0, colon).trim().toLowerCase(), declaration.slice(colon + 1).trim())
    })
    return !(node.matches('p,h1,h2,h3,h4,h5,h6') && /^text-align\s*:\s*(left|right|center|justify)\s*;?$/i.test(style))
  })
}

export function articleIssues({ article, cover }: DraftEntry) {
  const issues: { field: 'title' | 'body' | 'cover' | 'source'; label: string; message: string }[] = []
  if (!article.title?.trim()) issues.push({ field: 'title', label: '标题', message: '请输入文章标题' })
  const doc = new DOMParser().parseFromString(article.content ?? '', 'text/html')
  if (!doc.body.textContent?.trim() && !doc.body.querySelector('img,video,audio,iframe,mpvoice,mpvideo,mp-miniprogram,mp-common-profile')) {
    issues.push({ field: 'body', label: '正文', message: '请输入正文' })
  }
  if (!article.thumb_media_id && !article.cover_asset_id && !cover) issues.push({ field: 'cover', label: '封面', message: '请上传或选择封面' })
  if (article.content_source_url?.trim() && !safeExternalURL(article.content_source_url.trim())) {
    issues.push({ field: 'source', label: '有效的原文链接', message: '请输入以 http:// 或 https:// 开头的原文链接' })
  }
  return issues
}
