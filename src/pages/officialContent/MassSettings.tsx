import { MobileOutlined, PlusOutlined, SettingOutlined } from '@ant-design/icons'
import { Alert, Button, Input, Modal, Popconfirm, Radio, Select, Space } from 'antd'
import { useState } from 'react'
import { api, errorText, type ApiPath } from '../../lib/api'
import type { WeChatAccount } from '../../lib/model'
import type { Draft } from '../../lib/officialContent'
import { useRequest } from '../../lib/useRequest'
import { Loading, RequestError } from '../../ui'
import { ConfirmAction } from './ContentActions'
import { contactExists, reprintText, speeds, speedText, type Contact, type MassConfig, type PublishAccess } from './publishing'

const contactTypes = ['微信号', 'OpenID']
const blankContact: Contact = { name: '', type: '微信号', value: '' }

export function ReprintPolicy({ value, change }: { value: boolean; change: (value: boolean) => void }) {
  return <div className="oa-pub-stack">
    <Radio.Group value={value} onChange={event => change(event.target.value)}>
      <Radio value={false}>{reprintText(false)}</Radio><Radio value={true}>{reprintText(true)}</Radio>
    </Radio.Group>
    {value && <small className="subtle">仅在原作者允许转载时继续。微信可能注明来源并替换正文和排版。</small>}
  </div>
}

export function MassSettings({ path, account, access }: { path: ApiPath; account: WeChatAccount; access: PublishAccess }) {
  const [result, retry] = useRequest<MassConfig>(`${path}/mass-settings`)
  const [changes, setChanges] = useState<MassConfig>({})
  const [confirm, setConfirm] = useState(false)
  const [edit, setEdit] = useState<{ index: number; contact: Contact }>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  if (result.status === 'loading') return <Loading />
  if (result.status === 'error') return <RequestError error={result.error} retry={retry} />
  const config = result.data
  const contacts = config.contacts ?? []
  const speed = changes.speed ?? config.speed
  const allow = changes.allow_reprint ?? !!config.allow_reprint
  const changed = speed !== config.speed || allow !== !!config.allow_reprint
  const duplicate = edit && contactExists(contacts, edit.contact, edit.index)

  async function save(body: MassConfig) {
    await api(`${path}/mass-settings`, { method: 'POST', body: body.contacts ? { ...body, contacts_version: config.contacts_version } : body })
    if (!body.contacts) setChanges({})
    setEdit(undefined)
    setSaved(true)
    retry()
  }

  async function submit(body: MassConfig) {
    setError('')
    setBusy(true)
    try { await save(body) }
    catch (cause) { setError(errorText(cause)) }
    finally { setBusy(false) }
  }

  function open(index: number) {
    setEdit({ index, contact: contacts[index] ?? blankContact })
    setError('')
  }

  const failure = error && <Alert title={error} type="error" showIcon />
  return <div className="oa-pub-stack oa-settings">
    {!edit && failure}
    {saved && !error && <Alert type="success" showIcon title="设置已保存，已重新读取当前账号配置。" closable onClose={() => setSaved(false)} />}
    {access.canMass && <section>
      <div className="oa-toolbar"><b><SettingOutlined /> 群发参数</b><span className="subtle">当前账号 {account.nick_name || account.appid}</span></div>
      <div className="oa-param"><b>群发速度</b><div className="oa-pub-stack">
        <Space><Radio.Group optionType="button" buttonStyle="solid" value={speed} disabled={busy}
          options={speeds.map((s, value) => ({ label: s + ' 万', value }))}
          onChange={event => setChanges({ ...changes, speed: event.target.value })} />人 / 分钟</Space>
        <small className="subtle">修改后影响此账号的所有群发任务。实际进度以微信处理结果为准。</small>
      </div></div>
      <div className="oa-param"><b>默认转载处理</b><div className="oa-pub-stack">
        <ReprintPolicy value={allow} change={allow_reprint => setChanges({ ...changes, allow_reprint })} />
        <small className="subtle">只对新建任务生效。发布时可单独调整。</small>
      </div></div>
      <div className="oa-toolbar">
        <span className="subtle">当前设置 {speedText(config.speed)} · {reprintText(config.allow_reprint)}</span>
        <Space>{changed && <Button onClick={() => setChanges({})}>撤销修改</Button>}
          <Button type="primary" disabled={!changed} loading={busy}
            onClick={() => speed !== config.speed ? setConfirm(true) : void submit({ allow_reprint: allow })}>保存设置</Button>
        </Space>
      </div>
      {confirm && <ConfirmAction title="确认修改账号群发速度？" okText="确认保存" onClose={() => setConfirm(false)}
        run={() => save({ speed, ...(allow !== !!config.allow_reprint && { allow_reprint: allow }) })}>
        <p>{speedText(config.speed)} → {speedText(speed)}</p>
        <p>「{account.nick_name || account.appid}」的所有群发任务都将使用新速度。</p>
        {allow !== !!config.allow_reprint && <p>新建任务默认选择「{reprintText(allow)}」。</p>}
      </ConfirmAction>}
    </section>}
    {access.canManage && <section>
      <div className="oa-toolbar"><b><MobileOutlined /> 常用预览接收人 {contacts.length} 人</b>
        <Button icon={<PlusOutlined />} disabled={busy} onClick={() => open(-1)}>添加接收人</Button></div>
      <p className="subtle">发送手机预览时可从这里选择一位接收人，名单修改后立即生效。</p>
      <table className="oa-drafts-table"><thead><tr><th>序号</th><th>备注名称</th><th>接收方式</th><th>微信号 / OpenID</th><th>操作</th></tr></thead>
        <tbody>{contacts.map((item, index) => <tr key={index}>
          <td>{index + 1}</td><td>{item.name}</td><td>{item.type}</td><td><code>{item.value}</code></td>
          <td><Button type="link" disabled={busy} onClick={() => open(index)}>编辑</Button>
            <Popconfirm title={`移除「${item.name}」？`} description="只从当前账号的预览名单中移除。" okText="移除" cancelText="取消"
              onConfirm={() => submit({ contacts: contacts.filter((_, i) => i !== index) })}>
              <Button type="link" danger disabled={busy}>移除</Button>
            </Popconfirm></td>
        </tr>)}</tbody></table>
      {edit && <Modal open centered title={edit.index < 0 ? '添加常用接收人' : '编辑常用接收人'} okText="保存" cancelText="取消"
        onCancel={() => { if (!busy) { setEdit(undefined); setError('') } }} confirmLoading={busy}
        okButtonProps={{ disabled: duplicate || !edit.contact.name.trim() || !edit.contact.value.trim() }}
        onOk={() => {
          const next = [...contacts]
          next[edit.index < 0 ? next.length : edit.index] = { name: edit.contact.name.trim(), type: edit.contact.type, value: edit.contact.value.trim() }
          void submit({ contacts: next })
        }}>
        <div className="oa-pub-stack">
          <label>备注名称<Input value={edit.contact.name} onChange={event => setEdit({ ...edit, contact: { ...edit.contact, name: event.target.value } })} /></label>
          <Radio.Group options={contactTypes} value={edit.contact.type} onChange={event => setEdit({ ...edit, contact: { ...edit.contact, type: event.target.value, value: '' } })} />
          <label>{edit.contact.type}<Input value={edit.contact.value} onChange={event => setEdit({ ...edit, contact: { ...edit.contact, value: event.target.value } })} /></label>
          {duplicate && <Alert type="warning" title={`该${edit.contact.type}已在预览名单中。`} />}
          {failure}
        </div>
      </Modal>}
    </section>}
  </div>
}

