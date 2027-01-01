import type { InputRef } from 'antd'
import { SubscriptionPreview } from './SubscriptionPreview'
import { FanRecipientPicker } from './FanRecipientPicker'
import { useRef, useState } from 'react'
import { HolderOutlined, ReloadOutlined } from '@ant-design/icons'
import { Alert, Button, Checkbox, Empty, Input, Modal, Radio, Segmented, Select, Space, Table, Tag, Typography } from 'antd'
import { ApiError, errorText, type NotificationAccount, type ApiPath } from '../lib/api'
import { authorizerPath } from '../lib/model'
import { exampleRows, parseTemplateFields, postNotification, type Category, type Keyword, type MessageList, type MessageTemplate, type PublicTemplate } from '../lib/notifications'
import { useRequest } from '../lib/useRequest'
import { Loading, RequestError } from '../ui'

type Props = { tid: string; account: NotificationAccount; kind: 'oa_template' | 'oa_subscribe'; canManage: boolean; canSend: boolean; canViewFans: boolean }
type Dialog = { kind: 'detail' | 'send' | 'delete'; item: MessageTemplate }
  | { kind: 'keywords'; item: PublicTemplate } | { kind: 'added'; id: string } | { kind: 'deleted' | 'number' }
const pageSize = 20
const modal = { open: true, centered: true, width: 820, className: 'subscribe-dialog' }
const typeLabel = (type?: number) => type === 2 ? '一次性' : type === 3 ? '长期' : '其他'
const invalid = '无法完整识别模板字段，请查看详情并核对微信模板。'

const industry = (item: MessageTemplate) => [item.primary_industry, item.deputy_industry].filter(Boolean).join(' / ') || '—'

function TemplateID({ id }: { id: string }) {
  return <Typography.Text className="mono" copyable={{ text: id }} title={id}><span>{id}</span></Typography.Text>
}

export function Notifications(props: Props) {
  const { account, tid, kind, canManage, canSend } = props
  if (account.account_type !== 1 || account.service_type !== 2) return <Alert type="warning" title="仅认证服务号支持此栏目。" />
  if (account.auth_status !== 1) return <Alert type="warning" title="授权已失效，请返回微信工作台重新授权。" />
  if (account.verify_type !== 0) return <Alert type="warning" title="请在微信公众平台核对服务号认证状态。" />
  const path = `${authorizerPath(tid, account.appid)}/${kind === 'oa_template' ? 'template-messages' : 'subscription-notices'}` as const
  return <Templates key={`${path}:${canManage}:${canSend}:${props.canViewFans}`} {...props} path={path} />
}

