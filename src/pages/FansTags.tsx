import { LinkOutlined, MoreOutlined, PlusOutlined, SearchOutlined } from '@ant-design/icons'
import { Alert, Button, Dropdown, Empty, Input, Modal, Select, Tabs } from 'antd'
import { useState } from 'react'
import { errorText, type ApiPath } from '../lib/api'
import { fanRequest, type Fan, type FanTag, type Merge } from '../lib/fans'
import { dateTime, FanIDs, sceneName } from './FansIdentity'

type Side = 'local' | 'wx'
type Action = 'detail' | 'edit' | 'add' | 'remove' | 'create' | 'rename' | 'link' | 'unlink' | 'delete' | 'retry' | 'discard'
export type FanDialog = {
  action: Action; fan?: Fan; canRemark?: boolean; openids?: string[]; tag?: FanTag; side?: Side
}

function origin(t: FanTag) { return t.wx_id ? t.local ? '已关联' : '微信' : '本地' }

export function TagList({ tags, canView, canManage, show, open }: {
  tags: FanTag[]; canView: boolean; canManage: boolean
  show: (t: FanTag, side: Side) => void; open: (d: FanDialog) => void
}) {
  const [side,setSide] = useState<Side>('local')
  const [search,find] = useState('')
  const local = side === 'local'
  const source = local ? '本地' : '微信'
  const other = local ? '微信' : '本地'
  const rows = tags.filter(t => (local ? t.local : t.wx_id) && t.name.includes(search.trim()))
  return <>
    <div className="tagmenu flex"><Tabs activeKey={side} onChange={key => { setSide(key as Side); find('') }} items={[
      { key: 'local', label: '本地标签 (' + tags.filter(t => t.local).length + ')' },
      { key: 'wx', label: '微信标签 (' + tags.filter(t => t.wx_id).length + ')' }]} />
      <div className="grow" /><Input style={{ width: 220 }} allowClear value={search} placeholder="搜索标签名称"
        prefix={<SearchOutlined />} onChange={e => find(e.target.value)} />
      {canManage && <Button type="primary" icon={<PlusOutlined />} onClick={() => open({ action: 'create', side })}>新建{source}标签</Button>}
    </div>
    <div className="tablebox"><table><thead><tr><th>序号</th>{!local && <th>微信标签 ID</th>}
      <th>标签名称</th><th>粉丝数</th><th>关联{other}标签</th><th>同步状态</th><th>操作</th></tr></thead>
      <tbody>{rows.map((t,i) => {
        const linked = t.local && t.wx_id
        return <tr key={t.id}><td>{i+1}</td>{!local && <td>{t.wx_id}</td>}<td><b>{t.name}</b></td>
          <td>{(local ? t.count : t.actual).toLocaleString('zh-CN')}</td><td>{linked ? <><LinkOutlined /> {t.name}</> : '—'}</td>
          <td>{t.pending ? <span className="orange">{t.pending} 项待同步</span> :
            linked ? <span className="green">已同步</span> : <span className="subtle">仅{source}</span>}</td>
          <td>{canView && <Button type="link" onClick={() => show(t,side)}>查看粉丝</Button>}
            {canManage && <>
              {t.pending ? <Button type="link" onClick={() => open({ action: 'retry', tag: t, side })}>处理差异</Button> :
                !linked && <Button type="link" onClick={() => open({ action: 'link', tag: t, side })}>关联{other}标签</Button>}
              <Dropdown trigger={['click']} menu={{ items: [{ key: 'rename', label: '修改名称' },
                ...(linked ? [{ key: 'unlink', label: '解除关联' }] : []),
                { key: 'delete', label: '删除' + source + '标签', danger: true }],
              onClick: ({ key }) => open({ action: key as Action, side, tag: t }) }}>
                <Button type="text" size="small" aria-label="更多操作" icon={<MoreOutlined />} /></Dropdown>
            </>}</td></tr>
      })}</tbody></table>{!rows.length && <Empty description="暂无标签" />}</div>
  </>
}

