import { AppstoreOutlined, CalendarOutlined, SearchOutlined } from '@ant-design/icons'
import { Input, Select } from 'antd'
import dayjs from 'dayjs'
import { useState, type ReactNode } from 'react'
import { dayFormat, metricValue, mode, sequence, stages, type Card, type Metric } from '../../lib/operations'
import { AccountName, CardTitle, type View } from './Workspace'
import { ScheduledMonth, type Change } from './Calendar'
import { week } from './Home'

function History({ items, today, accounts }: Pick<View, 'items' | 'today' | 'accounts'>) {
  const days = sequence(dayjs(today).subtract(6, 'day').format(dayFormat), 7)
  const done = items.filter((c) => c.stage === '已完成' && days.includes(c.date))
  return (
    <div className="op-history">
      <div>
        <b>近 7 天发布</b>
        <small>
          {done.length} 组 · {new Set(done.map((c) => c.appid)).size} 个号
        </small>
      </div>
      {days.map((date) => (
        <div key={date}>
          <div className="op-line">
            <b>{date.slice(5).replace('-', '/')}</b>
            <small>{date === today ? '今天' : '周' + week[(dayjs(date).day() + 6) % 7]}</small>
          </div>
          {accounts.map((a) => {
            const n = done.filter((c) => c.date === date && c.appid === a.appid).length
            return n ? (
              <span key={a.appid}>
                {a.name || a.appid}
                {n > 1 ? ' ×' + n : ''}
              </span>
            ) : null
          })}
          {!done.some((c) => c.date === date) && <small>—</small>}
        </div>
      ))}
    </div>
  )
}

export function Board({
  actions,
  search,
  onSearch,
  progress,
  onProgress,
  panel,
  metrics,
  change,
  ...view
}: View & {
  actions: ReactNode
  search: string
  onSearch: (value: string) => void
  progress: string
  onProgress: (value: string) => void
  panel: ReactNode
  metrics?: Metric[]
  change: (v: Change) => void
}) {
  const [trigger, setTrigger] = useState<HTMLButtonElement>()
  const filtered = view.items.filter(
    (c) =>
      (!progress || c.stage === progress) &&
      [c.title, c.topic?.title, ...((c.job ?? c.draft)?.titles ?? [])]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  )
  const scheduled = filtered.filter((c) => c.stage === '已定时')
  function ticket(c: Card) {
    const metric = c.job?.msg_data_id
      ? metrics?.find((m) => m.appid === c.appid && m.msgid === c.job?.msg_data_id + '_1')
      : undefined
    return (
      <button className="op-ticket" key={c.key} onClick={() => view.open(c)}>
        <span className="op-line">
          <AccountName account={view.accounts.find((a) => a.appid === c.appid)} />
          <small>
            {c.date
              ? (c.time ? '' : '计划 ') + c.date.slice(5).replace('-', '/') + ' ' + c.time
              : c.appid
                ? '待排期'
                : ''}
          </small>
        </span>
        <CardTitle card={c} />
        {c.topic && c.topic.title !== c.title && <small>{c.topic.title}</small>}
        <span className="op-line">
          <span className="op-label">{c.label}</span>
          {c.job && <small>{mode(c.job)}</small>}
        </span>
        {metrics && c.stage === '已完成' && (
          <small>
            阅读 {metricValue(metric?.read_user)} · 分享 {metricValue(metric?.share_user)}
          </small>
        )}
      </button>
    )
  }
  return (
    <>
      <div className="op-tools">
        <h2>
          <AppstoreOutlined /> 创作看板
        </h2>
        <Select
          aria-label="筛选进度"
          value={progress}
          onChange={onProgress}
          options={['', ...stages].map((s) => ({ label: s || '全部进度', value: s }))}
        />
        <Input
          prefix={<SearchOutlined />}
          aria-label="搜索选题或稿件"
          placeholder="搜索选题或稿件"
          value={search}
          allowClear
          onChange={(e) => onSearch(e.target.value)}
        />
        {actions}
      </div>
      {panel || (
        <>
          <History {...view} />
          {['需要处理', '处理中'].map((s) => {
            const list = filtered.filter((c) => c.stage === s)
            return (
              list.length > 0 && (
                <section key={s} className="op-review" data-stage={s}>
                  <h2>
                    {s} · {list.length}
                  </h2>
                  {list.map(ticket)}
                </section>
              )
            )
          })}
          <div className="op-board">
            {stages.slice(0, 4).map((s) => {
              const lane = filtered.filter((c) => c.stage === s)
              if (s === '已完成') lane.reverse()
              return (
                <section key={s} data-stage={s}>
                  <h2>
                    <i />
                    {s}
                    <small>{lane.length}</small>
                    {s === '已定时' && (
                      <button className="op-shortcut" onClick={(e) => setTrigger(e.currentTarget)}>
                        <CalendarOutlined /> 查看月历
                      </button>
                    )}
                  </h2>
                  {lane.map(ticket)}
                  {!lane.length && (
                    <div className="op-blank">
                      {search ? '无匹配结果' : '暂无' + s + (s === '选题池' ? '内容' : '稿件')}
                    </div>
                  )}
                </section>
              )
            })}
          </div>
          {trigger && (
            <ScheduledMonth
              {...view}
              items={scheduled}
              change={change}
              close={() => {
                setTrigger(undefined)
                trigger.focus({ preventScroll: true })
              }}
            />
          )}
        </>
      )}
    </>
  )
}