function Templates({ path, account, kind, canManage, canSend, canViewFans, tid }: Props & { path: ApiPath }) {
  const traditional = kind === 'oa_template'
  const sender = [account.nick_name, account.appid].filter(Boolean).join(' · ')
  const [library, setLibrary] = useState('我的模板')
  const [dialog, setDialog] = useState<Dialog>()
  const trigger = useRef<HTMLButtonElement | null>(null)
  const refreshButton = useRef<HTMLButtonElement>(null)
  const [category, setCategory] = useState<number>()
  const [page, setPage] = useState(1)
  const mine = library === '我的模板'
  const [templates, reload] = useRequest<MessageList<MessageTemplate>>(mine ? `${path}/templates` : null)
  const [categories, refresh] = useRequest<MessageList<Category>>(mine ? null : `${path}/categories`)
  const options = categories.status === 'success' ? categories.data.items : []
  const selected = options.find(c => c.id === category) ?? options[0]
  const start = (page - 1) * pageSize
  const [titles, reloadTitles] = useRequest<MessageList<PublicTemplate>>(selected
    ? `${path}/public-templates?category_id=${selected.id}&start=${start}&limit=${pageSize}` : null)
  const rows = templates.status === 'success' ? templates.data.items : []
  const added = dialog?.kind === 'added' ? rows.find(t => t.template_id === dialog.id) : undefined
  function close() {
    setDialog(undefined)
    const button = trigger.current?.isConnected ? trigger.current : refreshButton.current
    button?.focus()
  }
  function changed(id?: string) {
    setLibrary('我的模板')
    reload()
    setDialog(id ? { kind: 'added', id } : { kind: 'deleted' })
  }
  function sendButton(item: MessageTemplate) {
    const valid = parseTemplateFields(item.content).length > 0
    return canSend && <Button size="small" type="link" disabled={!valid} title={valid ? undefined : invalid}
      onClick={() => setDialog({ kind: 'send', item })}>测试发送</Button>
  }
  return <section className="table-panel" onClickCapture={event => {
    if (!dialog && event.target instanceof Element) trigger.current = event.target.closest('button')
  }}>
    <div className="notification-tools">
      {traditional ? <strong>我的模板</strong> : <Segmented options={['我的模板', '公共模板库']} value={library} onChange={value => {
        setLibrary(value)
        if (value === '我的模板') reload()
        else { setPage(1); refresh(); reloadTitles() }
      }} />}
      <Space>
        {traditional && canManage && <Button type="primary" onClick={() => setDialog({ kind: 'number' })}>按编号添加</Button>}
        {!mine && <Select aria-label="服务类目" value={selected?.id} placeholder="服务类目" options={options.map(c => ({ label: c.name, value: c.id }))}
          onChange={id => { setCategory(id); setPage(1) }} />}
        <Button ref={refreshButton} icon={<ReloadOutlined />} onClick={() => { if (mine) reload(); else { refresh(); reloadTitles() } }}>刷新</Button>
      </Space>
    </div>
    <div className="notification-note subtle">{traditional ? '仅向已关注服务号的用户发送重要服务通知，禁止营销。' : '接收人须主动订阅通知。'}如不确定是否已开通，请到微信公众平台核对。</div>
    {mine && (templates.status === 'error' ? <RequestError error={templates.error} retry={reload} /> :
      <Table<MessageTemplate> size="small" rowKey="template_id" tableLayout="fixed" loading={templates.status === 'loading'} dataSource={rows}
        locale={{ emptyText: traditional ? '暂无模板' : '暂无模板，可从公共模板库选用。' }} pagination={false} columns={[
          { title: '序号', width: 56, render: (_, __, index) => index + 1 },
          { title: '模板标题', width: '30%', render: (_, item) => {
            const summary = parseTemplateFields(item.content).map(field => field.label).join('、')
            return <>{item.title}<div className="subscribe-summary subtle" title={summary}>{summary || '无法识别字段，请查看详情'}</div></>
          } },
          traditional ? { title: '所属行业', width: '19%', render: (_, item) => industry(item) } :
          { title: '类型', width: 86, render: (_, item) => <Tag>{typeLabel(item.type)}</Tag> },
          { title: '模板 ID', render: (_, item) => <div className="subscribe-id"><TemplateID id={item.template_id} /></div> },
          { title: '操作', width: 200, render: (_, item) => <>
            <Button size="small" type="link" onClick={() => setDialog({ kind: 'detail', item })}>详情</Button>
            {sendButton(item)}
            {canManage && <Button size="small" type="link" danger onClick={() => setDialog({ kind: 'delete', item })}>删除</Button>}
          </> },
        ]} />)}
    {!mine && (categories.status === 'error' ? <RequestError error={categories.error} retry={refresh} /> :
      categories.status === 'loading' ? <Loading /> : !selected ? <Empty description="暂无订阅通知类目，请到微信公众平台核对。" /> :
      titles.status === 'error' ? <RequestError error={titles.error} retry={reloadTitles} /> :
      <Table<PublicTemplate> size="small" rowKey="tid" tableLayout="fixed" loading={titles.status === 'loading'}
        locale={{ emptyText: '此类目暂无公共模板' }} dataSource={titles.status === 'success' ? titles.data.items : []}
        pagination={{ pageSize, current: page, total: titles.status === 'success' ? titles.data.total : 0, onChange: setPage, showSizeChanger: false, hideOnSinglePage: true }}
        columns={[
          { title: '序号', width: 56, render: (_, __, index) => start + index + 1 },
          { title: '模板标题', width: '30%', render: (_, item) => <>{item.title}<div className="subtle">公共标题 ID · {item.tid}</div></> },
          { title: '类型', width: 86, render: (_, item) => <Tag>{typeLabel(item.type)}</Tag> },
          { title: '所属类目', render: (_, item) => options.find(c => c.id === item.category_id)?.name ?? selected.name },
          { title: '操作', width: 180, render: (_, item) => <>
            <Button size="small" type="link" onClick={() => setDialog({ kind: 'keywords', item })}>{canManage ? '选用' : '查看关键词'}</Button>
          </> },
        ]} />)}
    {dialog?.kind === 'detail' && <Modal {...modal} title="模板详情" onCancel={close} footer={<>{sendButton(dialog.item)}<Button onClick={close}>关闭</Button></>}>
      <h2>{dialog.item.title} · {traditional ? industry(dialog.item) : typeLabel(dialog.item.type)}</h2>
      <TemplateID id={dialog.item.template_id} />
      <div className="subscribe-grid">
        <div><h3>字段</h3><p>{dialog.item.content}</p>
          {!parseTemplateFields(dialog.item.content).length && <Alert type="warning" title={invalid} />}
          {Object.entries(dialog.item.enums ?? {}).map(([key, values]) => <p key={key}>{key} 可选值 · {values.join('、')}</p>)}
        </div>
        <aside><h3>示例</h3><p>{dialog.item.example || '暂无示例'}</p></aside>
      </div>
    </Modal>}
    {dialog?.kind === 'keywords' && <Keywords path={path} item={dialog.item} select={canManage} sender={account.nick_name || account.appid} close={close} changed={changed} />}
    {dialog?.kind === 'number' && <AddByNumber path={path} close={close} changed={changed} />}
    {dialog?.kind === 'delete' && <DeleteTemplate path={path} sender={sender} item={dialog.item} close={close} changed={changed} />}
    {dialog?.kind === 'send' && <TestSend accountPath={authorizerPath(tid, account.appid)} canPick={canViewFans} nickname={account.nick_name || account.appid} traditional={traditional} path={path} sender={sender} item={dialog.item} close={close} />}
    {(dialog?.kind === 'added' || dialog?.kind === 'deleted') && <Modal {...modal} width={520} title={dialog.kind === 'added' ? '模板已添加' : '模板已删除'}
      onCancel={close} footer={<>{added && sendButton(added)}<Button onClick={close}>查看我的模板</Button></>}>
      {dialog.kind === 'added' && <p>模板 ID <TemplateID id={dialog.id} /></p>}
      {templates.status === 'loading' ? <Loading /> : (templates.status === 'error' || (dialog.kind === 'added' && !added)) &&
        <Alert type="warning" title="暂未读取到最新列表，请刷新核对。" action={<Button onClick={reload}>刷新我的模板</Button>} />}
    </Modal>}
  </section>
}

