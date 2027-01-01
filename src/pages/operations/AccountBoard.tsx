import { CalendarOutlined } from '@ant-design/icons'
import { Alert, Button, DatePicker, Modal, Space, Spin } from 'antd'
import dayjs from 'dayjs'
import { useEffect, useRef, useState } from 'react'
import { api, errorText, oaAPI, type ApiPath } from '../../lib/api'
import {
  contentQuery,
  platformDraftEditorPath,
  statusLabels,
  watchContent,
  wechatDraftStatus,
  type Article,
} from '../../lib/officialContent'
import type { Topic } from '../../lib/operations'
import { useRequest } from '../../lib/useRequest'
import type { OperationContext } from '../Operations'
import { RequestError, Loading } from '../../ui'
import { ArticleCover } from '../officialContent/ArticleRows'
import { ExternalLink } from '../officialContent/ArticleDetail'
import { beijingTime } from '../officialContent/publishing'
import { TopicForm } from './TopicForm'
import './accountBoard.css'

const lanes = { topics: '选题池', writing: '创作中', scheduled: '已定时', completed: '已完成' }
type Lane = keyof typeof lanes
type BoardItem = Article & {
  id: string
  kind: 'topic' | 'draft' | 'job'
  mode?: string
  count: number
  updated_at: string
  status: string
  scheduled_at?: string
  plan_id?: string
  plan_version?: string
  plan_date?: string
  topic_id?: string
}
type Page = { items: BoardItem[]; total: number; next_cursor?: string }
type Props = Pick<OperationContext, 'workspace' | 'account' | 'path'> & { revision: number; query: string }

export function AccountBoard({ workspace, account, path, revision, query }: Props) {
  const [term, setTerm] = useState(query)
  const [version, refresh] = useState(0)
  const [topic, setTopic] = useState<BoardItem>()
  const [date, setDate] = useState<BoardItem>()
  const edit = workspace.permissions.includes('oa.content.manage')
  useEffect(() => {
    const timer = setTimeout(() => setTerm(query.trim()), 250)
    return () => clearTimeout(timer)
  }, [query])
  useEffect(
    () =>
      watchContent(path, (v) => {
        if (v === 'drafts') refresh((n) => n + 1)
      }),
    [path],
  )
  function saved() {
    setTopic(undefined)
    setDate(undefined)
    refresh((v) => v + 1)
  }
  return (
    <div className="account-board">
      {(Object.keys(lanes) as Lane[])
        .filter((l) => edit || l !== 'topics')
        .map((lane) => (
          <BoardLane
            key={JSON.stringify([path, edit, lane, revision, term, version])}
            path={path}
            lane={lane}
            term={term}
            topic={setTopic}
            schedule={setDate}
          />
        ))}
      {edit && topic && (
        <BoardTopic
          item={topic}
          tid={workspace.tenant_id}
          appid={account.appid}
          path={path}
          close={() => setTopic(undefined)}
          saved={saved}
        />
      )}
      {edit && date && (
        <PlanDate
          item={date}
          tid={workspace.tenant_id}
          appid={account.appid}
          close={() => setDate(undefined)}
          saved={saved}
        />
      )}
    </div>
  )
}

