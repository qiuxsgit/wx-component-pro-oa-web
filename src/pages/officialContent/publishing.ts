import dayjs, { type Dayjs } from 'dayjs'
import utc from 'dayjs/plugin/utc'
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

dayjs.extend(utc)

export function beijingTime(value: string | number = Date.now()) {
  // Keep Beijing wall-clock fields in UTC mode so browser DST cannot skip an hour.
  return dayjs.utc(value).add(8, 'hour')
}

export interface ScheduleFields { date: string; hour?: number; minute?: number }

export function scheduleFields(value: Dayjs | string): ScheduleFields {
  const time = typeof value === 'string' ? beijingTime(value) : value
  // A persisted Go timestamp can contain fractions smaller than a JS millisecond.
  const fractional = typeof value === 'string' ? /\.\d*[1-9]/.test(value) : time.millisecond()
  return {
    date: time.format('YYYY-MM-DD'), hour: time.hour(),
    minute: time.minute() % 5 || time.second() || fractional ? undefined : time.minute(),
  }
}

export function scheduleWindow(now = beijingTime()) {
  const floor = now.startOf('minute').subtract(now.minute() % 5, 'minute')
  const first = floor.add(5, 'minute')
  const last = floor.add(1, 'month')
  const start = first.format('YYYY-MM-DD HH:mm')
  const end = last.format('YYYY-MM-DD HH:mm')
  function allows(date: string, hour?: number, minute?: number) {
    const key = scheduleText({ date, hour, minute })
    return key >= start.slice(0, key.length) && key <= end.slice(0, key.length)
  }
  return { first, last, allows }
}

export const twoDigits = (value: number) => String(value).padStart(2, '0')

export function scheduleText({ date, hour, minute }: ScheduleFields) {
  if (hour == null) return date
  return date + ' ' + twoDigits(hour) + (minute == null ? '' : ':' + twoDigits(minute))
}

export function scheduleValue({ date, hour, minute }: ScheduleFields, now = Date.now()) {
  if (hour == null || minute == null || minute % 5 !== 0) return
  const stamp = scheduleText({ date, hour, minute }).replace(' ', 'T') + ':00+08:00'
  if (beijingTime(stamp).format('YYYY-MM-DDTHH:mm:ss') + '+08:00' !== stamp) return
  if (scheduleWindow(beijingTime(now)).allows(date, hour, minute)) return stamp
}

export const timeText = (value?: string) => value ? beijingTime(value).format('YYYY-MM-DD HH:mm') : '—'

export const actionLabels = { reschedule: '改期', run: '立即执行', cancel: '取消定时', resume: '继续发送', stop: '终止任务' }
export type TaskAction = keyof typeof actionLabels
export function actionOptions(status: PublishJob['status']): TaskAction[] {
  if (status === 'pending') return ['reschedule', 'run', 'cancel']
  if (status === 'paused') return ['resume', 'stop']
  return []
}

export function taskBody(action: TaskAction, version: number, time?: ScheduleFields, now = Date.now()) {
  if (action !== 'reschedule') return { action, version }
  const scheduled_at = time && scheduleValue(time, now)
  if (scheduled_at) return { action, version, scheduled_at }
}

export const batchProgress = (job: PublishJob) => {
  if (!job.batches?.length) return ''
  return `完成 ${job.batches.filter(b => b.status === 'succeeded').length} / ${job.batches.length} 批`
}
