import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  EllipsisOutlined,
  FilterOutlined,
  ReloadOutlined,
  SearchOutlined,
  StarFilled,
  StarOutlined,
} from '@ant-design/icons'
import {
  Alert,
  AutoComplete,
  Button,
  Checkbox,
  DatePicker,
  Dropdown,
  Empty,
  Input,
  Modal,
  Pagination,
  Select,
  Space,
  Tag,
} from 'antd'
import dayjs from 'dayjs'
import { useEffect, useState } from 'react'
import { api, errorText, type ApiPath } from '../../lib/api'
import {
  libraryViews,
  libraryStates,
  type LibraryArticle,
  type LibraryFilters,
  type LibraryGroup,
  type LibraryPage,
  type LibraryView,
  type TargetArticle,
} from '../../lib/articleLibrary'
import {
  contentQuery,
  notifyContent,
  platformDraftEditorPath,
  watchContent,
  wechatDraftStatus,
  type PlatformDraft,
} from '../../lib/officialContent'
import { useRequest } from '../../lib/useRequest'
import { Loading, RequestError } from '../../ui'
import { ExternalLink } from './ArticleDetail'
import { ArticleCover, leadContext, useArticleRows, visibleArticles } from './ArticleRows'
import { beijingTime } from './publishing'

const pageSize = 20
const names = { category: '设置分类', tags: '编辑标签', add_tags: '添加标签', archive: '归档', copy: '复制为新稿' }
type Action = keyof typeof names
type Edit = { action: Action; targets: TargetArticle[]; article?: LibraryArticle }
const values = (items: string[]) => items.map((value) => ({ label: value, value }))
const target = (g: LibraryGroup, a: LibraryArticle) => ({ draft_id: g.id, article_id: a.id })
const stateLabel = (s: string) =>
  libraryStates[s as keyof typeof libraryStates] || wechatDraftStatus[s]?.label || '创作中'