function BoardLane({
  path,
  lane,
  term,
  topic,
  schedule,
}: {
  path: ApiPath
  lane: Lane
  term: string
  topic: (item: BoardItem) => void
  schedule: (item: BoardItem) => void
}) {
  const scroll = useRef<HTMLDivElement>(null)
  const edge = useRef<HTMLDivElement>(null)
  const [items, setItems] = useState<BoardItem[]>([])
  const [total, setTotal] = useState<number>()
  const [cursor, setCursor] = useState('')
  const [next, setNext] = useState<string>()
  const [failure, fail] = useState('')
  const [attempt, retry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void api<Page>(contentQuery(`${path}/board`, { lane, q: term, cursor, limit: 15 }), {
      signal: controller.signal,
    }).then(
      (page) => {
        if (controller.signal.aborted) return
        setTotal(page.total)
        setItems((old) => {
          const keys = new Set(old.map((x) => x.kind + x.id))
          return old.concat(page.items.filter((x) => !keys.has(x.kind + x.id)))
        })
        setNext(page.next_cursor || '')
      },
      (e) => {
        if (!controller.signal.aborted) fail(errorText(e))
      },
    )
    return () => controller.abort()
  }, [attempt, cursor, lane, path, term])
  useEffect(() => {
    const node = edge.current
    if (!next || !node) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return
        observer.disconnect()
        setNext(undefined)
        setCursor(next)
      },
      { root: scroll.current, rootMargin: '0px 0px 100px 0px' },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [next])
  return (
    <section className="board-lane" data-lane={lane}>
      <h3>
        {lanes[lane]}
        <span>{total ?? '—'}</span>
      </h3>
      <div className="board-scroll" ref={scroll} role="region" tabIndex={0} aria-label={lanes[lane]}>
        {items.map((item) => {
          const title = item.title || '未命名文章'
          const href = item.kind === 'job' ? `${path}/records?job=${item.id}` : platformDraftEditorPath(path, item.id)
          const state =
            item.kind === 'job'
              ? lane === 'scheduled'
                ? '已定时'
                : item.status === 'succeeded'
                  ? item.mode === 'mass'
                    ? '已群发'
                    : '已发布'
                  : statusLabels[item.status as keyof typeof statusLabels]
              : item.kind === 'topic'
                ? '待开写'
                : item.status === 'pushed'
                  ? '已推送'
                  : wechatDraftStatus[item.status]?.label || '创作中'
          return (
            <div className="board-ticket" key={item.kind + item.id}>
              <ArticleCover path={path} article={item} />
              <div className="board-story">
                {item.kind === 'topic' ? (
                  <button type="button" className="lib-title" title={title} onClick={() => topic(item)}>
                    {title}
                  </button>
                ) : (
                  <a className="lib-title" title={title} target="_blank" rel="noopener" href={href}>
                    {title}
                  </a>
                )}
                <div className="board-info">
                  <span>{state}</span>
                  {item.count > 1 && <span>{item.count} 篇</span>}
                  {item.scheduled_at && lane === 'scheduled' ? (
                    <span>{beijingTime(item.scheduled_at).format('MM-DD HH:mm')}</span>
                  ) : item.plan_date ? (
                    <span>计划 {item.plan_date.slice(5)}</span>
                  ) : (
                    item.kind !== 'topic' && <span>更新于 {beijingTime(item.updated_at).format('MM-DD')}</span>
                  )}
                </div>
              </div>
              {item.kind !== 'job' && (
                <Button
                  type="text"
                  size="small"
                  icon={<CalendarOutlined />}
                  aria-label={'安排计划日 ' + title}
                  onClick={() => schedule(item)}
                />
              )}
            </div>
          )
        })}
        {failure ? (
          <Alert
            type="error"
            title={failure}
            action={
              <Button
                onClick={() => {
                  fail('')
                  retry((x) => x + 1)
                }}
              >
                重试
              </Button>
            }
          />
        ) : next === undefined ? (
          <div className="board-edge">
            <Spin size="small" />
          </div>
        ) : next ? (
          <div className="board-edge" ref={edge} />
        ) : (
          !items.length && (
            <div className="board-empty">{term ? '没有匹配结果' : lane === 'topics' ? '暂无选题' : '暂无稿件'}</div>
          )
        )}
      </div>
    </section>
  )
}

type ItemAction = { item: BoardItem; tid: string; appid: string; close: () => void; saved: () => void }
function BoardTopic({ item, tid, appid, path, close, saved }: ItemAction & { path: ApiPath }) {
  const [result, reload] = useRequest<Topic & { can_manage?: boolean }>(
    `/topics/${item.id}?appid=${encodeURIComponent(appid)}`,
    { workspace: tid },
  )
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const target = { tid, page: 'workspace/topics' as const }
  const data = result.status === 'success' ? result.data : undefined
  if (editing && data)
    return (
      <TopicForm target={target} accounts={[]} single initial={{ appid, topic: data }} close={close} saved={saved} />
    )
  async function start() {
    setBusy(true)
    try {
      const result = await oaAPI<{ draft_id: string }>(
        target,
        `/plans/${item.plan_id}/start?appid=${encodeURIComponent(appid)}`,
        { method: 'POST' },
      )
      const link = platformDraftEditorPath(path, result.draft_id)
      window.open(link, '_blank', 'noopener')
      saved()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      centered
      open
      title="选题详情"
      onCancel={close}
      footer={
        <Space>
          {data?.can_manage && <Button onClick={() => setEditing(true)}>编辑选题</Button>}
          <Button type="primary" disabled={!data} loading={busy} onClick={() => void start()}>
            开始写
          </Button>
        </Space>
      }
    >
      {result.status === 'loading' ? (
        <Loading />
      ) : result.status === 'error' ? (
        <RequestError error={result.error} retry={reload} />
      ) : (
        <>
          <h2>{result.data.title}</h2>
          <p style={{ whiteSpace: 'pre-wrap' }}>{result.data.notes}</p>
          {result.data.links.map((url, i) => (
            <div key={i}>
              <ExternalLink url={url}>{url}</ExternalLink>
            </div>
          ))}
        </>
      )}
      {error && <Alert type="error" title={error} />}
    </Modal>
  )
}
function PlanDate({ item, tid, appid, close, saved }: ItemAction) {
  const [date, setDate] = useState(item.plan_date || '')
  const [failure, fail] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit() {
    setBusy(true)
    try {
      await oaAPI({ tid, page: 'workspace' }, `/plans/date?appid=${encodeURIComponent(appid)}`, {
        method: 'PUT',
        body: JSON.stringify({
          appid,
          id: item.plan_id,
          draft_id: item.kind === 'draft' ? item.id : undefined,
          version: item.plan_version || '0',
          date,
        }),
      })
      saved()
    } catch (e) {
      fail(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      centered
      open
      title="安排计划日"
      onCancel={close}
      okText="保存计划"
      cancelText="取消"
      confirmLoading={busy}
      okButtonProps={{ disabled: !date && !item.plan_date }}
      onOk={() => void submit()}
    >
      <p>{item.title}</p>
      <DatePicker
        aria-label="计划日"
        value={date ? dayjs(date) : null}
        onChange={(d) => setDate(d?.format('YYYY-MM-DD') || '')}
      />
      {failure && <Alert type="error" title={failure} />}
    </Modal>
  )
}
