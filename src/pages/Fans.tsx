import { LinkOutlined, PlusOutlined, RiseOutlined, SearchOutlined, SendOutlined, SyncOutlined, TagOutlined, TeamOutlined, UserAddOutlined, UserDeleteOutlined, WechatOutlined } from '@ant-design/icons'
import { Alert, Button, Checkbox, DatePicker, Empty, Input, Pagination, Select, Spin, Tabs, Tooltip } from 'antd'
import dayjs, { type Dayjs } from 'dayjs'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, errorText, type ApiPath } from '../lib/api'
import { fanRequest, type FanLog, type FanPage, type FanTag } from '../lib/fans'
import type { WeChatAccount, WorkspaceDetail } from '../lib/model'
import { contentPagePath } from '../lib/officialContent'
import { useRequest } from '../lib/useRequest'
import { RequestError } from '../ui'
import { FanModal, TagList, type FanDialog } from './FansTags'
import { FanIDs, dateTime, sceneName } from './FansIdentity'
import './Fans.css'

type Props = { path: ApiPath; workspace: WorkspaceDetail; account: WeChatAccount }
type Picker = { path: ApiPath; value: string[]; onChange: (ids: string[]) => void }
type Filter = {
  status: string; word: string; local?: string; wx?: string; scene?: string
  range?: [Dayjs, Dayjs]; offset: number; count: number
}

const defaults: Filter = { status: 'active', word: '', offset: 0, count: 10 }
const states = [{ label: '全部状态', value: 'all' }, { label: '有效关注', value: 'active' }, { label: '已取关', value: 'off' }]
const status: Record<string, string> = { failed: '失败', partial: '部分失败', running: '同步中', scheduled: '已完成', sync: '已完成' }
const count = (n: number) => n.toLocaleString('zh-CN')
const midnight = (date: Dayjs) => Date.parse(date.format('YYYY-MM-DD') + 'T00:00:00+08:00') / 1000
function params({ range, ...q }: Filter) {
  return range ? { ...q, from: midnight(range[0]), to: midnight(range[1].add(1, 'day')) } : q
}

function Stats({ page }: { page: FanPage }) {
  return <div className="stats">{([
    ['关注粉丝', page.active, <TeamOutlined />, '#365edf'],
    ['今日新增', page.added, <UserAddOutlined />, '#0b9679'],
    ['今日取关', page.lost, <UserDeleteOutlined />, '#727e92'],
    ['今日净增', page.added - page.lost, <RiseOutlined />, '#365edf'],
  ] as const).map(([label,n,icon,color]) => <div key={label} className="stat">
    <i style={{ color, background: color + '10' }}>{icon}</i><div><span className="subtle">{label}</span>
      <strong>{label === '今日净增' && n > 0 ? '+' : ''}{count(n)}</strong></div></div>)}</div>
}

type ListProps = Picker & {
  tags: FanTag[]; refresh: number; initial?: Partial<Filter>; canManage?: boolean; mass?: boolean
  open?: (data: FanDialog) => void
}

