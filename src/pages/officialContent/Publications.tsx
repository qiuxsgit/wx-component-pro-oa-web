import { ReloadOutlined } from '@ant-design/icons'
import { Alert, Button, DatePicker, Input, Modal, Segmented, Select, Space } from 'antd'
import type { Dayjs } from 'dayjs'
import { useEffect, useState } from 'react'
import { api, errorText, type ApiPath } from '../../lib/api'
import type { WeChatAccount } from '../../lib/model'
import { contentPagePath, contentQuery, notifyContent, platformDraftEditorPath, previewCover, statusLabels, type Capability, type ContentItem, type PublishJob } from '../../lib/officialContent'
import { useRequest } from '../../lib/useRequest'
import { Loading, RequestError, RouteButton } from '../../ui'
import { ArticleDetail, PublishStatus } from './ArticleDetail'
import { ArticleGroups, ConfirmAction } from './ContentActions'
import { ContentList, contentDetail, useContentList } from './ContentList'
import { activeJob, canManageJob, DeleteDialog, jobPath, TaskButtons } from './PublicationActions'
import { batchProgress, timeText, type PublishAccess } from './publishing'

type PublicationTab = 'jobs' | 'published'
const emptyFilter = { q: '', mode: '', status: '', from: '', to: '' }

export function Publications({ path, access, account, publishedCapability, openJob, onCloseJob }: {
  path: ApiPath; access: PublishAccess; account: WeChatAccount; publishedCapability: Capability; openJob?: string; onCloseJob: () => void
}) {
  const [tab, setTab] = useState<PublicationTab>('jobs')
  const [page, setPage] = useState(1)
  const [selection, setSelection] = useState<ContentItem>()
  const [jobID, setJobID] = useState<string>()
  const [filter, setFilter] = useState(emptyFilter)
  const [query, setQuery] = useState('')
  const [range, setRange] = useState<[Dayjs, Dayjs] | null>(null)
  const [jobs, reloadJobs] = useContentList<PublishJob>(tab === 'jobs' ? contentQuery(`${path}/publish-jobs`, filter) : null, path, 'records', page)
  const [published, reloadPublished] = useContentList<ContentItem>(tab === 'published' && publishedCapability.available ? `${path}/published` : null, path, 'records', page)
  const active = jobs.status === 'success' && jobs.data.items.some(activeJob)
  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(reloadJobs, 15000)
    return () => window.clearInterval(timer)
  }, [active, reloadJobs])

  function apply(change: Partial<typeof emptyFilter>) {
    setFilter({ ...filter, q: query.trim(), ...change })
    setPage(1)
  }

  function reset() {
    setQuery('')
    setRange(null)
    apply(emptyFilter)
  }

  function reload() {
    if (tab === 'jobs') reloadJobs()
    else reloadPublished()
    notifyContent(path, 'records')
    notifyContent(path, 'drafts')
    notifyContent(path, 'wechat-drafts')
  }

  return <>
    <div className="oa-toolbar">
      <Segmented options={[{ value: 'jobs', label: '工作台发布任务' }, { value: 'published', label: '微信已发布' }]}
        value={tab} onChange={value => { setTab(value as PublicationTab); reset() }} />
      <Button icon={<ReloadOutlined aria-hidden />} onClick={tab === 'jobs' ? reloadJobs : reloadPublished}>刷新</Button>
    </div>
    {tab === 'jobs' ? <>
      <div className="oa-toolbar">
        <Space wrap>
          <Input.Search allowClear placeholder="搜索文章标题或任务编号" value={query} style={{ width: 250 }}
            onChange={e => setQuery(e.target.value)} onSearch={q => apply({ q: q.trim() })} />
          <Select aria-label="发布方式" style={{ width: 130 }} value={filter.mode} onChange={mode => apply({ mode })}
            options={[{ value: '', label: '全部方式' }, { value: 'publish', label: '仅发布' }, { value: 'mass', label: '发布并群发' }]} />
          <Select aria-label="任务状态" style={{ width: 130 }} value={filter.status} onChange={status => apply({ status })}
            options={[{ value: '', label: '全部状态' }, ...Object.entries(statusLabels).map(([value, label]) => ({ value, label }))]} />
          <DatePicker.RangePicker placeholder={['创建开始日期', '创建结束日期']} value={range} onChange={(dates, [from, to]) => {
            setRange(dates?.[0] && dates[1] ? [dates[0], dates[1]] : null)
            apply({ from, to })
          }} />
          <Button onClick={reset}>重置</Button>
        </Space>
        {jobs.status === 'success' && <span className="subtle">共 {jobs.data.total} 条</span>}
      </div>
      <ContentList result={jobs} reload={reloadJobs} empty="没有符合条件的发布任务" page={page} setPage={setPage}>{items =>
        <table className="oa-drafts-table oa-jobs">
          <thead><tr><th>序号</th><th style={{ width: '26%' }}>图文内容</th><th>发布方式</th><th>群发对象</th><th>执行时间（北京）</th><th>任务状态</th><th>操作人</th><th>操作</th></tr></thead>
          <tbody>{items.map((job, index) => {
            const first = job.articles[0]
            const cover = first && previewCover(path, first)
            return <tr key={job.id}>
              <td>{(page - 1) * 20 + index + 1}</td>
              <td><Space>{cover && <img src={cover} alt="" referrerPolicy="no-referrer" />}
                <div><button type="button" className="oa-job-title" onClick={() => setJobID(job.id)}>{first?.title || '未命名图文'}</button>
                  <small>{job.articles.length} 篇图文 · #{job.id}</small></div>
              </Space></td>
              <td>{job.mode === 'mass' ? '发布并群发' : '仅发布'}<small>{job.scheduled_at ? '定时执行' : '立即执行'}</small></td>
              <td>{job.mode === 'mass' ? <>{job.audience_label}<small>{job.planned ?? '未返回'} 人</small></> : '—'}</td>
              <td>{job.scheduled_at && <div>计划 {timeText(job.scheduled_at)}</div>}实际 {timeText(job.executed_at ?? (!job.mode ? job.submitted_at : undefined))}</td>
              <td><PublishStatus job={job} /><small>{batchProgress(job)}</small>
                {!!job.deleted_indexes?.length && <small>已删除 {job.deleted_indexes.length} 篇</small>}</td>
              <td>{job.operator_name || '—'}</td>
              <td><Button size="small" type="link" onClick={() => setJobID(job.id)}>详情</Button>
                <TaskButtons path={path} job={job} access={access} reload={reload} /></td>
            </tr>
          })}</tbody>
        </table>}
      </ContentList>
    </> : publishedCapability.available ?
      <ContentList result={published} reload={reloadPublished} empty="微信暂无已发布图文" page={page} setPage={setPage}>{items =>
        <ArticleGroups path={path} items={items} actions={item => <Button size="small" onClick={() => setSelection(item)}>查看详情</Button>} />}
      </ContentList> : <Alert className="oa-list-alert" type="warning" showIcon title="此公众号暂时无法读取微信的已发布记录"
        description={publishedCapability.reason === 'reauthorize' ? '请重新授权公众号。' : '请检查公众号的发布权限集。'} />}
    {selection && <PublishedDialog path={path} item={selection} canDelete={access.canDelete} onClose={() => setSelection(undefined)} account={account} reload={reload} />}
    {(openJob || jobID) && <JobDialog key={openJob || jobID} path={path} id={(openJob || jobID)!} account={account}
      access={access} reload={reload} onClose={() => { setJobID(undefined); if (openJob) onCloseJob() }} />}
  </>
}

