import { DownOutlined, UpOutlined } from '@ant-design/icons'
import { Image } from 'antd'
import { useState } from 'react'
import type { ApiPath } from '../../lib/api'
import { previewCover, type Article } from '../../lib/officialContent'

export function leadContext(total: number, position: number, matched: number, lead: string) {
  if (total <= 1) return ''
  return [matched === 1 ? '共 ' + total + ' 篇' : '', position > 1 ? '头条 ' + (lead || '未命名文章') : '']
    .filter(Boolean)
    .join(' · ')
}

export function visibleArticles<T>(articles: T[], expanded: boolean) {
  return expanded ? articles : articles.slice(0, 1)
}

export function useArticleRows(ids: string[], onFold?: () => void) {
  const [open, setOpen] = useState<string[]>([])
  const all = ids.every((id) => open.includes(id))
  const toggle = (id?: string) => {
    onFold?.()
    if (!id) setOpen(all ? [] : ids)
    else setOpen(open.includes(id) ? open.filter((v) => v !== id) : [...open, id])
  }
  return {
    open,
    header: ids.length > 0 && (
      <button type="button" className="lib-expand" aria-expanded={all} onClick={() => toggle()}>
        {all ? <UpOutlined /> : <DownOutlined />}
        {all ? '全部收起' : '全部展开'}
      </button>
    ),
    button: (id: string, count: number) =>
      ids.includes(id) && (
        <button className="lib-count" type="button" aria-expanded={open.includes(id)} onClick={() => toggle(id)}>
          共 {count} 篇 {open.includes(id) ? <UpOutlined /> : <DownOutlined />}
        </button>
      ),
  }
}
export function ArticleCover({ path, article }: { path: ApiPath; article: Article }) {
  const src = previewCover(path, article)
  return src ? (
    <Image
      className="lib-cover"
      src={src}
      alt={article.title || '封面'}
      loading="lazy"
      referrerPolicy="no-referrer"
      preview={{ mask: false }}
    />
  ) : null
}
