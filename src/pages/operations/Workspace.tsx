import { EditOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import { Button, Dropdown, Select } from 'antd'
import { useEffect, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import type { WorkspaceOperator } from '../../lib/api'
import { contentPath, platformDraftEditorPath, watchContent } from '../../lib/officialContent'
import { cards, dayFormat, type Card, type Metric, type Overview, type Topic, type Account } from '../../lib/operations'
import { useRequest } from '../../lib/useRequest'
import { oaPath, operationsPath, type WorkspaceTarget } from '../../routes'
import { Loading, RequestError } from '../../ui'
import { beijingTime } from '../officialContent/publishing'
import { Board } from './Board'
import { Home } from './Home'
import { Calendar, ChangeDate, type Change } from './Calendar'
import { TopicForm, type TopicEdit } from './TopicForm'
import { Details } from './Details'
import './operations.css'

export type View = {
  target: WorkspaceTarget
  today: string
  accounts: Account[]
  items: Card[]
  open: (c: Card) => void
  edit: boolean
}
export function AccountName({ account }: { account?: Account }) {
  return (
    <span className="op-account">
      {account ? (
        <>
          {account.head_img ? (
            <img src={account.head_img} alt="" referrerPolicy="no-referrer" />
          ) : (
            <i>{(account.name || account.appid).slice(0, 1)}</i>
          )}
          <span>{account.name || account.appid}</span>
        </>
      ) : (
        '未分配'
      )}
    </span>
  )
}
export function CardTitle({ card }: { card: Card }) {
  const n = (card.job ?? card.draft)?.count ?? 0
  return (
    <strong title={card.title}>
      {card.title}
      {n > 1 && <small> · {n} 篇</small>}
    </strong>
  )
}

export function OperationsWorkspace({
  operator,
  target,
  revision,
  refresh,
  heading,
  accountId,
}: {
  operator: Pick<WorkspaceOperator, 'permissions' | 'accounts'>
  accountId?: string
  target: WorkspaceTarget
  revision: number
  refresh: () => void
  heading?: ReactNode
}) {
  const [filter, setFilter] = useState('')
  const [search, setSearch] = useState('')
  const [progress, setProgress] = useState('')
  const [selected, setSelected] = useState('')
  const [form, setForm] = useState<TopicEdit>()
  const [change, setChange] = useState<Change>()
  const [month, setMonth] = useState(false)
  const [date, setDate] = useState(() => beijingTime().format(dayFormat))
  const [day, setDay] = useState('')
  const [focus, setFocus] = useState<HTMLElement | null>(null)
  const navigate = useNavigate()
  const { tid } = target
  const { permissions, accounts } = operator
  const today = beijingTime().format(dayFormat)
  const edit = !!permissions?.includes('oa.content.manage')
  const publish = permissions?.some((p) => p === 'oa.publish' || p === 'oa.mass.send')
  const stats = permissions?.includes('oa.analytics.view')
  const scope = { workspace: tid, revision, keepData: true }
  const [overview, reload] = useRequest<Overview>('/overview', scope)
  useEffect(() => {
    const subscriptions = accounts.map(({ appid }) =>
      watchContent(contentPath(tid, appid), (view) => {
        if (view === 'drafts') reload()
      }),
    )
    return () => subscriptions.forEach((unsubscribe) => unsubscribe())
  }, [accounts, tid, reload])
  const [performance, retry] = useRequest<Metric[]>(stats ? '/performance' : null, scope)
  const metrics = stats && performance.status === 'success' ? performance.data : undefined
  const statsPanel = !stats ? null : performance.status === 'loading' ? (
    <Loading />
  ) : performance.status === 'error' ? (
    <RequestError error={performance.error} retry={retry} />
  ) : null
  const all = overview.status === 'success' ? cards(overview.data) : []
  const visible = accounts.filter((a) => !filter || a.appid === filter)
  const items = all.filter((c) => !filter || c.appid === filter)
  const card = all.find((c) => c.key === selected)
  const open = (c: Card) => {
    if (!selected) setFocus(document.activeElement as HTMLElement)
    setSelected(c.key)
  }
  const view = { target, today, accounts: visible, items, edit, open }
  const startTopic = (date = '', appid = filter) => setForm({ date, appid })
  const actions = (
    <div className="op-actions">
      {edit && (
        <>
          <Button
            icon={<EditOutlined />}
            disabled={!visible.length}
            onClick={() => setForm({ writing: true, appid: filter })}
          >
            写图文
          </Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => startTopic()}>
            记选题
          </Button>
        </>
      )}
    </div>
  )
  function closeDetails() {
    setSelected('')
    focus?.focus({ preventScroll: true })
  }
  const panel =
    overview.status === 'loading' ? (
      <Loading />
    ) : overview.status === 'error' ? (
      <RequestError error={overview.error} retry={reload} />
    ) : null
  const controls = (
    <div className="top-bar-actions">
      {publish && visible.length > 0 && (
        <Dropdown
          trigger={['click']}
          menu={{
            items: visible.map((a) => ({
              key: a.appid,
              label: (
                <a
                  target="_blank"
                  rel="noopener"
                  href={oaPath({ tid, appid: a.appid, page: 'content/wechat-drafts' })}
                >
                  <AccountName account={a} />
                </a>
              ),
            })),
          }}
        >
          <Button>微信草稿发布</Button>
        </Dropdown>
      )}
      <Select
        aria-label="筛选公众号"
        style={{ width: 178 }}
        value={filter}
        onChange={setFilter}
        options={[
          { value: '', label: '全部公众号' },
          ...accounts.map((a) => ({ value: a.appid, label: <AccountName account={a} /> })),
        ]}
      />
      <Button type="text" icon={<ReloadOutlined />} aria-label="刷新运营数据" onClick={refresh} />
    </div>
  )
  const Container = accountId ? 'section' : 'main'
  return (
    <>
      {!accountId && <header className="top-bar">{heading}{controls}</header>}
      <Container className={accountId ? 'operations' : 'work-main operations'}>
        {accountId && <div className="op-tools">{controls}</div>}
        {!accounts.length && <p className="op-blank">暂无可访问的公众号</p>}
        {target.page === 'workspace' ? (
          <Home
            topicsPath={operationsPath({ tid, page: 'workspace/topics' }, accountId)}
            {...view}
            actions={actions}
            panel={panel}
            day={day || today}
            onDay={setDay}
            calendar={() => {
              setDate(day || today)
              void navigate(operationsPath({ tid, page: 'workspace/calendar' }, accountId))
            }}
            metrics={stats ? metrics?.filter((m) => !filter || m.appid === filter) ?? [] : undefined}
            statsPanel={statsPanel}
          />
        ) : target.page === 'workspace/topics' ? (
          <>
            {statsPanel}
            <Board
              {...view}
              actions={actions}
              search={search}
              onSearch={setSearch}
              progress={progress}
              onProgress={setProgress}
              panel={panel}
              metrics={metrics}
              change={setChange}
            />
          </>
        ) : (
          <Calendar
            {...view}
            actions={actions}
            date={date}
            onDate={setDate}
            month={month}
            setMonth={setMonth}
            panel={panel}
            create={startTopic}
            change={setChange}
          />
        )}
      </Container>
      {card && (
        <Details
          key={card.key}
          {...view}
          accounts={accounts}
          items={all}
          revision={revision}
          card={card}
          close={closeDetails}
          change={setChange}
          metrics={metrics}
          statsPanel={statsPanel}
          manage={(topic: Topic) => setForm({ topic, appid:card.appid })}
        />
      )}
      {form && (
        <TopicForm
          target={target}
          accounts={form.topic && form.appid?[]:accounts}
          single={!!form.topic && !!form.appid}
          initial={form}
          close={() => setForm(undefined)}
          saved={() => {
            reload()
            if (form.topic) closeDetails()
          }}
          write={(appid) => void navigate(platformDraftEditorPath(contentPath(tid, appid)))}
        />
      )}
      {change && (
        <ChangeDate
          tid={tid}
          change={change}
          account={accounts.find((a) => a.appid === change.card.appid)!}
          close={() => setChange(undefined)}
          saved={(date) => {
            reload()
            change.onSaved?.(date)
            if (target.page === 'workspace/calendar' && date) setDate(date)
          }}
        />
      )}
    </>
  )
}