function PublishedDialog({ path, item, onClose, account, canDelete, reload }: {
  path: ApiPath; item: ContentItem; onClose: () => void; account: WeChatAccount; canDelete: boolean; reload: () => void
}) {
  const [result, retry] = useRequest<ContentItem>(contentDetail(path, 'published', item.article_id ?? ''))
  const [remove, setRemove] = useState(false)
  if (result.status === 'success') {
    const current = { ...item, ...result.data }
    return <>
      <ArticleDetail path={path} kind="微信已发布" item={current} onClose={onClose} account={account}
        actions={canDelete && current.article_id && current.articles?.some(article => !article.is_deleted) &&
          <Button danger onClick={() => setRemove(true)}>删除图文</Button>} />
      {remove && <DeleteDialog path={path} item={current} onClose={() => setRemove(false)} reload={() => { reload(); onClose() }} />}
    </>
  }
  return <Modal open centered title="微信已发布详情" footer={null} onCancel={onClose}>
    {result.status === 'loading' ? <Loading /> : <RequestError error={result.error} retry={retry} />}
  </Modal>
}

function JobDialog({ path, id, account, access, reload, onClose }: {
  path: ApiPath; id: string; account: WeChatAccount; access: PublishAccess; reload: () => void; onClose: () => void
}) {
  const url = jobPath(path, id)
  const [result, retry] = useRequest<PublishJob>(url, { keepData: true })
  const [refreshing, setRefreshing] = useState(false)
  const [failure, setFailure] = useState('')
  const [resolve, setResolve] = useState(false)
  const [publishedID, setPublishedID] = useState('')
  const active = result.status === 'success' && activeJob(result.data)
  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(retry, 8000)
    return () => window.clearInterval(timer)
  }, [active, retry])
  function update() { retry(); reload() }
  async function refresh() {
    setRefreshing(true)
    setFailure('')
    try {
      await api(`${url}/refresh`, { method: 'POST' })
      update()
    } catch (error) { setFailure(errorText(error)) } finally { setRefreshing(false) }
  }
  if (result.status !== 'success') return <Modal open centered title="发布详情" footer={null} onCancel={onClose}>
    {result.status === 'loading' ? <Loading /> : <RequestError error={result.error} retry={retry} />}
  </Modal>
  const job = result.data
  const mass = job.mode === 'mass'
  const manage = canManageJob(job, access)
  const canQuery = job.publish_id || job.batches?.some(batch => batch.msg_id)
  return <>
    <ArticleDetail path={path} kind="发布详情" item={job} job={job} onClose={onClose} account={account} actions={<>
      {failure && <Alert className="oa-job-error" type="error" showIcon title={failure} />}
      <Space wrap>
        {job.platform_draft_id && <Button href={platformDraftEditorPath(path, job.platform_draft_id)} target="_blank" rel="noopener">打开平台稿</Button>}
        {manage && canQuery && <Button loading={refreshing} icon={<ReloadOutlined aria-hidden />} onClick={() => void refresh()}>查询微信状态</Button>}
        {manage && job.status === 'unknown' && !job.resolved_at &&
          <Button onClick={() => { setPublishedID(''); setResolve(true) }}>核对发布结果</Button>}
        {manage && job.status === 'failed' && <RouteButton to={contentPagePath(path, 'wechat-drafts')}>返回微信草稿</RouteButton>}
        <TaskButtons path={path} job={job} access={access} detail reload={update} />
      </Space>
    </>} />
    {resolve && <ConfirmAction title="核对发布结果" okText={publishedID.trim() ? mass ? '关联微信任务' : '确认已发布' : '确认未受理并解除限制'}
      danger={!publishedID.trim()} onClose={() => setResolve(false)} run={async () => {
        const value = publishedID.trim()
        await api(`${url}/resolve`, { method: 'POST', body: value ? { [mass ? 'msg_id' : 'article_id']: value } : {} })
        update()
      }}>
      <p>请先在微信公众平台核对。{mass ? '已受理时填写群发任务 ID。' : '已发布时填写图文 ID。'}仅在明确未受理时留空并解除限制。</p>
      <label className="oa-setting">{mass ? '微信群发任务 ID' : '已发布图文 ID'}<Input value={publishedID} onChange={event => setPublishedID(event.target.value)} /></label>
    </ConfirmAction>}
  </>
}
