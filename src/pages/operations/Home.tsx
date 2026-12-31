import dayjs from 'dayjs'
import { CalendarOutlined, FileTextOutlined } from '@ant-design/icons'
import { Button } from 'antd'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { metricValue, weekDays, type Card, type Metric } from '../../lib/operations'
import { oaPath } from '../../routes'
import { AccountName, CardTitle, type View } from './Workspace'

export const week = ['一', '二', '三', '四', '五', '六', '日']
function priority(c: Card, today: string) {
  if (c.stage === '需要处理') return 0
  if (c.stage === '创作中' || c.stage === '选题池') {
    if (c.date && c.date < today) return 1
    if (c.date === today) return 2
    if (c.draft && !c.draft.locked) return 3
  }
  return 4
}
export function Home({
  actions,
  panel,
  accounts,
  items,
  target,
  today,
  day,
  onDay,
  calendar,
  open,
  metrics,
  statsPanel,
}: View & {
  actions: ReactNode
  panel: ReactNode
  day: string
  onDay: (day: string) => void
  calendar: () => void
  metrics?: Metric[]
  statsPanel: ReactNode
}) {
  const todo = items
    .filter((c) => priority(c, today) < 4)
    .sort(
      (a, b) =>
        priority(a, today) - priority(b, today) ||
        (priority(a, today) === 3 ? (b.draft?.updated_at ?? '').localeCompare(a.draft?.updated_at ?? '') : 0),
    )
  const todayItems = items.filter((c) => c.date === day)
  const account = (id: string) => accounts.find((a) => a.appid === id)
  return (
    <>
      <div className="op-tools">
        <h1>{dayjs(today).format('M 月 D 日')}</h1>
        <span className="subtle">
          星期{week[(dayjs(today).day() + 6) % 7]} · {today.slice(0, 4)} 年
        </span>
        {actions}
      </div>
      {panel || (
        <div className="op-duo">
          <section className="op-panel">
            <h2>
              待处理 <small>{todo.length}</small>
              <Link to={oaPath({ ...target, page: 'workspace/topics' })}>查看选题 ›</Link>
            </h2>
            {todo.slice(0, 5).map((c) => (
              <button key={c.key} className="op-row" onClick={() => open(c)}>
                <FileTextOutlined className="op-art" />
                <span>
                  <CardTitle card={c} />
                  <span className="op-meta">
                    <AccountName account={account(c.appid)} />
                    {c.label}
                  </span>
                </span>
                <small className={priority(c, today) < 2 ? 'op-warn' : ''}>
                  {c.date && c.date < today && !c.job ? '已过期 · ' : ''}
                  {c.date ? c.date.slice(5) : '待排期'}
                </small>
              </button>
            ))}
            {!todo.length && <p className="op-blank">暂无待处理事项</p>}
          </section>
          <section className="op-panel">
            <h2>
              {day === today ? '今日' : dayjs(day).format('M 月 D 日')}排期
              <Button type="link" onClick={calendar}>
                <CalendarOutlined />
                运营日历 ›
              </Button>
            </h2>
            <div className="op-week">
              {weekDays(today).map((d, i) => (
                <button key={d} aria-pressed={d === day} onClick={() => onDay(d)}>
                  <small>周{week[i]}</small>
                  {dayjs(d).date()}
                  <i hidden={!items.some((c) => c.date === d)} />
                </button>
              ))}
            </div>
            {todayItems.map((c) => (
              <button key={c.key} className="op-row" onClick={() => open(c)}>
                <b>{c.time || '计划'}</b>
                <span>
                  <CardTitle card={c} />
                  <AccountName account={account(c.appid)} />
                </span>
                <small>{c.label}</small>
              </button>
            ))}
            {!todayItems.length && <p className="op-blank">当日暂无排期</p>}
          </section>
        </div>
      )}
      {metrics && (
        <section className="op-panel">
          <h2>近期图文表现</h2>
          {statsPanel ||
            (metrics.length ? (
              <table>
                <thead>
                  <tr>
                    {['序号', '图文', '公众号', '统计日', '阅读人数', '分享人数', '阅读后关注'].map((t) => (
                      <th key={t}>{t}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {metrics.slice(0, 10).map((m, i) => (
                    <tr key={m.appid + ':' + m.msgid}>
                      <td>{i + 1}</td>
                      <td>
                        <Link to={oaPath({ tid: target.tid, appid: m.appid, page: 'analytics' })}>
                          {m.title || '未命名图文'}
                        </Link>
                      </td>
                      <td>
                        <AccountName account={account(m.appid)} />
                      </td>
                      <td>{m.stat_date || '待更新'}</td>
                      <td>{metricValue(m.read_user)}</td>
                      <td>{metricValue(m.share_user)}</td>
                      <td>{metricValue(m.read_subscribe_user)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="op-blank">统计待更新</p>
            ))}
        </section>
      )}
    </>
  )
}
