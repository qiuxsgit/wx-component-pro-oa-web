import { Alert, Modal, Tag } from 'antd'
import { useState, type ReactNode } from 'react'
import { errorText, type ApiPath } from '../../lib/api'
import { previewArticle } from '../../lib/articleCards'
import type { WeChatAccount } from '../../lib/model'
import { platformDraftPath, previewCover, type Article, type PlatformDraft } from '../../lib/officialContent'
import { useRequest } from '../../lib/useRequest'
import { Loading, RequestError } from '../../ui'
import { PreviewBody } from './ArticleDetail'
import { articleIssues } from './draftEditing'

const statusText = { added: '新增', changed: '修改', unchanged: '未变', unknown: '无法自动比对', removed: '移除' }
const fields: Record<string, string> = {
  title: '标题', author: '作者', digest: '摘要', content_source_url: '原文链接', image_hint: '配图建议',
  article_type: '文章类型', thumb_media_id: '微信封面', cover_asset_id: '封面', need_open_comment: '开启留言', only_fans_can_comment: '仅粉丝留言',
}
interface Change { field: string; before: string; after: string }
interface ArticleChange { id: string; title: string; status: keyof typeof statusText; changes?: Change[] }
interface DraftChanges { revision: string; articles: ArticleChange[] }

function BodyChange({ path, before, after }: { path: ApiPath; before: string; after: string }) {
  const bodies = [before, after].map(html => {
    const body = document.createElement('div')
    body.innerHTML = previewArticle(html, path)
    return body
  })
  for (const [i, body] of bodies.entries()) {
    const other = new Set(Array.from(bodies[1 - i].children, node => node.outerHTML))
    for (const node of body.children) if (!other.has(node.outerHTML)) node.classList.add('oa-push-edited')
  }
  const images = bodies.map(body => Array.from(body.querySelectorAll('img'), img => img.src).join('\n'))
  return <details>
    <summary>正文已修改{images[0] !== images[1] && ' · 配图已变化'}</summary>
    <div className="oa-push-comparison">
      <div><b>上次推送</b><PreviewBody html={bodies[0].innerHTML} /></div>
      <div><b>本次推送</b><PreviewBody html={bodies[1].innerHTML} /></div>
    </div>
  </details>
}

function ArticleReview({ path, article, index, change, missing }: {
  path: ApiPath; article: Article; index: number; change?: ArticleChange; missing: string[]
}) {
  const status = change?.status ?? 'unknown'
  const cover = previewCover(path, article)
  return <section className="oa-push-article">
    <div><Tag>{statusText[status]}</Tag> <strong>{index + 1}. {article.title || '未命名文章'}</strong></div>
    {missing.length > 0 && <span className="oa-inline-error">缺少{missing.join('、')}</span>}
    {status === 'changed' && change?.changes?.map(({ field, before, after }) => field === 'content'
      ? <BodyChange key={field} path={path} before={before} after={after} />
      : <div key={field}>{fields[field] ?? field} <del>{before || '空'}</del> → <ins>{after || '空'}</ins></div>)}
    <details><summary>核对全文</summary>
      {cover && <img className="oa-push-cover" alt="封面" src={cover} referrerPolicy="no-referrer" loading="lazy" />}
      <p>{[article.author, article.digest, article.content_source_url].filter(Boolean).join(' · ')}</p>
      <PreviewBody html={previewArticle(article.content, path)} />
    </details>
  </section>
}

