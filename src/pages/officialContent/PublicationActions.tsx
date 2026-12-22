import { Alert, Button, Radio, Space } from 'antd'
import { useState } from 'react'
import { api, ApiError, type ApiPath } from '../../lib/api'
import type { ContentItem, PublishJob } from '../../lib/officialContent'
import { ConfirmAction } from './ContentActions'
import { Schedule } from './Schedule'
import { actionLabels, actionOptions, beijingTime, taskBody, type PublishAccess, type TaskAction } from './publishing'

export const activeJob = (job: PublishJob) => ['pending', 'submitting', 'processing'].includes(job.status)
export const canManageJob = (job: PublishJob, access: PublishAccess) => job.mode === 'mass' ? access.canMass : access.canPublish
export const jobPath = (path: ApiPath, id: string): ApiPath => `${path}/publish-jobs/${encodeURIComponent(id)}`
export function TaskButtons({ path, job, access, reload, detail }: {
  path: ApiPath; job: PublishJob; access: PublishAccess; reload: () => void; detail?: boolean
}) {
  const [action, setAction] = useState<{ kind: TaskAction; version: number }>()
  const [remove, setRemove] = useState(false)
  const canDelete = access.canDelete && ['succeeded', 'partial'].includes(job.status) &&
    job.articles.some((article, i) => !article.is_deleted && !job.deleted_indexes?.includes(i + 1))
  return <>
    {canManageJob(job, access) && !(job.status === 'pending' && job.executed_at) && actionOptions(job.status).map(value => <Button key={value}
      type={!detail ? 'link' : value === 'resume' || value === 'run' ? 'primary' : 'default'}
      size={detail ? 'middle' : 'small'} danger={value === 'stop' || value === 'cancel'}
      onClick={() => setAction({ kind: value, version: job.version })}>{actionLabels[value]}</Button>)}
    {action && <TaskDialog path={path} job={job} action={action.kind} version={action.version} onClose={() => setAction(undefined)} reload={reload} />}
    {canDelete && <Button type={detail ? 'default' : 'link'} size={detail ? 'middle' : 'small'} danger
      onClick={() => setRemove(true)}>删除图文</Button>}
    {remove && <DeleteDialog path={path} item={job} job={job} onClose={() => setRemove(false)} reload={reload} />}
  </>
}

function TaskDialog({ path, job, action, version, onClose, reload }: {
  path: ApiPath; job: PublishJob; action: TaskAction; version: number; onClose: () => void; reload: () => void
}) {
  const [time, setTime] = useState(() => job.scheduled_at ? beijingTime(job.scheduled_at) : beijingTime().add(30, 'minute'))
  const next = job.batches?.find(b => b.status !== 'succeeded')
  const descriptions = {
    reschedule: '修改定时时间',
    cancel: '取消后解除微信草稿锁定，原稿可以继续编辑。',
    run: job.mode === 'mass' ? `提前向「${job.audience_label}」提交群发，预计 ${job.planned ?? '未知'} 人。` : '提前提交公开发布，不推送给粉丝。',
    stop: '终止剩余批次，已完成批次的发送结果会保留。',
    resume: (next ? `从第 ${next.index} 批继续。` : '') + '已完成的批次不会重复发送。',
  }
  return <ConfirmAction title={action === 'reschedule' ? '修改定时时间' : actionLabels[action] + '？'}
    okText={action === 'reschedule' ? '保存时间' : actionLabels[action]} danger={action === 'cancel' || action === 'stop'}
    onClose={onClose} run={async () => {
      const body = taskBody(action, version, time)
      if (!body) throw new ApiError('请选择未来的时间。', 400)
      await api(`${jobPath(path, job.id)}/action`, { method: 'POST', body })
      reload()
    }}>
    <p>{job.articles[0]?.title} · #{job.id}</p>
    {action === 'reschedule' ? <Schedule value={time} onChange={setTime} /> : <Alert type="warning" showIcon title={descriptions[action]} />}
  </ConfirmAction>
}

export function DeleteDialog({ path, item, job, onClose, reload }: {
  path: ApiPath; item: ContentItem; job?: PublishJob; onClose: () => void; reload: () => void
}) {
  const choices = (item.articles ?? []).map((article, i) => ({
    value: i + 1, label: `第 ${i + 1} 篇 ${article.title || '未命名文章'}`,
    deleted: article.is_deleted || job?.deleted_indexes?.includes(i + 1),
  })).filter(choice => !choice.deleted)
  const [index, setIndex] = useState(choices[0]?.value)
  return <ConfirmAction title={index ? '删除这篇图文？' : '删除整组图文？'} okText={index ? '删除此篇' : '删除整组'}
    danger onClose={onClose} run={async () => {
      if (job) await api(`${jobPath(path, job.id)}/delete`, { method: 'POST', body: { index } })
      else await api(`${path}/published/delete`, { method: 'POST', body: { article_id: item.article_id, index } })
      reload()
    }}>
    <div className="oa-pub-stack">
      <Radio.Group value={index} onChange={event => setIndex(event.target.value)}>
        <Space orientation="vertical">
          {choices.map(choice => <Radio key={choice.value} value={choice.value}>{choice.label}</Radio>)}
          <Radio value={0}>整组图文</Radio>
        </Space>
      </Radio.Group>
      <Alert showIcon type="warning" title="删除后正文链接失效，此操作无法撤销。"
        description="已送达的消息卡片仍可见，同一内容其他批次的共享链接也可能失效。工作台保留删除前的图文快照。" />
    </div>
  </ConfirmAction>
}
