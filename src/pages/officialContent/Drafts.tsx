import { ExportOutlined } from '@ant-design/icons'
import { Alert, Button, Modal, Space, Tag } from 'antd'
import { useState } from 'react'
import { api, type ApiPath } from '../../lib/api'
import type { WeChatAccount } from '../../lib/model'
import { dateText, contentQuery, draftEditorPath, notifyContent, platformDraftEditorPath, type Draft } from '../../lib/officialContent'
import { useRequest } from '../../lib/useRequest'
import { Loading, RequestError } from '../../ui'
import { ArticleDetail } from './ArticleDetail'
import {ArticleCover,useArticleRows,visibleArticles} from './ArticleRows'
import { ConfirmAction } from './ContentActions'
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
  const [selection, setSelection] = useState<{ draft: Draft; action: DraftAction; index?:number }>()
  const [result, reload] = useContentList<Draft>(`${path}/drafts`, path, 'wechat-drafts', page)
  const rows=useArticleRows(result.status==='success'?result.data.items.filter(x=>!x.restricted&&x.articles?.length>1).map(x=>x.media_id):[])
  return <>
    <div className="oa-toolbar"><span/><Button onClick={reload}>刷新</Button></div>
    {ids === null && <Alert type="warning" showIcon title="当前账号或权限无法使用这份名单，请核对后重新选择粉丝。"
      action={<Button onClick={() => setIDs(undefined)}>放弃名单</Button>} />}
    {!!ids?.length && <Alert type="info" showIcon title={`已选 ${ids.length} 位粉丝，请选择一组微信草稿。`} action={<Button onClick={() => setIDs(undefined)}>清空名单</Button>} />}
    <ContentList result={result} reload={reload} empty="暂无草稿" page={page} setPage={setPage}>{items =>
      <div className="lib-table"><table><thead><tr><th>序号</th><th>微信草稿 {rows.header}</th><th style={{width:132}}>更新时间</th><th style={{width:'34%'}}>操作</th></tr></thead><tbody>
 {items.map((draft,j)=>{
 const number=(page-1)*20+j+1
 if(draft.restricted||!draft.articles?.length)return <tr key={draft.media_id}><td>{number}</td><td colSpan={3}>{draft.restricted?'原归属任务待核对':'微信未返回文章'}</td></tr>
 return visibleArticles(draft.articles,rows.open.includes(draft.media_id)).map((article,index)=>
 <tr key={draft.media_id+':'+index} className={index?'lib-child':''}><td>{index===0&&number}</td><td><div className="lib-article"><ArticleCover path={path} article={article}/><div className="lib-meta"><div>
 {index>0&&<Tag>第 {index+1} 篇</Tag>}
 <button className="lib-title" onClick={()=>setSelection({draft,index,action:'view'})}>{article.title||'未命名文章'}</button>
 {index===0&&rows.button(draft.media_id,draft.articles.length)}</div><small>{article.author||article.digest}</small></div></div></td>
 <td><time>{dateText(draft.update_time)}</time></td>
 <td>{index>0?<Button size="small" onClick={()=>setSelection({draft,index,action:'view'})}>预览</Button>:<Space size={4} wrap>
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
      </Space>}</td></tr>)
 })}</tbody></table></div>}
    </ContentList>
    {selection?.action === 'copy' && <CopyDraftDialog path={path} id={selection.draft.media_id} legacy onClose={() => setSelection(undefined)} />}
    {selection && selection.action !== 'copy' && <DraftDialog initialIndex={selection.index} path={path} action={selection.action} mediaID={selection.draft.media_id} account={account} onClose={() => setSelection(undefined)} onDeleted={reload}
      access={access} initialIDs={ids ?? undefined} showRecords={showRecords} onResolve={canPublish ? () => setSelection({ ...selection, action: 'resolve' }) : undefined} />}
  </>
}

export function DraftDialog({ initialIndex=0, expected, planDate, onPreview, path, mediaID, action, account, onClose, onDeleted, showRecords, onResolve, access, initialIDs }: {
  initialIndex?:number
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
  if (action === 'view' && (current.restricted||!current.articles[initialIndex]))return <Modal centered title="草稿已变更" open onCancel={onClose} footer={null}>请刷新草稿列表后重新选择。</Modal>
  if (action === 'view') return <ArticleDetail initialIndex={initialIndex} path={path} kind="草稿" item={current} account={account} onClose={onClose} />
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
