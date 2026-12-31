import dayjs, { type Dayjs } from 'dayjs'
import type { FanTag } from '../../lib/fans'
import type { WorkspaceDetail } from '../../lib/model'
import type { Capabilities, PublishJob } from '../../lib/officialContent'

export interface PublishAccess {
  canManage: boolean
  canPreview: boolean
  canPublish: boolean
  canMass: boolean
  canSelect: boolean
  canDelete: boolean
  service: boolean
}

export function publishAccess(workspace: WorkspaceDetail, caps?: Capabilities): PublishAccess {
  const canManage = workspace.permissions.includes('oa.content.manage')
  const mayMass = workspace.permissions.includes('oa.mass.send')
  const wxPublish = !!caps?.publish?.available
  const wxMass = wxPublish && !!caps?.mass?.available
  const canMass = mayMass && wxMass
  const service = !!caps?.service_account && !!caps?.verified
  return {
    canManage, canMass, service,
    canPublish: workspace.permissions.includes('oa.publish') && wxPublish,
    canSelect: service && canMass && workspace.permissions.includes('oa.fans.view'),
    canDelete: workspace.permissions.includes('oa.publish.delete') && wxPublish,
    canPreview: canManage && wxMass,
  }
}

export interface Contact { name: string; type: '微信号' | 'OpenID'; value: string }
export interface MassConfig { contacts_version?: number; speed?: number; allow_reprint?: boolean; contacts?: Contact[] }
export const speeds = [80, 60, 45, 30, 10]
export const speedText = (speed?: number) => speed == null ? '微信未返回' : speeds[speed] + ' 万人 / 分钟'
export const reprintText = (allow?: boolean) => allow ? '获准转载时继续' : '发现转载时停止'

export function contactExists(contacts: Contact[], entry: Contact, index: number) {
  return contacts.some((item, i) => i !== index && item.type === entry.type && item.value === entry.value.trim())
}

export type Audience = { kind: 'all' } | { kind: 'tag'; tag_id: string } |
  { kind: 'filter'; include: string[]; exclude: string[]; match_all: boolean } | { kind: 'openids'; openids: string[] }

export function parseIDs(value: string) {
  return [...new Set(value.split(/[\s,，]+/).filter(Boolean))]
}

export function audienceFromTags(tags: FanTag[], include: string[], exclude: string[], match_all: boolean): Audience | undefined {
  if (!include.length || [...include, ...exclude].some(id => !tags.some(t => t.id === id && !t.pending))) return
  const tag = tags.find(t => t.id === include[0])
  if (include.length === 1 && !exclude.length && tag?.wx_id) return { kind: 'tag', tag_id: tag.wx_id }
  return { kind: 'filter', include, exclude, match_all }
}

// DatePicker uses local wall time. Keep its fields on Beijing time and submit an explicit offset.
export function beijingTime(value: string | number = Date.now()) {
  return dayjs(new Date(new Date(value).getTime() + 8 * 3600000).toISOString().slice(0, 16))
}
export const scheduleValue = (time: Dayjs) => time.format('YYYY-MM-DDTHH:mm') + ':00+08:00'
export const timeText = (value?: string) => value ? beijingTime(value).format('YYYY-MM-DD HH:mm') : '—'

export const actionLabels = { reschedule: '改期', run: '立即执行', cancel: '取消定时', resume: '继续发送', stop: '终止任务' }
export type TaskAction = keyof typeof actionLabels
export function actionOptions(status: PublishJob['status']): TaskAction[] {
  if (status === 'pending') return ['reschedule', 'run', 'cancel']
  if (status === 'paused') return ['resume', 'stop']
  return []
}

export function taskBody(action: TaskAction, version: number, time?: Dayjs, now = Date.now()) {
  if (action !== 'reschedule') return { action, version }
  if (time && Date.parse(scheduleValue(time)) > now) return { action, version, scheduled_at: scheduleValue(time) }
}

export const batchProgress = (job: PublishJob) => {
  if (!job.batches?.length) return ''
  return `完成 ${job.batches.filter(b => b.status === 'succeeded').length} / ${job.batches.length} 批`
}