export function DraftPushDialog({ renderSynced, path, id, account, mcp, disabled, pushing, onClose, onConfirm }: {
  renderSynced?: (draft: PlatformDraft) => ReactNode
  path: ApiPath; id: string; account: WeChatAccount; mcp?: { id: string; revision: string }
  disabled: boolean; pushing: boolean; onClose: () => void; onConfirm: (revision: string) => Promise<void>
}) {
  const detail = platformDraftPath(path, id)
  const [snapshot, reload] = useRequest<PlatformDraft>(detail)
  const draft = snapshot.status === 'success' ? snapshot.data : undefined
  const synced = draft && draft.wechat_media_id && !draft.locked && draft.revision === draft.pushed_revision &&
    ['pushed', 'publish_failed'].includes(draft.wechat_state ?? '')
  const [diff] = useRequest<DraftChanges>(draft && !(synced && renderSynced) ? `${detail}/changes?revision=${encodeURIComponent(draft.revision)}` : null)
  const [failure, setFailure] = useState('')
  if (synced && renderSynced) {
    if (failure || disabled) return <Modal open centered title="请核对推送结果" footer={null} onCancel={onClose}>
      {failure || '草稿状态已变化，请重新读取平台稿。'}
    </Modal>
    return renderSynced(draft)
  }
  const changes = diff.status === 'success' ? diff.data : undefined
  const update = !!draft?.wechat_media_id && !(draft.wechat_state === 'published' && draft.revision !== draft.pushed_revision)
  const removed = changes?.articles.filter(item => item.status === 'removed') ?? []
  const countChanged = update && !!changes && removed.length !== changes.articles.filter(item => item.status === 'added').length
  const pending = ['pushing', 'pending', 'unknown', 'publishing', 'publish_unknown'].includes(draft?.wechat_state ?? '')
  const mismatch = draft && (mcp && mcp.revision !== draft.revision || changes && changes.revision !== draft.revision)
  const missing = draft?.articles.map(article => articleIssues({ article }).map(issue => issue.label)) ?? []
  const blocked = !draft || !changes || disabled || pushing || countChanged || pending || mismatch || draft.locked || missing.some(list => list.length)
  async function confirm() {
    if (blocked || !draft) return
    setFailure('')
    try { await onConfirm(draft.revision); onClose() }
    catch (cause) { setFailure(errorText(cause)); reload() }
  }
  return <Modal open centered width={800} title={mcp ? '确认 MCP 整组推送' : '确认整组推送'} cancelText="取消"
    okText={draft ? `推送全部 ${draft.articles.length} 篇到微信草稿箱` : '推送到微信草稿箱'}
    okButtonProps={{ disabled: blocked }} confirmLoading={pushing} onOk={() => void confirm()} onCancel={() => { if (!pushing) onClose() }}>
    <div className="oa-push-review">
      {failure && <Alert type="error" showIcon title={failure} description="请重新核对整组内容和版本。" />}
      {snapshot.status === 'error' ? <RequestError error={snapshot.error} retry={reload} /> :
        diff.status === 'error' ? <RequestError error={diff.error} retry={reload} /> :
        !draft || !changes ? <Loading /> : <>
          <strong>{account.nick_name}（{account.appid}） · {update ? '更新微信草稿' : '新建微信草稿'}</strong>
          <span>平台草稿 #{draft.id} · 当前版本 {draft.revision} · 上次成功推送 {draft.pushed_revision ?? '无'}</span>
          <span>将推送以下已保存版本。其他页面未保存的内容不会包含在内。此次操作仅写入微信草稿箱。</span>
          {disabled && <Alert type="warning" title="请检查编辑和推送权限，并先完成本地编辑及图片处理。" />}
          {mismatch && <Alert type="warning" title="草稿版本已变化，请重新发起推送确认。" />}
          {countChanged && <Alert type="warning" title="图文篇数已变化，请恢复原篇数，或核对后删除已关联的微信草稿再推送。" />}
          {draft.locked && <Alert type="warning" title="草稿已锁定，无法推送。" />}
          {pending && <Alert type="warning" title="上次操作尚未结束或待核对，请先刷新状态或核对推送。" />}
          {draft.push_error && <Alert type="warning" title={draft.push_error} />}
          {draft.articles.map((article, i) => <ArticleReview key={article.id} path={path} article={article} index={i}
            change={changes.articles.find(item => item.id === article.id)} missing={missing[i]} />)}
          {removed.map(item =>
            <div key={item.id}><Tag>已移除</Tag> {item.title || '未命名文章'}</div>)}
        </>}
    </div>
  </Modal>
}
