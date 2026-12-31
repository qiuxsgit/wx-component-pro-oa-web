import dayjs from 'dayjs'
import { oaAPI, type WorkspaceOperator } from './api'
import { statusLabels, type PublishJob } from './officialContent'
import { beijingTime } from '../pages/officialContent/publishing'

export type Account = WorkspaceOperator['accounts'][number]
export type Plan = { id: string; appid: string; version: string; date: string; topic_id?: string; draft_id?: string }
export type TopicSummary = { id: string; title: string; can_manage: boolean }
export type Topic = { id: string; title: string; notes: string; links: string[]; version: string; plans: Plan[] }
type Summary = { id: string; appid: string; title: string; titles: string[]; count: number }
export type Job = Summary &
  Pick<PublishJob, 'mode' | 'status' | 'submitted_at' | 'scheduled_at' | 'executed_at' | 'version' | 'msg_data_id'> & {
    draft_id?: string
    can_control: boolean
    audience: string
  }
type Draft = Summary & { updated_at: string; locked: boolean; synced: boolean; job_id?: string }
export type Overview = { topics: TopicSummary[]; plans: Plan[]; drafts: Draft[]; jobs: Job[] }
export type Metric = {
  appid: string
  msgid: string
  title: string
  date: string
  stat_date: string
  read_user: number | null
  share_user: number | null
  read_subscribe_user: number | null
}

export function draftReference(tid: string, appid: string, id: string, signal?: AbortSignal) {
  return oaAPI<{ topic?: Topic; plan?: Plan }>(
    { tid, page: 'workspace' },
    `/drafts/${id}/topic?appid=${encodeURIComponent(appid)}`,
    { signal },
  )
}
export const dayFormat = 'YYYY-MM-DD'
export const nextMonth = (date: string, step: number) => dayjs(date).add(step, 'month').format(dayFormat)
export const sequence = (date: string, n: number) =>
  Array.from({ length: n }, (_, i) => dayjs(date).add(i, 'day').format(dayFormat))
export function weekDays(date: string) {
  const start = dayjs(date).subtract((dayjs(date).day() + 6) % 7, 'day')
  return sequence(start.format(dayFormat), 7)
}
export function monthDays(date: string) {
  const first = weekDays(dayjs(date).startOf('month').format(dayFormat))[0]
  const last = weekDays(dayjs(date).endOf('month').format(dayFormat))[6]
  return sequence(first, dayjs(last).diff(first, 'day') + 1)
}
export const stages = ['选题池', '创作中', '已定时', '已完成', '处理中', '需要处理'] as const
export type Card = {
  key: string
  title: string
  appid: string
  stage: (typeof stages)[number]
  date: string
  time: string
  label: string
  plan?: Plan
  topic?: TopicSummary
  job?: Job
  draft?: Draft
}
export const mode = (job: Job) => (job.mode === 'mass' ? '发布并群发' : '仅发布')
function stageOf(job: Job): Card['stage'] {
  switch (job.status) {
    case 'pending':
      return job.scheduled_at && !job.executed_at ? '已定时' : '处理中'
    case 'processing':
    case 'submitting':
      return '处理中'
    case 'succeeded':
      return '已完成'
    default:
      return '需要处理'
  }
}
export function cards(data: Overview): Card[] {
  const topics = new Map(data.topics.map((t) => [t.id, t]))
  const assigned = new Set(data.plans.map((p) => p.topic_id))
  const plans = new Map(data.plans.filter((p) => p.draft_id).map((p) => [p.draft_id, p]))
  const drafts = new Map(data.drafts.map((d) => [d.id, d]))
  const occupied = new Set<string>()
  const list: Card[] = []
  for (const job of data.jobs) {
    if (job.status === 'canceled') continue
    const draft = drafts.get(job.draft_id ?? '')
    if (draft && draft.job_id && draft.job_id !== job.id) continue
    if (draft && occupied.has(draft.id)) continue
    if (draft) occupied.add(draft.id)
    const plan = plans.get(draft?.id)
    const stage = stageOf(job)
    const when = beijingTime(job.executed_at ?? (stage === '已定时' ? job.scheduled_at : job.submitted_at))
    const label =
      stage === '已定时'
        ? '平台定时'
        : stage === '已完成'
          ? job.mode === 'mass'
            ? '已群发'
            : '已发布'
          : job.status === 'pending'
            ? '处理中'
            : statusLabels[job.status]
    list.push({
      key: 'j' + job.id,
      appid: job.appid,
      title: job.title || '未命名图文',
      stage,
      date: when.format(dayFormat),
      time: when.format('HH:mm'),
      label,
      job,
      draft,
      plan,
      topic: topics.get(plan?.topic_id ?? ''),
    })
  }
  for (const draft of data.drafts) {
    if (occupied.has(draft.id)) continue
    const plan = plans.get(draft.id)
    list.push({
      key: 'd' + draft.id,
      title: draft.title || '未命名草稿',
      appid: draft.appid,
      stage: '创作中',
      date: plan?.date ?? '',
      time: '',
      label: draft.locked ? '已锁定' : draft.synced ? '已同步微信草稿' : '平台草稿',
      draft,
      plan,
      topic: topics.get(plan?.topic_id ?? ''),
    })
  }
  for (const plan of data.plans) {
    const topic = topics.get(plan.topic_id ?? '')
    if (topic && !plan.draft_id)
      list.push({
        key: 'p' + plan.id,
        title: topic.title,
        appid: plan.appid,
        stage: '选题池',
        date: plan.date,
        time: '',
        label: '待创作',
        topic,
        plan,
      })
  }
  for (const topic of data.topics) {
    if (!assigned.has(topic.id))
      list.push({
        key: 't' + topic.id,
        title: topic.title,
        appid: '',
        date: '',
        time: '',
        stage: '选题池',
        label: '待分配',
        topic,
      })
  }
  return list.sort((a, b) => ((a.date || '9999-12-31') + a.time).localeCompare((b.date || '9999-12-31') + b.time))
}
export function canMove(card: Card) {
  return (
    !!card.appid &&
    (card.job ? card.job.can_control && !card.job.executed_at && card.stage === '已定时' : !card.draft?.locked)
  )
}
export const metricValue = (n?: number | null) => n?.toLocaleString('zh-CN') ?? '待更新'
