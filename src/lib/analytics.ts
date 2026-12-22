export const labels = {
  read_user: '阅读人数',
  share_user: '分享人数',
  collection_user: '收藏人数',
  comment_count: '留言条数',
  send_page_count: '发布篇数',
}
export type Metric = keyof typeof labels
export type Measurement = number | undefined
export type Day = Partial<Record<Metric, number>> & {
  read_user_source?: { scene_desc: string; user_count: number | null }[]
}
export type Article = {
  msgid: string
  date: string
  title: string
  publish_type: number | null
  total: Day & { stat_date?: string; read_finish_rate?: number; read_avg_activetime?: number; read_subscribe_user?: number }
  trend?: Record<string, Day>
}
export const counts = { total_count: '目标', filter_count: '过滤后', sent_count: '成功', error_count: '失败' }
export type Count = keyof typeof counts
export type Delivery = Partial<Record<Count, number>>
export type Mass = {
  id: string
  date: string
  title: string
  target: string
  msg_data_id: string
  batches: (Delivery & { index: number })[]
}
export type Report = {
  end: string
  days: Record<string, Day>
  articles: Article[]
  mass: Mass[]
  running: boolean
  delayed: boolean
  missing: boolean
  error?: string
  blocked?: string
}

export function summarize(days: (Day | undefined)[], key: Metric) {
  if (!days.length) return
  let sum = 0
  for (const day of days) {
    const value = day?.[key]
    if (value == null) return
    sum += value
  }
  return labels[key].endsWith('人数') ? sum / days.length : sum
}

export function deliveryTotals(batches: Delivery[]) {
  const sums: Delivery = {}
  for (const key of Object.keys(counts) as Count[]) {
    if (batches.length && batches.every((b) => b[key] != null)) {
      sums[key] = batches.reduce((sum, b) => sum + b[key]!, 0)
    }
  }
  return sums
}

export function sources(days: (Day | undefined)[]) {
  const names = new Set(days.flatMap((day) => day?.read_user_source?.map((s) => s.scene_desc) ?? []))
  names.delete('全部')
  return [...names]
    .map((name) => {
      const data = days.map((day) => ({
        read_user: day?.read_user_source?.find((s) => s.scene_desc === name)?.user_count ?? undefined,
      }))
      return { name, value: summarize(data, 'read_user') }
    })
    .sort((a, b) => (b.value ?? -1) - (a.value ?? -1))
}

export const display = (n: Measurement, unit = '') =>
  n == null ? '—' : n.toLocaleString('zh-CN', { maximumFractionDigits: 1 }) + unit