type EditorProps = { path: ApiPath; sender: string; item: MessageTemplate; close: () => void }

function useWrite() {
  const locked = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [unknown, setUnknown] = useState(false)
  async function run(write: () => Promise<void>) {
    if (locked.current) return
    locked.current = true
    setBusy(true)
    setError('')
    try { await write() }
    catch (cause) {
      // OA 明确拒绝才允许修改后重试。网络错误、超时和无法确认的回包保持锁定。
      const rejected = cause instanceof ApiError && cause.subCode !== 50203 &&
        ([400, 401, 403, 404, 413, 429].includes(cause.code) || (cause.code === 502 && cause.subCode === 50200))
      if (!rejected) {
        setUnknown(true)
      } else {
        locked.current = false
        setError(errorText(cause))
      }
    } finally { setBusy(false) }
  }
  return { busy, unknown, error, run }
}

function DeleteTemplate({ path, sender, item, close, changed }: EditorProps & { changed: () => void }) {
  const { busy, error, unknown, run } = useWrite()
  return <Modal {...modal} width={500} title={`删除「${item.title}」？`} onCancel={() => !busy && close()}
    footer={<><Button disabled={busy} onClick={close}>取消</Button>
      {!unknown && <Button danger type="primary" loading={busy} onClick={() => run(async () => {
        await postNotification(`${path}/templates/delete`, { template_id: item.template_id })
        changed()
      })}>确认删除</Button>}</>}>
    <p>服务号 · {sender}</p><TemplateID id={item.template_id} />
    <Alert type={error ? 'error' : 'warning'} showIcon title={unknown ? '删除结果未知，请先刷新我的模板核实。' : error || '删除后此 ID 将失效，使用它的业务将无法继续发送消息。'} />
  </Modal>
}