export function ArticleLibrary({ path, canManage }: { path: ApiPath; canManage: boolean }) {
  const [view, setView] = useState<LibraryView>('all')
  const [page, setPage] = useState(1)
  const [term, setTerm] = useState('')
  const [q, setQ] = useState('')
  const [order, setOrder] = useState('desc')
  const [filters, setFilters] = useState<LibraryFilters>({})
  const [filter, setFilter] = useState<LibraryFilters>()
  const [chosen, select] = useState<string[]>([])
  const [edit, setEdit] = useState<Edit>()
  const [category, setCategory] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [failure, fail] = useState('')
  const url = contentQuery(`${path}/article-library`, {
    ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)),
    view,
    q,
    order,
    offset: (page - 1) * pageSize,
    limit: pageSize,
  })
  const [result, reload] = useRequest<LibraryPage>(url, { keepData: true })
  const data = result.status === 'success' ? result.data : undefined
  const groups = data?.items ?? []
  const grouped = useArticleRows(
    groups.filter((g) => g.articles.length > 1).map((g) => g.id),
    () => select([]),
  )
  const shown = groups.flatMap((g) => visibleArticles(g.articles, grouped.open.includes(g.id)).map((a) => target(g, a)))
  const selected = shown.filter((t) => chosen.includes(t.article_id))
  const archived = view === 'archived'
  const archiveLabel = archived ? '取消归档' : '归档'
  const categories = data?.categories ?? []
  const allTags = data?.tags ?? []
  useEffect(
    () =>
      watchContent(path, (v) => {
        if (v === 'drafts') reload()
      }),
    [path, reload],
  )
  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(term.trim())
      setPage(1)
      select([])
    }, 250)
    return () => clearTimeout(timer)
  }, [term])
  if (data && page > 1 && page > Math.ceil(data.total / pageSize))
    setPage(Math.max(1, Math.ceil(data.total / pageSize)))
  function reset() {
    select([])
    setPage(1)
    fail('')
  }
  function organize(action: Action, g?: LibraryGroup, a?: LibraryArticle) {
    setEdit({ action, article: a, targets: g && a ? [target(g, a)] : selected })
    setCategory(a?.category ?? '')
    setTags(a?.tags ?? [])
    fail('')
  }
  async function save(action: Action | 'favorite', targets: TargetArticle[], value?: boolean) {
    setBusy(true)
    fail('')
    try {
      if (action === 'copy') {
        const t = targets[0]
        const copy = await api<PlatformDraft>(`${path}/platform-drafts/${t.draft_id}/copy`, {
          method: 'POST',
          body: { article_ids: [t.article_id] },
        })
        notifyContent(path, 'drafts')
        window.location.assign(platformDraftEditorPath(path, copy.id))
        return
      }
      await api(`${path}/article-library/organize`, {
        method: 'POST',
        body: {
          action,
          targets,
          value,
          category: action === 'category' ? category : undefined,
          tags: action === 'tags' || action === 'add_tags' ? tags : undefined,
        },
      })
      select([])
      setEdit(undefined)
      reload()
      notifyContent(path, 'drafts')
    } catch (e) {
      fail(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const active = Object.values(filters).filter(Boolean).length
  return (
    <div className="article-library">
      <div className="lib-bar">
        <div className="lib-views">
          {(Object.keys(libraryViews) as LibraryView[]).map((k) => (
            <button
              key={k}
              aria-pressed={k === view}
              onClick={() => {
                reset()
                setView(k)
              }}
            >
              {libraryViews[k]} <span>{data?.counts[k]}</span>
            </button>
          ))}
        </div>
        <Input
          allowClear
          type="search"
          prefix={<SearchOutlined />}
          value={term}
          aria-label="搜索文章"
          placeholder="搜索标题、正文或作者"
          onChange={(e) => setTerm(e.target.value)}
        />
        <Button icon={<FilterOutlined />} type={active ? 'primary' : 'default'} onClick={() => setFilter(filters)}>
          筛选{active ? ' · ' + active : ''}
        </Button>
        {active > 0 && (
          <Button
            type="link"
            onClick={() => {
              reset()
              setFilters({})
            }}
          >
            清空筛选
          </Button>
        )}
        <Button type="text" icon={<ReloadOutlined />} aria-label="刷新文章库" onClick={reload} />
      </div>
      {!edit && failure && <Alert type="error" showIcon title={failure} />}
      {selected.length > 0 && (
        <div className="lib-bulk">
          已选 {selected.length} 篇
          <Button type="link" onClick={() => organize('category')}>
            设置分类
          </Button>
          <Button type="link" onClick={() => organize('add_tags')}>
            添加标签
          </Button>
          <Button type="link" onClick={() => organize('archive')}>
            {archiveLabel}
          </Button>
          <Button type="link" onClick={() => select([])}>
            取消选择
          </Button>
        </div>
      )}
      {result.status === 'loading' ? (
        <Loading />
      ) : result.status === 'error' ? (
        <RequestError error={result.error} retry={reload} />
      ) : !groups.length ? (
        <Empty description={q || active ? '没有匹配的文章' : '暂无文章'}>
          {(q || active > 0) && (
            <Button
              onClick={() => {
                reset()
                setTerm('')
                setQ('')
                setFilters({})
              }}
            >
              清空条件
            </Button>
          )}
        </Empty>
      ) : (
        <>
          <div className="lib-table">
            <table>
              <thead>
                <tr>
                  <th>序号</th>
                  {canManage && (
                    <th className="lib-check">
                      <Checkbox
                        aria-label="全选本页可见文章"
                        checked={selected.length === shown.length}
                        indeterminate={!!selected.length && selected.length < shown.length}
                        onChange={(e) => select(e.target.checked ? shown.map((t) => t.article_id) : [])}
                      />
                    </th>
                  )}
                  <th>文章 {grouped.header}</th>
                  <th style={{ width: '12%' }}>分类</th>
                  <th style={{ width: 96 }}>状态</th>
                  <th style={{ width: 112 }}>
                    <button
                      className="lib-sort"
                      onClick={() => {
                        reset()
                        setOrder(order === 'asc' ? 'desc' : 'asc')
                      }}
                    >
                      更新时间 {order === 'asc' ? <ArrowUpOutlined /> : <ArrowDownOutlined />}
                    </button>
                  </th>
                  <th style={{ width: 100 }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g, index) =>
                  visibleArticles(g.articles, grouped.open.includes(g.id)).map((a, i) => {
                    const href = platformDraftEditorPath(path, g.id, a.id)
                    const state = stateLabel(g.state)
                    const context = i === 0 ? leadContext(g.count, a.position, g.articles.length, g.lead) : ''
                    const title = a.title || '未命名文章'
                    const actions: Action[] = ['copy', 'category', 'tags', 'archive']
                    return (
                      <tr key={a.id} className={i ? 'lib-child' : ''}>
                        <td>{!i && (page - 1) * pageSize + index + 1}</td>
                        {canManage && (
                          <td className="lib-check">
                            <Checkbox
                              aria-label={'选择' + title}
                              checked={chosen.includes(a.id)}
                              onChange={(e) =>
                                select(e.target.checked ? [...chosen, a.id] : chosen.filter((id) => id !== a.id))
                              }
                            />
                          </td>
                        )}
                        <td>
                          <div className="lib-article">
                            <ArticleCover path={path} article={a} />
                            <div className="lib-meta">
                              <div>
                                {(!!i || a.position > 1) && <Tag>第 {a.position} 篇</Tag>}
                                <a className="lib-title" href={href} target="_blank" rel="noopener">
                                  {title}
                                </a>
                                {i === 0 && (grouped.button(g.id, g.count) ?? null)}
                                {context && (
                                  <span className="lib-belong" title={g.lead}>
                                    {context}
                                  </span>
                                )}
                              </div>
                              <small>
                                {a.snippet ||
                                  [a.author, ...(a.tags || []).map((t) => '#' + t)].filter(Boolean).join('　')}
                              </small>
                            </div>
                            <Button
                              type="text"
                              className={a.favorite ? 'lib-starred' : 'lib-star'}
                              icon={a.favorite ? <StarFilled /> : <StarOutlined />}
                              disabled={busy}
                              aria-label={a.favorite ? '取消收藏' : '收藏'}
                              onClick={() => void save('favorite', [target(g, a)], !a.favorite)}
                            />
                          </div>
                        </td>
                        <td>{a.category ? <Tag>{a.category}</Tag> : '未分类'}</td>
                        <td>
                          <span className="status-dot" data-state={g.state}>
                            {state}
                          </span>
                        </td>
                        <td>
                          <time title={beijingTime(a.updated_at * 1000).format('YYYY-MM-DD HH:mm')}>
                            {beijingTime(a.updated_at * 1000).format('MM-DD HH:mm')}
                          </time>
                        </td>
                        <td>
                          <Space size={4}>
                            <a href={href} target="_blank" rel="noopener">
                              {canManage &&
                              !g.locked &&
                              !['scheduled', 'publishing', 'publish_unknown'].includes(g.state)
                                ? '编辑'
                                : '查看'}
                            </a>
                            {canManage && (
                              <Dropdown
                                trigger={['click']}
                                menu={{
                                  items: actions.map((key) => ({
                                    key,
                                    label: key === 'archive' ? archiveLabel : names[key],
                                  })),
                                  onClick: ({ key }) => organize(key as Action, g, a),
                                }}
                              >
                                <Button
                                  size="small"
                                  type="text"
                                  icon={<EllipsisOutlined />}
                                  aria-label={'更多操作 ' + title}
                                />
                              </Dropdown>
                            )}
                          </Space>
                          {a.article_url && (
                            <div>
                              <ExternalLink url={a.article_url}>原文</ExternalLink>
                            </div>
                          )}
                        </td>
                      </tr>
                    )
                  }),
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            size="small"
            current={page}
            pageSize={pageSize}
            total={data?.total}
            showSizeChanger={false}
            onChange={(v) => {
              select([])
              setPage(v)
            }}
            showTotal={(n) => '共 ' + n + ' 组'}
          />
        </>
      )}
      {edit && (
        <Modal
          open
          centered
          title={(edit.action === 'archive' ? archiveLabel : names[edit.action]) + ' · ' + edit.targets.length + ' 篇'}
          onCancel={() => {
            if (!busy) {
              setEdit(undefined)
              fail('')
            }
          }}
          confirmLoading={busy}
          onOk={() => void save(edit.action, edit.targets, !archived)}
          okText="确定"
          cancelText="取消"
        >
          {edit.action === 'category' ? (
            <AutoComplete
              aria-label="分类"
              style={{ width: '100%' }}
              allowClear
              options={values(categories)}
              placeholder="选择或输入分类"
              value={category}
              onChange={(v) => setCategory(v ?? '')}
            />
          ) : edit.action === 'tags' || edit.action === 'add_tags' ? (
            <Select
              aria-label="标签"
              mode="tags"
              style={{ width: '100%' }}
              options={values(allTags)}
              placeholder="选择或输入标签"
              value={tags}
              onChange={setTags}
            />
          ) : edit.action === 'copy' ? (
            <p>{edit.article?.title || '未命名文章'}</p>
          ) : (
            <p>{archived ? '恢复到全部文章？' : '归档后仍保留原图文组、排期和微信发布状态。'}</p>
          )}
          {failure && <Alert type="error" title={failure} />}
        </Modal>
      )}
      {filter && (
        <Modal
          open
          centered
          title="筛选文章"
          onCancel={() => setFilter(undefined)}
          onOk={() => {
            reset()
            setFilters(filter)
            setFilter(undefined)
          }}
          okText="应用筛选"
          cancelText="取消"
        >
          <div className="lib-filter">
            <label>
              状态
              <Select
                allowClear
                placeholder="全部"
                value={filter.state}
                options={Object.entries(libraryStates).map(([value, label]) => ({ value, label }))}
                onChange={(state) => setFilter({ ...filter, state })}
              />
            </label>
            <label>
              分类
              <Select
                allowClear
                showSearch
                placeholder="全部"
                value={filter.category}
                options={values(categories)}
                onChange={(category) => setFilter({ ...filter, category })}
              />
            </label>
            <label>
              标签
              <Select
                allowClear
                showSearch
                placeholder="全部"
                value={filter.tag}
                options={values(allTags)}
                onChange={(tag) => setFilter({ ...filter, tag })}
              />
            </label>
            <label>
              更新时间
              <DatePicker.RangePicker
                value={filter.from && filter.to ? [dayjs(filter.from), dayjs(filter.to)] : null}
                onChange={(_, dates) => setFilter({ ...filter, from: dates[0], to: dates[1] })}
              />
            </label>
            <Button type="link" onClick={() => setFilter({})}>
              重置筛选
            </Button>
          </div>
        </Modal>
      )}
    </div>
  )
}
