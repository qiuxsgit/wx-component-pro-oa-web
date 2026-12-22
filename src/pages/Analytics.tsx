import { ReloadOutlined, RightOutlined, SearchOutlined } from '@ant-design/icons'
import { Alert, Button, Checkbox, DatePicker, Empty, Input, Modal, Segmented, Select, Tooltip } from 'antd'
import dayjs from 'dayjs'
import { useEffect, useState } from 'react'
import {
  counts,
  deliveryTotals,
  display,
  labels,
  summarize,
  type Article,
  type Count,
  type Delivery,
  type Mass,
  type Measurement,
  type Metric,
  type Report,
} from '../lib/analytics'
import { api, type ApiPath } from '../lib/api'
import type { WeChatAccount, WorkspaceDetail } from '../lib/model'
import { useRequest } from '../lib/useRequest'
import { Loading, RequestError } from '../ui'
import { Graph, Sources } from './AnalyticsGraph'
import './Analytics.css'

const keys = Object.keys(counts) as Count[]
const metrics = Object.keys(labels) as Metric[]
const datesTo = (end: string, n: number) =>
  Array.from({ length: n }, (_, i) =>
    dayjs(end)
      .subtract(n - 1 - i, 'day')
      .format('YYYY-MM-DD'),
  )
const rangeLabel = (dates: string[]) => dates[0].slice(5) + ' – ' + dates.at(-1)!.slice(5)
const mode = (a: Article) => ['发布并群发', '仅发布'][a.publish_type ?? -1] ?? '未返回'
const percent = (value: Measurement) => (value == null ? '—' : (value * 100).toFixed(1) + '%')
const amount = (value: Measurement) => (value == null ? '未返回' : display(value))
const tabs = ['账号概览', '图文分析', '群发分析']

type Props = { path: ApiPath; workspace: WorkspaceDetail; account: WeChatAccount }
export function Analytics({ path }: Props) {
  return <AnalyticsPage key={path} path={path} />
}

function AnalyticsPage({ path }: Pick<Props, 'path'>) {
  const [status, reload] = useRequest<Report>(`${path}/analytics/report`, { keepData: true })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const running = status.status === 'success' && status.data.running
  useEffect(() => {
    if (!running) return
    const timer = setInterval(reload, 3000)
    return () => clearInterval(timer)
  }, [running, reload])
  async function refresh() {
    if (status.status === 'success' && status.data.blocked) {
      reload()
      return
    }
    setBusy(true)
    setError('')
    try {
      await api(`${path}/analytics/sync`, { method: 'POST' })
      reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : '同步失败，请重试')
    } finally {
      setBusy(false)
    }
  }
  if (status.status === 'loading') return <Loading />
  if (status.status === 'error') return <RequestError error={status.error} retry={reload} />
  const report = status.data
  return <Dashboard key={report.end} report={report} error={error} busy={busy || running} refresh={refresh} />
}