function Keywords({ path, item, select, close, changed, sender }: {
  path: ApiPath; item: PublicTemplate; select: boolean; close: () => void; changed: (id: string) => void
  sender: string
}) {
  const [result, retry] = useRequest<MessageList<Keyword>>(`${path}/keywords?tid=${encodeURIComponent(item.tid)}`)
  const [selection, setChosen] = useState<Keyword[]>()
  const [scene, setScene] = useState('')
  const dragged = useRef<number | null>(null)
  const { busy, unknown, error, run } = useWrite()
  const count = Array.from(scene.trim()).length
  const items = result.status === 'success' ? result.data.items : []
  const chosen = selection ?? items.slice(0, 5)
  const ordered = [...chosen, ...items.filter(field => !chosen.some(k => k.kid === field.kid))]
  function move(from: number, to: number) {
    if (busy || unknown || to < 0 || to >= chosen.length || from === to) return
    const sorted = [...chosen]
    sorted.splice(to, 0, ...sorted.splice(from, 1))
    setChosen(sorted)
  }
  return <Modal {...modal} width={852} title={`${select ? '选用模板' : '查看关键词'} · ${item.title}`} onCancel={() => !busy && close()}
    footer={<><Button disabled={busy} onClick={close}>{select ? '取消' : '关闭'}</Button>
      {select && !unknown && <Button type="primary" loading={busy} disabled={chosen.length < 2 || !count || count > 15}
        onClick={() => run(async () => {
          const result = await postNotification<{ template_id: string }>(`${path}/templates`, {
            tid: item.tid, kid_list: chosen.map(field => field.kid), scene_desc: scene.trim(),
          })
          if (!result.template_id?.trim()) throw new Error()
          changed(result.template_id)
        })}>添加模板</Button>}</>}>
    {result.status === 'loading' ? <Loading /> : result.status === 'error' ? <RequestError error={result.error} retry={retry} /> :
      !items.length ? <Empty description="暂无可用关键词" /> : <div className="subscribe-grid subscribe-edit">
        <div className="subscribe-selection">
          <h3>关键词<span className="subtle">{select ? `已选 ${chosen.length} / 5 · 至少 2 项` : `共 ${items.length} 项`}</span></h3>
          <div className="subscribe-keywords">{ordered.map((field, index) => {
            const checked = index < chosen.length
            const text = <span><strong>{field.name}</strong><code>{field.rule}</code><span className="subtle">{field.example || '暂无示例'}</span></span>
            return <div className="subscribe-keyword" key={field.kid}
              onDragOver={event => { if (checked) event.preventDefault() }} onDrop={event => {
                event.preventDefault()
                if (dragged.current !== null) move(dragged.current, index)
                dragged.current = null
              }}>
              {select ? <Checkbox checked={checked} disabled={busy || unknown || (!checked && chosen.length >= 5)}
                onChange={() => setChosen(checked ? chosen.filter(k => k.kid !== field.kid) : [...chosen, field])}>{text}</Checkbox> : text}
              {select && checked && <Button type="text" className="subscribe-grip" icon={<HolderOutlined />} draggable
                aria-label={'排序 ' + field.name} title="拖动排序 · Alt / Option + ↑ ↓" disabled={busy || unknown}
                onDragStart={() => { dragged.current = index }} onDragEnd={() => { dragged.current = null }}
                onKeyDown={event => {
                  if (event.altKey && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
                    event.preventDefault()
                    const button = event.currentTarget
                    move(index, index + (event.key === 'ArrowUp' ? -1 : 1))
                    requestAnimationFrame(() => button.focus())
                  }
                }} />}
            </div>
          })}</div>
          {select && <label>服务场景
            <Input aria-label="服务场景" placeholder="请填写服务场景" disabled={busy || unknown} value={scene} status={count > 15 ? 'error' : undefined}
              suffix={count + ' / 15'} onChange={event => setScene(event.target.value)} />
          </label>}
        </div>
        <SubscriptionPreview title={item.title} sender={sender} action="查看详情"
          rows={chosen.map(field => ({ label: field.name, value: field.example }))} />
      </div>}
    {unknown ? <Alert type="warning" title="添加结果未知，请先刷新我的模板核实。" /> : error && <Alert type="error" title={error} />}
  </Modal>
}

