import { ExportOutlined } from '@ant-design/icons'
import { Alert, Button, Modal, Space, Tag } from 'antd'
import { useState } from 'react'
import { api, type ApiPath } from '../../lib/api'
import type { WeChatAccount } from '../../lib/model'
import { contentQuery, draftEditorPath, notifyContent, platformDraftEditorPath, type Draft } from '../../lib/officialContent'
import { useRequest } from '../../lib/useRequest'
import { Loading, RequestError } from '../../ui'
import { ArticleDetail } from './ArticleDetail'
import { ArticleGroups, ConfirmAction } from './ContentActions'
import { ContentList, contentDetail, useContentList } from './ContentList'
import { PublishDialog } from './PublishDialog'
import { PhonePreview } from './MassSettings'
import type { PublishAccess } from './publishing'
import { CopyDraftDialog } from './PlatformDrafts'

type DraftAction = 'view' | 'delete' | 'publish' | 'resolve' | 'copy' | 'preview'

export function Drafts({ path, access, account, showRecords, initialIDs }: {
  path: ApiPath; access: PublishAccess; initialIDs?: string[] | null; account: WeChatAccount; showRecords: (id: string) => void
}) {
  const { canManage, canPublish, canMass, canPreview } = access
  const [ids, setIDs] = useState(initialIDs)
  const [page, setPage] = useState(1)
  const [selection, setSelection] = useState<{ draft: Draft; action: DraftAction }>()
  const [result, reload] = useContentList<Draft>(`${path}/drafts`, path, 'wechat-drafts', page)
  return <>
    <div className="oa-toolbar"><h2>微信草稿</h2><Button onClick={reload}>刷新</Button></div>
    {ids === null && <Alert type="warning" showIcon title="当前账号或权限无法使用这份名单，请核对后重新选择粉丝。"
      action={<Button onClick={() => setIDs(undefined)}>放弃名单</Button>} />}
    {!!ids?.length && <Alert type="info" showIcon title={`已选 ${ids.length} 位粉丝，请选择一组微信草稿。`} action={<Button onClick={() => setIDs(undefined)}>清空名单</Button>} />}
    <ContentList result={result} reload={reload} empty="暂无草稿" page={page} setPage={setPage}>{items =>
      <ArticleGroups path={path} items={items} actions={draft => draft.restricted ? <Tag>原归属任务待核对</Tag> : <Space size={4} wrap>
        {draft.platform_draft_id && <Tag color={draft.platform_current ? 'processing' : undefined}>{draft.platform_current ? '当前关联' : '历史关联'}</Tag>}
        <Button size="small" onClick={() => setSelection({ draft, action: 'view' })}>查看</Button>
        {draft.platform_draft_id ? <Button size="small" href={platformDraftEditorPath(path, draft.platform_draft_id)} target="_blank" rel="noopener">打开平台稿</Button> : <>
          {canManage && !draft.active_job_id && <Button size="small" href={draftEditorPath(path, draft.media_id)} target="_blank" rel="noopener" icon={<ExportOutlined aria-hidden />}>编辑</Button>}
          {canManage && <Button size="small" onClick={() => setSelection({ draft, action: 'copy' })}>复制为平台稿</Button>}
        </>}
        {draft.active_job_id ? <Button size="small" onClick={() => showRecords(draft.active_job_id!)}>查看任务</Button> :
          (!draft.platform_draft_id || draft.platform_current) && <>
            {canPreview && <Button size="small" onClick={() => setSelection({ draft, action: 'preview' })}>手机预览</Button>}
            {ids !== null && (canPublish || canMass) && <Button size="small" type="primary" onClick={() => setSelection({ draft, action: 'publish' })}>{canPublish ? '发布' : '群发'}</Button>}
          </>}
        {canManage && !draft.active_job_id && <Button size="small" type="text" danger onClick={() => setSelection({ draft, action: 'delete' })}>删除</Button>}
      </Space>} />}
    </ContentList>
    {selection?.action === 'copy' && <CopyDraftDialog path={path} id={selection.draft.media_id} legacy onClose={() => setSelection(undefined)} />}
    {selection && selection.action !== 'copy' && <DraftDialog path={path} action={selection.action} mediaID={selection.draft.media_id} account={account} onClose={() => setSelection(undefined)} onDeleted={reload}
      access={access} initialIDs={ids ?? undefined} showRecords={showRecords} onResolve={canPublish ? () => setSelection({ ...selection, action: 'resolve' }) : undefined} />}
  </>
}

