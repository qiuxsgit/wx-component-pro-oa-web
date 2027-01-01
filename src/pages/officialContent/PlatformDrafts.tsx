import { Alert, Checkbox, Modal, Tag } from 'antd'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, errorText, type ApiPath } from '../../lib/api'
import { notifyContent, platformDraftEditorPath, platformDraftPath, wechatDraftStatus, type Article, type Draft, type PlatformDraft } from '../../lib/officialContent'
import { useRequest } from '../../lib/useRequest'
import { Loading, RequestError } from '../../ui'
import { ArticleCard } from './ArticleDetail'
import { contentDetail } from './ContentList'
import { selectedDraftArticles } from './draftEditing'

export { ArticleLibrary as PlatformDrafts } from './ArticleLibrary'

export function WechatDraftStatus({ state, history }: { state?: string; history?: boolean }) {
  if (history && state === 'published') return <Tag>历史版本已发</Tag>
  const status = state ? wechatDraftStatus[state] : undefined
  return status ? <Tag color={status.color}>{status.label}</Tag> : <span className="subtle">—</span>
}

export function CopyDraftDialog({ path, id, legacy = false, onClose }: {
  path: ApiPath; id: string; legacy?: boolean; onClose: () => void
}) {
  const [result, retry] = useRequest<Draft | PlatformDraft>(legacy ? contentDetail(path, 'drafts', id) : platformDraftPath(path, id))
  if (result.status !== 'success') return <Modal open centered title="复制为新草稿" footer={null} onCancel={onClose}>
    {result.status === 'loading' ? <Loading /> : <RequestError error={result.error} retry={retry} />}
  </Modal>
  return <CopyDraftForm path={path} id={id} draft={result.data} legacy={legacy} onClose={onClose} />
}

function CopyDraftForm({ path, id, draft, legacy, onClose }: {
  path: ApiPath; id: string; draft: Draft | PlatformDraft; legacy: boolean; onClose: () => void
}) {
  const navigate = useNavigate()
  const articleKey = (article: Article, index: number) => legacy ? String(index) : article.id ?? ''
  const [selected, setSelected] = useState(() => selectedDraftArticles(draft.articles, undefined, articleKey))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  async function save() {
    setSaving(true)
    setError('')
    try {
      const keys = selectedDraftArticles(draft.articles, selected, articleKey)
      const saved = await api<PlatformDraft>(legacy ? `${path}/platform-drafts/import-wechat` : `${platformDraftPath(path, id)}/copy`, {
        method: 'POST', body: legacy ? { media_id: id, revision: draft.revision, indices: keys.map(Number) } : { article_ids: keys },
      })
      notifyContent(path, 'drafts')
      onClose()
      await navigate(platformDraftEditorPath(path, saved.id))
    } catch (cause) { setError(errorText(cause)) } finally { setSaving(false) }
  }
  return <Modal open centered title="复制为新草稿" okText="复制草稿" cancelText="取消" confirmLoading={saving}
    okButtonProps={{ disabled: !selected.length }} onOk={() => void save()} onCancel={() => { if (!saving) onClose() }}>
    <p>选择要复制的文章，新草稿保留原来的篇目顺序。</p>
    <Checkbox.Group className="oa-copy-articles" value={selected} onChange={setSelected} disabled={saving}>
      {draft.articles.map((article, index) => <Checkbox key={articleKey(article, index)} value={articleKey(article, index)}>
        <ArticleCard article={article} path={path} index={index} />
      </Checkbox>)}
    </Checkbox.Group>
    <div className="oa-error-slot" aria-live="polite">{error && <Alert type="error" showIcon title={error} />}</div>
  </Modal>
}
