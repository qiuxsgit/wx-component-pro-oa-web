import { LeftOutlined, RightOutlined, PlusOutlined } from '@ant-design/icons'
import { Button, DatePicker, Modal, Segmented } from 'antd'
import dayjs from 'dayjs'
import { Fragment, useState, type ReactNode } from 'react'
import { api, ApiError, oaAPI } from '../../lib/api'
import { contentPath } from '../../lib/officialContent'
import { canMove, dayFormat, mode, monthDays, nextMonth, weekDays, type Card, type Account } from '../../lib/operations'
import { ConfirmAction } from '../officialContent/ContentActions'
import { Schedule } from '../officialContent/Schedule'
import { scheduleFields, taskBody } from '../officialContent/publishing'
import { AccountName, CardTitle, type View } from './Workspace'
import { week } from './Home'

export type Change = { card: Card; date?: string; cancel?: boolean; onSaved?: (date: string) => void }

export function ChangeDate({
  tid,
  account,
  change,
  saved,
  close,
}: {
  tid: string
  account: Account
  change: Change
  saved: (date: string) => void
  close: () => void
}) {
  const { card, cancel } = change
  const { job, plan, appid, draft } = card
  const [date, setDate] = useState(change.date ?? card.date)
  const [time, setTime] = useState(() => ({
    ...(job?.scheduled_at && scheduleFields(job.scheduled_at)),
    date,
  }))
  const title = job ? (cancel ? '取消定时' : '调整时间') : '安排计划日'
  return (
    <ConfirmAction
      title={title}
      okText={cancel ? '确认取消' : job ? '保存时间' : '保存计划'}
      danger={cancel}
      onClose={close}
      run={async () => {
        if (job) {
          const body = taskBody(cancel ? 'cancel' : 'reschedule', job.version, time)
          if (!body) throw new ApiError('请重新选择未来一个月内的五分钟整档。', 400)
          await api(`${contentPath(tid, appid)}/publish-jobs/${job.id}/action`, { method: 'POST', body })
          saved(cancel ? '' : time.date)
        } else {
          if (!date && !plan?.date) throw new ApiError('请选择计划日。', 400)
          await oaAPI({ tid, page: 'workspace' }, '/plans/date', {
            method: 'PUT',
            body: JSON.stringify({
              appid,
              id: plan?.id,
              draft_id: plan ? undefined : draft?.id,
              date,
              version: plan?.version ?? '0',
            }),
          })
          saved(date)
        }
      }}
    >
      <div className="op-form">
        <AccountName account={account} />
        <CardTitle card={card} />
        {job ? (
          <>
            <span>
              {mode(job)} · {card.date} {card.time} 北京时间 {job.audience}
            </span>
            {cancel ? <span>取消后将不再按该时间提交微信。</span> : <Schedule value={time} onChange={setTime} />}
          </>
        ) : (
          <div className="op-line">
            <DatePicker aria-label="计划日" placeholder="选择计划日" style={{ width: 172 }}
              value={date ? dayjs(date) : null} onChange={(d) => setDate(d?.format(dayFormat) ?? '')} />
            {plan?.date && <Button onClick={() => setDate('')}>清除计划日</Button>}
          </div>
        )}
      </div>
    </ConfirmAction>
  )
}

export function ScheduledMonth({
  today,
  accounts,
  items,
  change,
  close,
}: View & { change: (v: Change) => void; close: () => void }) {
  const choices = [today.slice(0, 7), nextMonth(today, 1).slice(0, 7)]
  const [month, setMonth] = useState(
    () => items.find((c) => choices.includes(c.date.slice(0, 7)))?.date.slice(0, 7) ?? choices[0],
  )
  const [key, setKey] = useState('')
  const current = items.filter((c) => c.date.startsWith(month))
  const selected = current.find((c) => c.key === key) ?? current[0]
  function onSaved(day: string) {
    if (day) {
      setMonth(day.slice(0, 7))
      setKey(selected.key)
    }
  }
  return (
    <Modal
      open
      centered
      title="平台定时月历"
      width="min(1090px,95vw)"
      footer={null}
      onCancel={close}
      styles={{ body: { maxHeight: '76vh', overflow: 'auto' } }}
    >
      <div className="operations">
        <div className="op-tools">
          <Segmented
            value={month}
            onChange={(m) => {
              setMonth(m)
              setKey('')
            }}
            options={choices.map((m) => ({
              value: m,
              label: m + ' · ' + items.filter((c) => c.date.startsWith(m)).length + ' 组',
            }))}
          />
          <small>北京时间</small>
        </div>
        {selected && selected.job ? (
          <div className="op-selected">
            <AccountName account={accounts.find((a) => a.appid === selected.appid)} />
            <div>
              <CardTitle card={selected} />
              <p>
                {selected.date} {selected.time} · {mode(selected.job)} {selected.job.audience}
              </p>
            </div>
            {selected.job.can_control && (
              <div className="op-actions">
                <Button type="primary" onClick={() => change({ card: selected, onSaved })}>
                  调整时间
                </Button>
                <Button danger onClick={() => change({ card: selected, cancel: true, onSaved })}>
                  取消定时
                </Button>
              </div>
            )}
          </div>
        ) : (
          <p className="op-blank">本月暂无定时任务</p>
        )}
        <div className="op-grid">
          {week.map((d) => (
            <b key={d}>周{d}</b>
          ))}
          {monthDays(month + '-01').map((d) => (
            <div className="op-cell" data-out={!d.startsWith(month)} data-now={d === today} key={d}>
              <b>{dayjs(d).date()}</b>
              {current
                .filter((c) => c.date === d)
                .map((c) => (
                  <button
                    key={c.key}
                    className="op-event"
                    aria-pressed={selected?.key === c.key}
                    onClick={() => setKey(c.key)}
                  >
                    <span>
                      {c.time} · {accounts.find((a) => a.appid === c.appid)?.name || c.appid}
                    </span>
                    <CardTitle card={c} />
                  </button>
                ))}
            </div>
          ))}
        </div>
      </div>
    </Modal>
  )
}