function Order<T extends { name: string; kid?: number; example?: string }>({ chosen, setChosen, disabled, remove }: {
  chosen: T[]; setChosen: (list: T[]) => void; disabled: boolean; remove?: (index: number) => void
}) {
  const dragged = useRef<number | null>(null)
  function move(from: number, to: number) {
    if (disabled || to < 0 || to >= chosen.length) return
    const sorted = [...chosen]
    sorted.splice(to, 0, ...sorted.splice(from, 1))
    setChosen(sorted)
  }
  return <>
    <p className="subtle">拖拽或聚焦后用 Alt / Option + ↑ ↓ 调整顺序。</p>
    <div aria-live="polite">{chosen.map((field, index) => <div className="notification-field" key={field.kid ?? field.name}><button type="button" className="subscribe-sort" draggable
      disabled={disabled} onDragStart={() => { dragged.current = index }} onDragEnd={() => { dragged.current = null }}
      onDragOver={event => event.preventDefault()} onDrop={event => {
        event.preventDefault()
        if (dragged.current !== null) move(dragged.current, index)
        dragged.current = null
      }} onKeyDown={event => {
        if (event.altKey && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
          event.preventDefault()
          const button = event.currentTarget
          move(index, index + (event.key === 'ArrowUp' ? -1 : 1))
          requestAnimationFrame(() => button.focus())
        }
      }}><HolderOutlined /> {index + 1}. {field.name} {field.example}</button>
      {remove && <Button type="link" aria-label={'移除' + field.name} disabled={disabled} onClick={() => remove(index)}>移除</Button>}
    </div>)}</div>
  </>
}

