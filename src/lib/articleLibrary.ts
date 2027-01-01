import type { Article } from './officialContent'
export const libraryViews = { all: '全部文章', recent: '最近编辑', favorites: '我的收藏', archived: '已归档' }
export type LibraryView = keyof typeof libraryViews
export type LibraryArticle = Article & {
  id: string
  position: number
  category: string
  tags: string[] | null
  favorite: boolean
  updated_at: number
  snippet?: string
}
export type LibraryGroup = {
  id: string
  lead: string
  count: number
  state: string
  locked: boolean
  articles: LibraryArticle[]
}
export type LibraryPage = {
  items: LibraryGroup[]
  counts: Record<LibraryView, number>
  total: number
  categories: string[]
  tags: string[]
}
export type LibraryFilters = { state?: string; category?: string; tag?: string; from?: string; to?: string }
export type TargetArticle = { draft_id: string; article_id: string }
export const libraryStates = {
  writing: '创作中',
  pushed: '已推送',
  scheduled: '已定时',
  published: '已发布',
  attention: '需处理',
}