export function FanModal({ path, dialog, tags, close, refresh }: {
  path: ApiPath; dialog: FanDialog; tags: FanTag[]; close: () => void; refresh: () => void
}) {
  const { tag, fan, side, openids, canRemark } = dialog
  const [action, setAction] = useState(dialog.action)
  const [name, setName] = useState(tag?.name ?? '')
  const [remark, setRemark] = useState(fan?.remark ?? '')
  const [wxRemark, setWXRemark] = useState(fan?.wx_remark ?? '')
  const [chosen, setChosen] = useState<string[]>(fan?.tags ?? [])
  const [target, setTarget] = useState('')
  const [merge, setMerge] = useState<Merge>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const local = side === 'local'
  const source = local ? '本地' : '微信'
  const other = local ? '微信' : '本地'
  const titles = {
    detail: '粉丝详情', edit: '编辑粉丝资料', add: '批量添加标签', remove: '批量移除标签', create: '新建' + source + '标签',
    rename: '修改标签名称', link: '关联' + other + '标签', unlink: '解除关联', delete: '删除' + source + '标签',
    retry: '处理同步差异', discard: '放弃未同步变更',
  }
  const preview = action === 'link' && !merge
  const bytes = new TextEncoder().encode(wxRemark).length
  const disabled = ((action === 'create' || action === 'rename') && !name.trim()) ||
    ((action === 'add' || action === 'remove') && !chosen.length) ||
    (action === 'edit' && wxRemark !== (fan?.wx_remark || '') && bytes >= 30)
  async function submit() {
    if (action === 'detail') { close(); return }
    setBusy(true)
    setError('')
    try {
      const result = await fanRequest<Merge>(path, 'change', {
        action: preview ? 'preview' : action, side, id: tag?.id, name, target, revision: merge?.revision,
        openids: fan ? [fan.openid] : openids, tags: chosen, remark, wx_remark: wxRemark,
      })
      if (preview) setMerge(result)
      else { refresh(); close() }
    } catch (e) { setError(errorText(e)); setMerge(undefined); refresh() }
    finally { setBusy(false) }
  }
  const picker = <Select mode="multiple" value={chosen} onChange={setChosen} placeholder="选择标签" showSearch={{ optionFilterProp: 'label' }}
    options={tags.map(t => ({ value: t.id, label: t.name + ' · ' + origin(t) }))} />
  return <Modal open centered width={540} title={titles[action]} onCancel={close} confirmLoading={busy}
    okButtonProps={{ disabled, danger: ['delete','discard'].includes(action) }} onOk={submit}
    okText={preview ? '核对合并人数' : action === 'link' ? '确认关联' : action === 'retry' ? '重试未成功变更' : '确定'}>
    <div className="oa-fans"><div className="modalbody">
      {error && <Alert type="error" title={error} />}
      {fan && <div><FanIDs fan={fan} full /></div>}
      {fan && action === 'detail' && <dl>
        <dt>本地备注</dt><dd>{fan.remark || '—'}</dd><dt>微信备注</dt><dd>{fan.wx_remark || '—'}</dd>
        <dt>标签</dt><dd>{tags.filter(t => chosen.includes(t.id)).map(t => t.name).join('、') || '—'}</dd>
        <dt>关注来源</dt><dd>{sceneName(fan.scene)}</dd><dt>关注时间</dt><dd>{dateTime(fan.followed)}</dd>
      </dl>}
      {action === 'edit' && <>
        <label>本地备注<Input value={remark} maxLength={128} onChange={e => setRemark(e.target.value)} /></label>
        <label>微信备注<Input value={wxRemark} disabled={!canRemark} onChange={e => setWXRemark(e.target.value)} />
          <small className="subtle">{canRemark ? '少于 30 字节，当前 '+bytes+' 字节' : '需认证服务号和微信用户管理授权'}</small></label>
        <div>标签{picker}</div><Alert type="info" title="微信备注、微信标签及已关联标签的修改将同步到微信。" />
      </>}
      {openids && <>已选择 {openids.length} 位粉丝{picker}<span className="subtle">已关联标签的成员变更将同步到微信。</span></>}
      {['create','rename'].includes(action) && <><label>标签名称<Input value={name} maxLength={64} onChange={e => setName(e.target.value)} /></label>
        {tag?.local && tag.wx_id && <Alert type="info" title="关联两端的标签名称将一起更新。" />}</>}
      {action === 'link' && <>
        <b>{source}标签「{tag?.name}」</b>
        <Select value={target} onChange={v => {setTarget(v); setMerge(undefined)}} options={[
          { value: '', label: '新建同名' + other + '标签并关联' },
          ...tags.filter(t => !t.pending && (local ? !t.local : !t.wx_id)).map(t => ({ value: t.id, label: t.name + ' · ' + t.count + ' 人' })),
        ]} />
        {merge && <div className="merge">{[['本地',merge.local],['微信',merge.wx],['重复',merge.overlap],['合并后',merge.total]].map(([label,n]) =>
          <div key={label}><span>{label}</span><b>{n}</b></div>)}</div>}
        <Alert type="info" title="首次关联按 OpenID 合并去重，采用微信标签名称。后续双向同步名称和成员。" />
      </>}
      {action === 'unlink' && <>确认解除「{tag?.name}」的关联？两端保留各自当前成员，停止同步。</>}
      {action === 'delete' && <>确认删除{source}标签「{tag?.name}」？{tag?.local && tag.wx_id && '同时解除关联，对端标签及成员保留。'}</>}
      {action === 'retry' && <><b>「{tag?.name}」有 {tag?.pending} 项差异</b>
        <p>目标 {tag?.count} 人，微信已确认 {tag?.actual} 人。差异解决前无法按此标签群发。</p>
        <Button danger type="link" onClick={() => setAction('discard')}>放弃未同步变更</Button></>}
      {action === 'discard' && <>将重新核对微信名称和差异成员，并修正「{tag?.name}」。确认放弃本地未同步变更？</>}
    </div></div>
  </Modal>
}