function TestSend({ accountPath, canPick, nickname, path, sender, item, close, traditional }: EditorProps & { accountPath: ApiPath; canPick: boolean; nickname: string; traditional: boolean }) {
  const fields = parseTemplateFields(item.content)
  const [picking, setPicking] = useState(false)
  const recipientInput = useRef<InputRef>(null)
  function back() {
    setPicking(false)
    requestAnimationFrame(() => recipientInput.current?.focus())
  }
  const [recipient, setRecipient] = useState('')
  const [values, setValues] = useState<Record<string, string>>({})
  const [page, setPage] = useState('')
  const [jump, setJump] = useState('不跳转')
  const [url, setURL] = useState('')
  const [choice, setChoice] = useState<string>()
  const [targets, retry] = useRequest<MessageList<{ appid: string; name: string; ownership: string }>>(jump === '小程序' ? `${path}/targets` : null)
  const targetOptions = targets.status === 'success' ? targets.data.items : []
  const target = targetOptions.find(row => row.appid === choice)
  const destination = target ? `${target.name} · ${target.appid} · ${page.trim()}` : url.trim() || '不跳转'
  const [confirm, setConfirm] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const { busy, error, unknown, run } = useWrite()
  const examples = exampleRows(item.example || '', fields.map(field => field.label))
  const sample = !confirm && !Object.values(values).some(Boolean) && examples.some(text => text !== '—')
  const validRecipient = /^[a-zA-Z0-9_-]+$/.test(recipient.trim())
  const valid = validRecipient && fields.length && fields.every(field => values[field.key]?.trim())
    && (jump === '不跳转' || (jump === '网页' ? /^https?:\/\/[^\s/]+/i.test(url.trim()) && URL.canParse(url.trim()) : target && page.trim()))
  async function send() {
    const result = await postNotification<{ accepted: boolean }>(`${path}/test-send`, {
      touser: recipient.trim(), template_id: item.template_id, url: url.trim() || undefined,
      miniprogram: target && { appid: target.appid, pagepath: page.trim() }, target_ownership: target?.ownership,
      data: Object.fromEntries(fields.map(({ key }) => [key, { value: values[key] }])),
    })
    if (result.accepted !== true) throw new Error()
    setAccepted(true)
  }
  if (unknown || accepted) return <Modal {...modal} width={480} title="测试发送" onCancel={close} footer={<Button onClick={close}>关闭</Button>}>
    <Alert type={accepted ? 'success' : 'warning'} showIcon title={accepted ? '微信已受理' : '发送结果未知'}
      description={accepted ? '请在接收人的手机上核实收信情况。' : '请先核实手机收信和操作日志，避免重复发送。'} />
  </Modal>
  return <Modal {...modal} width={traditional ? 820 : 852} keyboard={!picking}
    wrapProps={{ onKeyDown: (event: React.KeyboardEvent) => {
      if (picking && event.key === 'Escape') {
        event.stopPropagation()
        back()
      }
    } }}
    title={confirm ? '确认测试发送' : '测试发送 · ' + item.title} onCancel={() => !busy && close()}
    footer={picking ? <Button onClick={back}>返回手输</Button> : confirm ? <>
      <Button disabled={busy} onClick={() => setConfirm(false)}>返回修改</Button>
      <Button type="primary" loading={busy} onClick={() => run(send)}>确认发送</Button>
    </> : <><Button onClick={close}>取消</Button><Button type="primary" disabled={!valid} onClick={() => setConfirm(true)}>预览确认</Button></>}>
    {confirm && <Alert type="warning" showIcon title={traditional ? '将真实发送微信消息，接收人须已关注服务号，禁止营销。' : '将真实发送微信消息，接收人须已订阅。' + (item.type === 2 ? '成功发送会消耗一次订阅机会。' : '')} />}
    <div className={traditional ? 'subscribe-grid' : 'subscribe-grid subscribe-edit'}>
      {picking ? <FanRecipientPicker path={accountPath} onPick={id => { setRecipient(id); back() }} /> : confirm ? <div className="subscribe-review">
        <p>发送账号 {sender}</p><p>接收人 {recipient.trim()}</p><p>模板 {item.title}</p><TemplateID id={item.template_id} />
        <p>跳转目标 {destination}</p>
      </div> : <div>
        <label htmlFor="subscription-recipient">接收人 OpenID</label>
        <div className="subscribe-recipient">
          <Input id="subscription-recipient" ref={recipientInput} aria-label="接收人 OpenID" autoComplete="off" placeholder="输入 OpenID"
            value={recipient} onChange={event => setRecipient(event.target.value)} />
          {!traditional && canPick && <Button onClick={() => setPicking(true)}>选择粉丝</Button>}
        </div>
        {recipient && !validRecipient && <Typography.Text type="danger">请填写单个有效的 OpenID</Typography.Text>}
        {!traditional && <h3>通知内容<span className="subtle">{sample ? '微信示例' : '实时预览'}</span></h3>}
        {fields.map(({ label, key }, index) => {
          const options = item.enums?.[key]
          const change = (value: string) => setValues({ ...values, [key]: value })
          return <label key={key}>{label} <code>{key}</code>
            {options ? <Select aria-label={key} value={values[key]} options={options.map(value => ({ value }))} onChange={change} />
              : <Input aria-label={key} placeholder={traditional || examples[index] === '—' ? undefined : examples[index]} autoComplete="off" value={values[key] ?? ''} onChange={event => change(event.target.value)} />}
          </label>
        })}
        <Radio.Group aria-label="跳转方式" options={['不跳转', '网页', '小程序']} value={jump} onChange={e => {
          if (e.target.value === '小程序') retry()
          setJump(e.target.value)
          setURL('')
          setChoice(undefined)
          setPage('')
        }} />
        {jump === '网页' && <label>网页链接<Input aria-label="网页链接" autoComplete="off" placeholder="完整的 http 或 https 链接" value={url} onChange={e => setURL(e.target.value)} /></label>}
        {jump === '小程序' && (targets.status === 'error' ? <RequestError error={targets.error} retry={retry} /> :
          targets.status === 'loading' ? <Loading /> : !targetOptions.length ?
            <Alert type="info" title="暂无可选小程序，请核对授权与账号分配，或改用其他跳转方式。" /> : <>
              <label>目标小程序<Select aria-label="目标小程序" placeholder="选择同空间已授权的小程序" value={choice} onChange={setChoice}
                options={targetOptions.map(row => ({ value: row.appid, label: row.name + ' · ' + row.appid }))} /></label>
              <label>页面路径<Input aria-label="页面路径" autoComplete="off" placeholder="页面路径，可带查询参数" value={page} onChange={e => setPage(e.target.value)} /></label>
              <span className="subtle">请在微信公众平台核对小程序关联。</span>
            </>)}
      </div>}
      {traditional ? <aside><h3>{item.title}</h3>
        {fields.map(({ label, key }) => <p key={key}><span className="subtle">{label} </span>{values[key] || '—'}</p>)}
        {!confirm && item.example && <p className="subtle">微信示例<br />{item.example}</p>}
      </aside> : <SubscriptionPreview title={item.title} sender={nickname}
        action={jump === '不跳转' ? '' : jump === '网页' ? '查看详情' : '进入小程序查看'}
        rows={fields.map(({ label, key }, index) => ({ label, value: sample ? examples[index] : values[key] }))} />}
    </div>
    {error && <Alert type="error" title={error} />}
  </Modal>
}