function Dashboard({ report, error, busy, refresh }: { report: Report; error: string; busy: boolean; refresh: () => void }) {
  const end = dayjs(report.end)
  const [tab, choose] = useState(0)
  const [picking, setPicking] = useState(false)
  const [[from, to], setRange] = useState([end.subtract(6, 'day'), end])
  const [query, setQuery] = useState('')
  const [type, setType] = useState(-1)
  const [order, setOrder] = useState('read_user')
  const [detail, setDetail] = useState<Article | Mass>()
  const days = to.diff(from, 'day') + 1
  const dates = datesTo(to.format('YYYY-MM-DD'), days)
  const previous = datesTo(from.subtract(1, 'day').format('YYYY-MM-DD'), days)
  const preset = to.isSame(end, 'day') && [1, 7, 30].includes(days) ? days : 0
  const asOf = Object.keys(report.days).sort().at(-1)
  const mass = tab === 2
  const selectTab = (index: number) => {
    choose(index)
    setQuery('')
    setType(-1)
    setOrder(index === 2 ? 'date' : 'read_user')
  }
  const matches = (item: Article | Mass) => dates.includes(item.date) && item.title.includes(query.trim())
  const articles = report.articles
    .filter((a) => matches(a) && (type === -1 || type === a.publish_type))
    .sort((a, b) => {
      const key = order as 'read_user' | 'share_user' | 'read_finish_rate'
      return order === 'date' ? b.date.localeCompare(a.date) : (b.total[key] ?? -1) - (a.total[key] ?? -1)
    })
  const jobs = report.mass
    .filter(matches)
    .map((job) => ({ ...job, totals: deliveryTotals(job.batches) }))
    .sort((a, b) =>
      order === 'date' ? b.date.localeCompare(a.date) : (b.totals[order as Count] ?? -1) - (a.totals[order as Count] ?? -1),
    )
  const total = deliveryTotals(jobs.map((j) => j.totals))
  const sortOptions = mass
    ? [
        ['date', '按发送日期'],
        ['sent_count', '按成功人数'],
        ['error_count', '按失败人数'],
      ]
    : [
        ['read_user', '按阅读人数'],
        ['share_user', '按分享人数'],
        ['read_finish_rate', '按阅读完成率'],
        ['date', '按发表日期'],
      ]
  const warning = error || report.error || report.blocked
  return (
    <section className="analytics" aria-label="数据分析">
      <div className="flex period">
        <div className="navtabs">
          {tabs.map((name, i) => (
            <button key={name} aria-pressed={tab === i} onClick={() => selectTab(i)}>
              {name}
            </button>
          ))}
        </div>
        <div className="grow" />
        <span className="subtle">{mass ? '发送日期截至 ' + report.end : asOf ? '统计截至 ' + asOf : '尚未同步'} · 北京时间</span>
        <Button icon={<ReloadOutlined />} loading={busy} disabled={!!report.blocked && !mass} onClick={refresh}>
          更新数据
        </Button>
      </div>
      {warning && <Alert type="warning" showIcon title={warning} />}
      {!mass && !warning && (busy || report.delayed || report.missing) && (
        <Alert
          type="info"
          showIcon
          title={
            busy
              ? '正在同步微信统计…'
              : report.delayed
                ? '部分微信数据有延迟，以下为已返回的统计。'
                : '部分日期尚无统计，可点击「更新数据」同步。'
          }
        />
      )}
      <div className="period flex">
        <Segmented
          value={preset}
          options={[
            { value: 1, label: '昨日' },
            { value: 7, label: '近 7 天' },
            { value: 30, label: '近 30 天' },
            { value: 0, label: '自定义' },
          ]}
          onChange={(v) => (v ? setRange([end.subtract(v - 1, 'day'), end]) : setPicking(true))}
        />
        <DatePicker.RangePicker
          open={picking}
          onOpenChange={setPicking}
          allowClear={false}
          value={[from, to]}
          onChange={(v) => {
            if (v?.[0] && v[1]) setRange([v[0], v[1]])
          }}
          disabledDate={(d) => d.isAfter(end, 'day') || d.isBefore(end.subtract(29, 'day'), 'day')}
        />
        <div className="grow" />
        <span className="subtle">
          {['人数按日统计，多日显示日均值', '每篇图文最多统计发表后 30 天', '发送结果以微信回调为准'][tab]}
        </span>
      </div>
      {!tab && <Overview dates={dates} previous={previous} report={report} />}
      {mass && <Summary pairs={[['群发任务', jobs.length + ' 次'], ...keys.map((k) => [counts[k] + '人次', amount(total[k])])]} />}
      <div className="headrow flex">
        <b>{['热门图文', '图文明细', '群发明细'][tab]}</b>
        <span className="subtle">{mass ? '按发送日期筛选' : '按发表日期筛选，累计截至各篇最新统计日'}</span>
        <div className="grow" />
        {!tab ? (
          <Button type="link" size="small" onClick={() => selectTab(1)}>
            查看全部 <RightOutlined />
          </Button>
        ) : (
          <>
            <Input
              style={{ width: 210 }}
              allowClear
              prefix={<SearchOutlined />}
              placeholder="搜索图文标题"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {!mass && (
              <Select
                style={{ width: 132 }}
                value={type}
                onChange={setType}
                options={[
                  { value: -1, label: '全部方式' },
                  { value: 1, label: '仅发布' },
                  { value: 0, label: '发布并群发' },
                ]}
              />
            )}
            <Select
              style={{ width: 145 }}
              value={order}
              onChange={setOrder}
              options={sortOptions.map(([value, label]) => ({ value, label }))}
            />
          </>
        )}
      </div>
      <div className="tablebox">
        <table className="report">
          <thead>
            <tr>
              {(mass
                ? ['序号', '群发图文', '发送日期', '群发对象', ...keys.map((k) => counts[k] + '人数'), '操作']
                : ['序号', '图文标题', '发表日期', '发布方式', '阅读人数', '分享人数', '阅读完成率', '阅读后关注', '操作']
              ).map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(mass ? jobs : articles.slice(0, tab ? undefined : 5)).map((item, i) => (
              <tr key={'id' in item ? item.id : item.msgid}>
                <td>{i + 1}</td>
                <td>
                  <button className="artrow" onClick={() => setDetail(item)}>
                    {item.title || '未返回标题'}
                  </button>
                </td>
                <td>{item.date}</td>
                {'totals' in item ? (
                  <>
                    <td>{item.target}</td>
                    {keys.map((k) => (
                      <td key={k}>{amount(item.totals[k])}</td>
                    ))}
                  </>
                ) : (
                  <>
                    <td>{mode(item)}</td>
                    <td>
                      <b>{display(item.total.read_user)}</b>
                    </td>
                    <td>{display(item.total.share_user)}</td>
                    <td>{percent(item.total.read_finish_rate)}</td>
                    <td>{display(item.total.read_subscribe_user)}</td>
                  </>
                )}
                <td>
                  <Button type="link" size="small" onClick={() => setDetail(item)}>
                    详情
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!(mass ? jobs : articles).length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="所选日期内没有匹配的内容" />}
      </div>
      {detail && (
        <Modal
          title={'batches' in detail ? '群发送达详情' : '单篇图文分析'}
          centered
          open
          width={820}
          footer={null}
          onCancel={() => setDetail(undefined)}
        >
          <div className="analytics detail">
            <b>{detail.title || '未返回标题'}</b>
            {'batches' in detail ? (
              <MassDetail
                job={detail}
                first={report.articles.find((a) => a.msgid === detail.msg_data_id + '_1')}
                open={(a) => {
                  selectTab(1)
                  setDetail(a)
                }}
              />
            ) : (
              <ArticleDetail article={detail} end={report.end} />
            )}
          </div>
        </Modal>
      )}
    </section>
  )
}

function Overview({ dates, previous, report }: { dates: string[]; previous: string[]; report: Report }) {
  const [metric, select] = useState<Metric>('read_user')
  const [compare, setCompare] = useState(true)
  const current = dates.map((d) => report.days[d])
  const prior = previous.map((d) => report.days[d])
  return (
    <>
      <div className="tiles">
        {metrics.map((k) => {
          const value = summarize(current, k)
          const before = summarize(prior, k)
          const delta = value != null && before ? (value / before - 1) * 100 : undefined
          return (
            <button key={k} aria-pressed={metric === k} onClick={() => select(k)}>
              {dates.length > 1 && labels[k].endsWith('人数') ? '日均' : ''}
              {labels[k]}
              <strong>{display(value)}</strong>
              <small>
                较上期{' '}
                {delta == null ? (
                  '—'
                ) : (
                  <b className={delta > 0 ? 'green' : delta < 0 ? 'orange' : ''}>
                    {delta > 0 ? '↑ ' : delta < 0 ? '↓ ' : ''}
                    {Math.abs(delta).toFixed(1)}%
                  </b>
                )}
              </small>
            </button>
          )
        })}
      </div>
      <div className="charts">
        <div className="box">
          <div className="flex">
            <b>{labels[metric]}趋势</b>
            <div className="grow" />
            <span className="legend">
              <i />
              本期
            </span>
            <Checkbox checked={compare} onChange={(e) => setCompare(e.target.checked)}>
              对比上期
            </Checkbox>
          </div>
          <Graph
            title={labels[metric]}
            dates={dates}
            values={current.map((d) => d?.[metric])}
            previous={compare ? prior.map((d) => d?.[metric]) : []}
          />
          <div className="footnote">
            {rangeLabel(dates)}
            {compare && ' 对比 ' + rangeLabel(previous)}
          </div>
        </div>
        <div className="box">
          <div className="flex">
            <b>阅读来源</b>
            <div className="grow" />
            <Tooltip title="同一读者可能通过多个来源访问，人数可能重叠。">
              <span className="subtle">{dates.length > 1 ? '日均' : ''}阅读人数 ⓘ</span>
            </Tooltip>
          </div>
          <Sources days={current} />
        </div>
      </div>
    </>
  )
}

function Summary({ pairs }: { pairs: string[][] }) {
  return (
    <div className="summary">
      {pairs.map(([name, value]) => (
        <div key={name}>
          {name}
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  )
}

function MassDetail({ job, first, open }: { job: Mass; first?: Article; open: (a: Article) => void }) {
  const sums: Delivery = deliveryTotals(job.batches)
  const excluded = sums.total_count != null && sums.filter_count != null ? sums.total_count - sums.filter_count : undefined
  return (
    <>
      <p className="subtle">{job.date} 发布并群发</p>
      <Summary pairs={[['群发对象', job.target], ...keys.map((k) => [counts[k] + '人数', amount(sums[k])])]} />
      <div className="headrow flex">
        <b>分批发送结果</b>
        <span className="subtle">共 {job.batches.length} 批</span>
      </div>
      <div className="tablebox">
        <table className="delivery">
          <thead>
            <tr>
              <th>序号</th>
              <th>批次</th>
              {keys.map((k) => (
                <th key={k}>{counts[k]}人数</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {job.batches.map((b, i) => (
              <tr key={b.index}>
                <td>{i + 1}</td>
                <td>第 {b.index} 批</td>
                {keys.map((k) => (
                  <td key={k}>{amount(b[k])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="subtle">
        {excluded == null ? '微信过滤人数尚未返回。' : '本次有 ' + display(excluded) + ' 人被微信过滤，未计入发送失败人数。'}
        发送结果以微信回调为准。
      </p>
      {first && (
        <div style={{ textAlign: 'right' }}>
          <Button onClick={() => open(first)}>
            查看首篇阅读表现 <RightOutlined />
          </Button>
        </div>
      )}
    </>
  )
}

function ArticleDetail({ article: a, end }: { article: Article; end: string }) {
  const [metric, select] = useState<'read_user' | 'share_user'>('read_user')
  const dates = datesTo(end, dayjs(end).diff(dayjs(a.date), 'day') + 1)
  const { total } = a
  return (
    <>
      <p className="subtle">
        {a.date} {mode(a)} · {total.stat_date ? '统计截至 ' + total.stat_date : '累计统计尚未返回'}
      </p>
      <Summary
        pairs={[
          ['阅读人数', display(total.read_user)],
          ['分享人数', display(total.share_user)],
          ['阅读完成率', percent(total.read_finish_rate)],
          ['平均阅读时长', display(total.read_avg_activetime, ' 分钟')],
          ['阅读后关注', display(total.read_subscribe_user, ' 人')],
        ]}
      />
      <div className="headrow flex">
        <b>每日趋势</b>
        <div className="grow" />
        <Segmented
          options={[
            { label: '阅读人数', value: 'read_user' },
            { label: '分享人数', value: 'share_user' },
          ]}
          value={metric}
          onChange={select}
        />
      </div>
      <Graph title={labels[metric]} dates={dates} values={dates.map((date) => a.trend?.[date]?.[metric])} />
      <div className="headrow flex">
        <b>阅读来源</b>
        <span className="subtle">发表以来，各来源人数可能重叠</span>
      </div>
      <Sources days={[total]} />
    </>
  )
}