export function PhonePreview({ path, draft, account, onPreview, onClose }: { account?: WeChatAccount; onPreview?: () => void; path: ApiPath; draft: Draft; onClose: () => void }) {
  const [result, retry] = useRequest<MassConfig>(`${path}/mass-settings`)
  const [receiver, setReceiver] = useState(blankContact)
  const [sent, setSent] = useState(false)
  const contacts = result.status === 'success' ? result.data.contacts ?? [] : []
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function send() {
    setBusy(true)
    setError('')
    try {
      await api(`${path}/mass-preview`, { method: 'POST', body: {
        media_id: draft.media_id, revision: draft.revision, [receiver.type === '微信号' ? 'towxname' : 'touser']: receiver.value.trim(),
      } })
      setSent(true)
      onPreview?.()
    } catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
  }
  return <Modal open centered title="发送手机预览" onCancel={() => { if (!busy) onClose() }}
    okText="发送预览" cancelText="取消" onOk={send} confirmLoading={busy} okButtonProps={{ disabled: !draft.revision || !receiver.value.trim() }}
    footer={sent ? <Button onClick={onClose}>关闭</Button> : undefined}>
    {sent ? <Alert type="success" showIcon title="微信已受理预览请求，请在手机上查看。" /> :
      <div className="oa-pub-stack">
        {account && <strong>{account.nick_name}（{account.appid}）</strong>}
        {result.status === 'error' && <RequestError error={result.error} retry={retry} />}
        <Select placeholder="选择常用接收人，或在下方手动输入" value={receiver.name ? contacts.indexOf(receiver) : undefined}
          options={contacts.map((item, value) => ({ label: item.name + ' · ' + item.value, value }))}
          onChange={i => setReceiver(contacts[i])} />
        <Radio.Group options={contactTypes} value={receiver.type} onChange={event => setReceiver({ ...blankContact, type: event.target.value })} />
        <Input placeholder={'请输入' + receiver.type} value={receiver.value} onChange={event => setReceiver({ ...receiver, name: '', value: event.target.value })} />
        <small>仅发送本组 {draft.articles.length} 篇图文给此接收人，不会正式群发。微信号预览有每日次数限制。</small>
        {error && <Alert showIcon title={error} type="error" />}
      </div>}
  </Modal>
}
