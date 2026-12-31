import { Alert, Button, Drawer, Space } from 'antd'
import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { errorText, oaAPI } from '../../lib/api'
import {
  contentPath,
  platformDraftEditorPath,
  platformDraftPath,
  type PlatformDraft,
  type PublishJob,
} from '../../lib/officialContent'
import { canMove, metricValue, mode, type Card, type Metric, type Topic } from '../../lib/operations'
import { useRequest } from '../../lib/useRequest'
import { oaPath } from '../../routes'
import { Loading, RequestError } from '../../ui'
import { ArticleCard, ExternalLink } from '../officialContent/ArticleDetail'
import { timeText } from '../officialContent/publishing'
import { AccountName, type View } from './Workspace'
import type { Change } from './Calendar'
import '../officialContent/content.css'
import '../officialContent/publishing.css'

export function Details({
  target,
  accounts,
  items,
  card,
  open,
  close,
  manage,
  change,
  revision,
  metrics,
  statsPanel,
}: View & {
  card: Card
  close: () => void
  manage: (topic: Topic) => void
  change: (v: Change) => void
  revision: number
  metrics?: Metric[]
  statsPanel: ReactNode
}) {
  const { topic, draft, job, appid, plan } = card
  const { tid } = target
  const navigate = useNavigate()
  const account = accounts.find((a) => a.appid === appid)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')
  const [shared, retry] = useRequest<Topic>(topic ? `/topics/${topic.id}` : null, { workspace: tid, revision })
  const path = contentPath(tid, appid)
  const [detail, refresh] = useRequest<PlatformDraft | PublishJob>(
    job ? `${path}/publish-jobs/${job.id}` : draft ? platformDraftPath(path, draft.id) : null,
    { revision },
  )
  const related = items.filter((c) => c.topic?.id === topic?.id && c.key !== card.key)
  async function start() {
    if (!plan || starting) return
    setStarting(true)
    try {
      const result = await oaAPI<{ draft_id: string; appid: string }>(target, `/plans/${plan.id}/start`, {
        method: 'POST',
      })
      await navigate(platformDraftEditorPath(contentPath(tid, result.appid), result.draft_id))
    } catch (cause) {
      setError(errorText(cause))
      setStarting(false)
    }
  }
  return (
    <Drawer
      open
      size={456}
      onClose={close}
      title={job ? '任务详情' : draft ? '稿件详情' : '选题详情'}
      footer={
        <Space wrap>
          {canMove(card) &&
            (job ? (
              <>
                <Button onClick={() => change({ card })}>调整时间</Button>
                <Button danger onClick={() => change({ card, cancel: true })}>
                  取消定时
                </Button>
              </>
            ) : (
              <Button onClick={() => change({ card })}>安排计划日</Button>
            ))}
          {job ? (
            <Button
              type="primary"
              href={oaPath({ tid, appid, page: 'content/records' }) + '?job=' + job.id}
              target="_blank"
              rel="noopener"
            >
              查看任务
            </Button>
          ) : draft ? (
            <Button type="primary" target="_blank" rel="noopener" href={platformDraftEditorPath(path, draft.id)}>
              {draft.locked ? '查看原稿' : '继续写'}
            </Button>
          ) : plan ? (
            <Button type="primary" onClick={() => void start()} loading={starting}>
              开始写
            </Button>
          ) : null}
        </Space>
      }
    >
      <div className="op-detail">
        <div className="op-line">
          <AccountName account={account} />
          <span className="op-label">{card.label}</span>
        </div>
        <h1>{card.title}</h1>
        {job ? (
          <>
            <p>
              {timeText(job.executed_at ?? (card.stage === '已定时' ? job.scheduled_at : job.submitted_at))} · 北京时间
            </p>
            <p>
              {mode(job)} {job.audience}
            </p>
          </>
        ) : (
          appid && <p>计划日 · {card.date || '待排期'}</p>
        )}
        {error && <Alert title={error} type="error" />}
        {(draft || job) && (
          <section>
            <h3>{job ? '任务快照' : '平台草稿'}</h3>
            {detail.status === 'loading' ? (
              <Loading />
            ) : detail.status === 'error' ? (
              <RequestError error={detail.error} retry={refresh} />
            ) : (
              detail.data.articles.map((a, i) => {
                const m = job?.msg_data_id
                  ? metrics?.find((row) => row.appid === appid && row.msgid === job.msg_data_id + '_' + (i + 1))
                  : undefined
                return (
                  <div key={i}>
                    <ArticleCard
                      path={path}
                      article={a}
                      cover={
                        'cover_fetch_urls' in detail.data
                          ? detail.data.cover_fetch_urls?.[a.cover_asset_id ?? '']
                          : undefined
                      }
                    />
                    {job?.status === 'succeeded' && metrics && (
                      <small>
                        阅读 {metricValue(m?.read_user)} · 分享 {metricValue(m?.share_user)} · 阅读后关注{' '}
                        {metricValue(m?.read_subscribe_user)} {m?.stat_date}
                      </small>
                    )}
                  </div>
                )
              })
            )}
            {job?.status === 'succeeded' && statsPanel}
            {metrics && job?.status === 'succeeded' && (
              <Button type="link" href={oaPath({ tid, appid, page: 'analytics' })} target="_blank" rel="noopener">
                查看图文分析
              </Button>
            )}
          </section>
        )}
        {topic && (
          <section>
            <div className="op-line">
              <h3>共享选题资料</h3>
              {topic.can_manage && shared.status === 'success' && (
                <Button onClick={() => manage(shared.data)}>编辑与分配</Button>
              )}
            </div>
            {shared.status === 'loading' ? (
              <Loading />
            ) : shared.status === 'error' ? (
              <RequestError error={shared.error} retry={retry} />
            ) : (
              <>
                <b>{shared.data.title}</b>
                <p>{shared.data.notes}</p>
                {shared.data.links.map((url, i) => (
                  <p key={i}>
                    <ExternalLink url={url}>{url}</ExternalLink>
                  </p>
                ))}
              </>
            )}
          </section>
        )}
        {!!topic && related.length > 0 && (
          <section>
            <h3>同题其他公众号</h3>
            {related.map((c) => (
              <button className="op-ticket" key={c.key} onClick={() => open(c)}>
                <span className="op-line">
                  <AccountName account={accounts.find((a) => a.appid === c.appid)} />
                  {c.label}
                </span>
                <strong>{c.title}</strong>
                <small>
                  {c.date || '待排期'} {c.time}
                </small>
              </button>
            ))}
          </section>
        )}
      </div>
    </Drawer>
  )
}