function FanList({ path, tags, value, onChange, refresh, initial, canManage, mass, open }: ListProps) {
  const navigate = useNavigate()
  const [filter, setFilter] = useState<Filter>({ ...defaults, ...initial })
  const [page, setPage] = useState<FanPage>()
  const [error, setError] = useState('')
  const [request, setRequest] = useState<AbortController>()
  const [all, setAll] = useState(false)
  const [retry, setRetry] = useState(0)
  const mini = !open
  useEffect(() => {
    const ctrl = new AbortController()
    function load() {
      void fanRequest<FanPage>(path, 'list', params(filter), ctrl.signal).then(result => {
        if (!ctrl.signal.aborted) { setPage(result); setError('') }
      }).catch(e => { if (!ctrl.signal.aborted) setError(errorText(e)) })
    }
    const timer = filter.word ? setTimeout(load,240) : undefined
    if (!filter.word) load()
    return () => { clearTimeout(timer); ctrl.abort() }
  }, [path, filter, refresh, retry])
  useEffect(() => () => request?.abort(), [request])
  function change(part: Partial<Filter>) {
    request?.abort()
    setAll(false)
    setFilter({ ...filter, ...part, offset: 0 })
    setPage(undefined)
    onChange([])
  }
  const reset = () => change({ ...defaults, range: undefined, scene: undefined, local: undefined, wx: undefined })
  async function selectAll() {
    const ctrl = new AbortController()
    setRequest(ctrl)
    setAll(true)
    try {
      const result = await fanRequest<FanPage>(path, 'list', { ...params(filter), all: true }, ctrl.signal)
      if (!ctrl.signal.aborted) onChange(result.openids ?? [])
    } catch (e) { if (!ctrl.signal.aborted) setError(errorText(e)) }
    finally { if (!ctrl.signal.aborted) setAll(false) }
  }
  const picked = new Set(value)
  const visible = page?.items.flatMap(row => row.openid ? [row.openid] : []) ?? []
  const selected = visible.filter(id => picked.has(id)).length
  function select(ids: string[], checked: boolean) {
    const next = new Set(value)
    for (const id of ids) { if (checked) next.add(id); else next.delete(id) }
    onChange([...next])
  }
  function tagFilter(key: 'local' | 'wx', label: string) {
    return <Select allowClear placeholder={label} aria-label={label} value={filter[key]}
      options={tags.filter(t => key === 'local' ? t.local : t.wx_id).map(t => ({ value: t.id, label: t.name }))}
      onChange={v => change({ [key]: v })} />
  }
  return <>
    {!mini && page && <Stats page={page} />}
    <div className="filters flex">
      <Input style={{ flex: '1 0 220px' }} allowClear prefix={<SearchOutlined />} value={filter.word}
        placeholder="搜索备注、OpenID 或 UnionID" onChange={e => change({ word: e.target.value })} />
      {!mini && <Select aria-label="关注状态" value={filter.status} options={states} onChange={status => change({ status })} />}
      {tagFilter('local','本地标签')}{tagFilter('wx','微信标签')}
      {!mini && <><Select aria-label="关注来源" placeholder="关注来源" allowClear value={filter.scene}
        options={(page?.scenes ?? []).map(value => ({ value, label: sceneName(value) }))} onChange={scene => change({ scene })} />
        <DatePicker.RangePicker style={{ width: 236 }} value={filter.range ?? null} placeholder={['关注开始', '关注结束']}
          disabledDate={d => d.isAfter(dayjs(),'day')} onChange={v => change({ range: v?.[0] && v[1] ? [v[0], v[1]] : undefined })} /></>}
      <Button onClick={reset}>重置</Button>
    </div>
    {error ? <Alert type="error" title={error} action={<Button onClick={() => setRetry(n => n+1)}>重试</Button>} /> :
    !page ? <Spin /> : <>
      {value.length > 0 ? <div className="ops picked">
        <b>已选 {count(value.length)} 人</b>
        {value.length !== page.selected && <Button type="link" loading={all} onClick={selectAll}>选中全部 {count(page.selected)} 位关注粉丝</Button>}
        <Button type="link" onClick={() => onChange([])}>清空</Button><div className="grow" />
        {canManage && <><Button icon={<PlusOutlined />} onClick={() => open?.({ action: 'add', openids: value })}>添加标签</Button>
          <Button onClick={() => open?.({ action: 'remove', openids: value })}>移除标签</Button></>}
        {mass && <Tooltip title={!page.can_mass ? '需认证服务号和微信群发授权' : value.length < 2 ? '指定粉丝群发至少选择 2 人' : '前往微信草稿选择图文'}>
          <Button type="primary" icon={<SendOutlined />} disabled={!page.can_mass || value.length < 2} onClick={() =>
            void navigate(contentPagePath(path) + '?view=wechat-drafts', { state: { fanPath: path, fanOpenIDs: value } })}>去微信草稿群发</Button></Tooltip>}
      </div> : <div className="ops"><b>粉丝列表</b><span className="subtle">{states.find(s => s.value === filter.status)?.label} · {count(page.total)} 条</span>
        <div className="grow" />{!mini && <div className="key"><span><TagOutlined /> 本地标签</span><span><WechatOutlined /> 微信标签</span><span><LinkOutlined /> 已关联</span></div>}</div>}
      <div className={'tablebox' + (mini ? ' mini' : '')}><table className={mini ? '' : 'people'}>
        <thead><tr><th>序号</th><th style={{ width: 34 }}><Checkbox aria-label="全选本页" disabled={!visible.length}
          checked={selected > 0 && selected === visible.length} indeterminate={selected > 0 && selected < visible.length}
          onChange={e => select(visible, e.target.checked)} /></th>
          <th style={{ width: 213 }}>用户标识</th><th>本地备注</th><th>微信备注</th>
          {!mini && <><th style={{ width: '17%' }}>标签</th><th style={{ width: 96 }}>关注来源</th>
            <th style={{ width: 88 }}>关注状态</th><th style={{ width: 190 }}>关注 / 取关时间</th><th style={{ width: 103 }}>操作</th></>}</tr></thead>
        <tbody>{page.items.map((f,i) => <tr key={f.id} className={!f.openid ? 'unsub' : picked.has(f.openid) ? 'chosen' : ''}>
          <td>{filter.offset + i + 1}</td>
          <td><Checkbox aria-label={f.openid ? '选择粉丝 '+(filter.offset+i+1) : '已取关，无法选择'} disabled={!f.openid}
            checked={!!f.openid && picked.has(f.openid)} onChange={e => f.openid && select([f.openid],e.target.checked)} /></td>
          <td>{f.openid ? <FanIDs fan={f} /> : '已清除用户资料'}</td><td>{f.remark || '—'}</td><td>{f.wx_remark || '—'}</td>
          {!mini && <><td><div className="tags">{f.tags?.length ? tags.filter(t => f.tags?.includes(t.id)).map(t =>
            <button className={'badge ' + (t.wx_id ? t.local ? 'linked' : 'wechat' : 'local')} key={t.id}
              onClick={() => change({ local: t.local ? t.id : undefined, wx: !t.local ? t.id : undefined })}>
              {t.wx_id ? t.local ? <LinkOutlined /> : <WechatOutlined /> : <TagOutlined />}<span>{t.name}{t.pending ? ' ⚠' : ''}</span></button>) : '—'}</div></td>
            <td>{sceneName(f.scene)}</td><td><span className={f.openid ? 'state on' : 'state off'}>{f.openid ? '关注中' : '已取关'}</span></td>
            <td className="times"><div><span>关注</span>{dateTime(f.followed)}</div><div><span>取关</span>{!f.openid && !f.ended ? '未知' : dateTime(f.ended)}</div></td>
            <td>{f.openid ? <><Button type="link" size="small" onClick={() => open({ action: 'detail', fan: f })}>详情</Button>
              {canManage && <Button type="link" size="small" onClick={() => open({ action: 'edit', fan: f, canRemark: page.can_remark })}>编辑</Button>}</> : '—'}</td></>}
        </tr>)}</tbody></table>
        {!page.total && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有符合条件的粉丝" />}</div>
      <Pagination current={filter.offset/filter.count+1} pageSize={filter.count} total={page.total} showSizeChanger={!mini}
        onChange={(n,size) => setFilter({ ...filter, offset: (n-1)*size, count: size })} />
    </>}
  </>
}

export function FanPicker(props: Picker) {
  const [tags,retry] = useRequest<FanTag[]>(`${props.path}/fans/tags`)
  if (tags.status === 'error') return <RequestError error={tags.error} retry={retry} />
  return <section className="oa-fans"><FanList key={props.path} {...props} tags={tags.status === 'success' ? tags.data : []} refresh={0} /></section>
}

export function Fans(props: Props) {
  return <FanWorkspace key={props.path} {...props} />
}

function FanWorkspace({ path, workspace }: Props) {
  const canView = workspace.permissions.includes('oa.fans.view')
  const canManage = workspace.permissions.includes('oa.fans.manage')
  const [tab, setTab] = useState(canView ? 'fans' : 'tags')
  const [initial,setInitial] = useState<Partial<Filter>>()
  const [ids, setIDs] = useState<string[]>([])
  const [revision, update] = useState(0)
  const [tags, retry] = useRequest<FanTag[]>(`${path}/fans/tags`, { revision, keepData: true })
  const [logs, retryLogs] = useRequest<FanLog[]>(`${path}/fans/logs`, { revision, keepData: true })
  const [dialog, open] = useState<FanDialog>()
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState('')
  const records = logs.status === 'success' ? logs.data : []
  const latest = records[0]
  const linked = tags.status === 'success' ? tags.data : []
  function refresh() { setIDs([]); update(n => n+1) }
  async function sync() {
    setError('')
    setSyncing(true)
    try { await fanRequest(path, 'sync', {}) }
    catch (e) { setError(errorText(e)); setSyncing(false) }
  }
  useEffect(() => {
    if (!syncing && latest?.kind !== 'running') return
    const timer = setInterval(() => {
      void api<FanLog[]>(`${path}/fans/logs`).then(data => {
        if (data[0] && data[0].kind !== 'running') { setSyncing(false); update(n => n+1); setIDs([]) }
        else retryLogs()
      }).catch(e => { setError(errorText(e)); setSyncing(false) })
    }, 2000)
    return () => clearInterval(timer)
  }, [path, syncing, latest?.kind, retryLogs])
  const busy = syncing || latest?.kind === 'running'
  return <section className="oa-fans">
    <Tabs activeKey={tab} onChange={key => { setInitial(undefined); setIDs([]); setTab(key) }}
      items={[...(canView ? [{ key: 'fans', label: '粉丝列表' }] : []), { key: 'tags', label: '标签管理' }, { key: 'logs', label: '同步记录' }]}
      tabBarExtraContent={<div className="flex"><span className="subtle">{busy ? '正在同步' : '上次同步　'+dateTime(latest?.happened)}</span>
        {canManage && <Button icon={<SyncOutlined />} loading={busy} onClick={sync}>同步粉丝</Button>}</div>} />
    {error && <Alert type="error" title={error} />}
    {logs.status === 'error' && <RequestError error={logs.error} retry={retryLogs} />}
    {tags.status === 'error' && <RequestError error={tags.error} retry={retry} />}
    {latest && (latest.kind === 'failed' || latest.kind === 'partial' && linked.some(t => t.pending)) && <Alert showIcon type="warning" title={latest.detail} />}
    {tab === 'fans' && canView && <FanList path={path} tags={linked} initial={initial} value={ids} onChange={setIDs} refresh={revision}
      open={open} canManage={canManage} mass={workspace.permissions.includes('oa.mass.send')} />}
    {tab === 'tags' && <TagList tags={linked} canView={canView} canManage={canManage} open={open} show={(tag, side) => {setInitial({ [side]: tag.id }); setTab('fans')}} />}
    {tab === 'logs' && <div className="tablebox"><table><thead><tr><th>序号</th><th>同步时间</th><th>触发方式</th><th>状态</th><th>同步结果</th><th>操作</th></tr></thead>
      <tbody>{records.filter((r,i) => !i || r.kind !== 'running').map((r,i) => <tr key={i}><td>{i+1}</td><td>{dateTime(r.happened)}</td>
        <td>{r.kind === 'scheduled' ? '定时同步' : r.kind === 'sync' ? '手动同步' : '同步核对'}</td>
        <td className={['failed','partial'].includes(r.kind) ? 'orange' : 'green'}>{status[r.kind]}</td><td>{r.detail}</td>
        <td>{canManage && r.kind === 'failed' ? <Button type="link" disabled={busy} onClick={sync}>重新同步</Button> :
          r.kind === 'partial' ? <Button type="link" onClick={() => setTab('tags')}>查看标签</Button> : '—'}</td></tr>)}</tbody></table>
      {!records.length && <Empty description="暂无同步记录" />}</div>}
    {dialog && <FanModal path={path} dialog={dialog} tags={linked} close={() => open(undefined)} refresh={refresh} />}
  </section>
}