function AddByNumber({ path, close, changed }: { path: ApiPath; close: () => void; changed: (id: string) => void }) {
  const [number, setNumber] = useState('')
  const [name, setName] = useState('')
  const [chosen, setChosen] = useState<{ name: string }[]>([])
  const { busy, unknown, error, run } = useWrite()
  const disabled = busy || unknown
  const duplicate = chosen.some(k => k.name === name.trim())
  function add() {
    if (disabled || duplicate || !name.trim()) return
    setChosen([...chosen, { name: name.trim() }])
    setName('')
  }
  return <Modal {...modal} title="按编号添加" onCancel={() => !busy && close()}
    footer={<><Button disabled={busy} onClick={close}>取消</Button>
      {!unknown && <Button type="primary" loading={busy} disabled={!number.trim() || !!name.trim()} onClick={() => run(async () => {
        const result = await postNotification<{ template_id: string }>(`${path}/templates`, {
          template_id_short: number.trim(), keyword_name_list: chosen.map(field => field.name),
        })
        if (typeof result.template_id !== 'string' || !result.template_id.trim()) throw new Error()
        changed(result.template_id)
      })}>添加模板</Button>}</>}>
    <div className="subscribe-grid">
      <div>
        <label>模板编号<Input aria-label="模板编号" disabled={disabled} value={number} onChange={e => setNumber(e.target.value)} placeholder="微信公众平台中的模板编号" /></label>
        <label>关键词原名</label>
        <Space.Compact block><Input aria-label="关键词原名" value={name} disabled={disabled} placeholder="输入原名后回车加入"
          onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) add() }} />
          <Button disabled={disabled || duplicate || !name.trim()} onClick={add}>加入</Button>
        </Space.Compact>
        {duplicate && <Typography.Text type="danger">已加入此关键词</Typography.Text>}
        <p className="subtle">类目模板按微信公众平台列出的原名逐项加入，行业模板可留空。</p>
      </div>
      <aside><h3>关键词顺序</h3><Order chosen={chosen} setChosen={setChosen} disabled={disabled}
        remove={index => setChosen(chosen.filter((_, i) => i !== index))} /></aside>
    </div>
    {unknown ? <Alert type="warning" title="添加结果未知，请先刷新我的模板核实。" /> : error && <Alert type="error" title={error} />}
  </Modal>
}