export function Calendar({
  today,
  date,
  onDate,
  accounts,
  month,
  setMonth,
  actions,
  panel,
  items,
  open,
  create,
  edit,
  change,
}: View & {
  date: string
  onDate: (d: string) => void
  month: boolean
  setMonth: (m: boolean) => void
  actions: ReactNode
  panel: ReactNode
  create: (d: string, app?: string) => void
  change: (v: Change) => void
}) {
  const [drag, setDrag] = useState<Card>()
  const [waiting, setWaiting] = useState(false)
  const days = month ? monthDays(date) : weekDays(date)
  const unscheduled = items.filter((c) => !c.date && c.appid)
  const move = (step: number) => onDate(month ? nextMonth(date, step) : dayjs(date).add(step, 'week').format(dayFormat))
  function event(c: Card, showAccount: boolean) {
    return (
      <button
        key={c.key}
        className="op-event"
        data-stage={c.stage}
        draggable={canMove(c)}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'move'
          e.dataTransfer.setData('text/plain', c.key)
          setDrag(c)
        }}
        onDragEnd={() => setDrag(undefined)}
        onClick={() => open(c)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && canMove(c)) {
            e.preventDefault()
            change({ card: c })
          }
        }}
      >
        <span className="op-event-meta">
          <time>{c.time || '计划'}</time>
          {showAccount ? (
            <span>{accounts.find((a) => a.appid === c.appid)?.name || c.appid}</span>
          ) : (
            <span className="op-status">{c.label}</span>
          )}
        </span>
        <CardTitle card={c} />
      </button>
    )
  }
  function cell(day: string, app?: string) {
    const allowed = drag && (!app || app === drag.appid) && drag.date !== day
    return (
      <div
        className="op-cell"
        key={day}
        data-out={month && !day.startsWith(date.slice(0, 7))}
        data-now={day === today}
        data-drop={!!allowed}
        onDragOver={(e) => {
          if (allowed) e.preventDefault()
        }}
        onDrop={(e) => {
          e.preventDefault()
          if (allowed && drag) change({ card: drag, date: day })
          setDrag(undefined)
        }}
      >
        <div className="op-line">
          {month && <b>{dayjs(day).date()}</b>}
          {edit && (
            <button aria-label={day + (app ?? '') + '记选题'} onClick={() => create(day, app)}>
              <PlusOutlined />
            </button>
          )}
        </div>
        {items.filter((c) => c.date === day && (!app || app === c.appid)).map((c) => event(c, month))}
      </div>
    )
  }
  return (
    <>
      <div className="op-tools">
        <Button aria-label="上期" icon={<LeftOutlined />} onClick={() => move(-1)} />
        <h2>{dayjs(date).format('YYYY 年 M 月')}</h2>
        <Button aria-label="下期" icon={<RightOutlined />} onClick={() => move(1)} />
        <Button onClick={() => onDate(today)}>今天</Button>
        <Segmented value={month ? '月' : '周'} options={['周', '月']} onChange={(s) => setMonth(s === '月')} />
        <Button aria-expanded={waiting} onClick={() => setWaiting(!waiting)}>
          待排期 · {unscheduled.length}
        </Button>
        {actions}
      </div>
      {panel || (
        <>
          {waiting && (
            <section className="op-review">
              {unscheduled.length ? unscheduled.map((c) => event(c, true)) : <p>暂无待排期内容</p>}
            </section>
          )}
          <div className={'op-grid' + (month ? '' : ' by-account')}>
            {!month && <b>公众号</b>}
            {week.map((d, i) => (
              <b key={d}>
                周{d} {!month && days[i].slice(5).replace('-', '/')}
              </b>
            ))}
            {month
              ? days.map((d) => cell(d))
              : accounts.map((a) => (
                  <Fragment key={a.appid}>
                    <div className="op-axis">
                      <AccountName account={a} />
                    </div>
                    {days.map((d) => cell(d, a.appid))}
                  </Fragment>
                ))}
          </div>
        </>
      )}
    </>
  )
}