export function DraftDialog({ expected, planDate, onPreview, path, mediaID, action, account, onClose, onDeleted, showRecords, onResolve, access, initialIDs }: {
  expected?: { id: string; revision: string }; planDate?: string; onPreview?: () => void
  access: PublishAccess; initialIDs?: string[]
  path: ApiPath; mediaID: string; action: DraftAction; account: WeChatAccount; onClose: () => void; onDeleted?: () => void
  showRecords: (id: string) => void; onResolve?: () => void
}) {
  const [result, retry] = useRequest<Draft>(action === 'resolve' ? null : contentDetail(path, 'drafts', mediaID))
  if (action === 'resolve') return <ConfirmAction title="解除发布待核对" okText="确认解除" danger onClose={onClose}
    run={async () => { await api(`${path}/publish-block/resolve`, { method: 'POST', body: { media_id: mediaID } }) }}>
    <p>上一次发布可能已成功。请先在微信公众平台核对，再解除草稿的发布限制。</p>
  </ConfirmAction>
  if (result.status !== 'success') return <Modal open centered title="读取草稿" footer={null} onCancel={onClose}>
    {result.status === 'loading' ? <Loading /> : <RequestError error={result.error} retry={retry} />}
  </Modal>
  const current = result.data
  if (action === 'view') return <ArticleDetail path={path} kind="草稿" item={current} account={account} onClose={onClose} />
  if (current.active_job_id || (!expected && action !== 'delete' && current.platform_draft_id && !current.platform_current)) {
    return <Modal open centered title="微信草稿不可用" footer={null} onCancel={onClose}>
      {current.active_job_id ? <Button onClick={() => showRecords(current.active_job_id!)}>已锁定，查看任务</Button> : '历史关联稿不能发布，请核对平台稿。'}
    </Modal>
  }
  if (expected && (current.restricted || !current.revision || current.media_id !== mediaID ||
    !current.platform_current || current.platform_draft_id !== expected.id || current.platform_revision !== expected.revision || current.platform_changed)) {
    return <Modal open centered title="微信草稿关联或版本已变化" footer={null} onCancel={onClose}>请重新读取平台稿，核对整组内容后再继续。</Modal>
  }
  if (expected && !current.push_matched) {
    return <ArticleDetail path={path} kind="草稿" item={current} account={account} onClose={onClose}
      actions={<Space>
        <span role="alert">微信稿已变化或缺少推送记录，请核对当前微信稿。</span>
        <Button onClick={retry}>重新读取微信稿</Button>
      </Space>} />
  }
  if (action === 'preview') return <PhonePreview account={account} onPreview={onPreview} path={path} draft={current} onClose={onClose} />
  if (action === 'delete') return <ConfirmAction title="删除微信草稿" okText="删除草稿" danger onClose={onClose}
    run={async () => {
      await api(contentQuery(`${path}/drafts`, { media_id: mediaID, revision: current.revision ?? '' }), { method: 'DELETE' })
      onDeleted?.(); notifyContent(path, 'wechat-drafts')
      if (current.platform_draft_id) notifyContent(path, 'drafts')
    }}>
    <p>将从「{account.nick_name || account.appid}」的微信草稿箱删除本组 {current.articles.length} 篇文章。</p>
    <ul className="oa-publish-titles">{current.articles.map((article, index) => <li key={index}>{article.title || '未命名文章'}</li>)}</ul>
    {current.platform_draft_id && <p>{current.platform_current
      ? '平台原稿会保留，删除后需重新推送才能发布。'
      : '这是历史关联的微信草稿，删除不会影响平台原稿和当前关联。'}</p>}
  </ConfirmAction>
  return <PublishDialog planDate={planDate} onPreview={onPreview} path={path} draft={current} access={access} initialIDs={initialIDs} onClose={onClose} account={account}
    reload={retry} showRecords={showRecords} onResolve={onResolve} />
}
