import { PlusOutlined } from '@ant-design/icons'
import { Alert, Button, Checkbox, DatePicker, Form, Input, Modal, Space, Table, Typography } from 'antd'
import { useEffect, useRef, useState } from 'react'
import { createAccessKey, type Credentials } from '../lib/accessKeys'
import { ApiError, oaAPI } from '../lib/api'
import { loginPath, type Target } from '../routes'

type Row = {
  id: string; name: string; access_key: string; oauth: boolean; jssdk: boolean;
  callback_url: string; allowed_origins: string[]; expires_at: string | null; revoked_at: string | null; bindingChanged?: boolean;
}
type Values = {
  name: string; oauth?: boolean; jssdk?: boolean; callback_url?: string;
  origins?: string; expires_at?: { toISOString: () => string };
}

const date = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })

function keyStatus(row: Row) {
  if (row.revoked_at) return <span className="status-dot">已吊销</span>
  if (row.bindingChanged) return <span className="status-dot warning">归属已变更</span>
  if (row.expires_at && Date.parse(row.expires_at) <= Date.now()) return <span className="status-dot warning">已过期</span>
  return <span className="status-dot active">有效</span>
}

export function AccessKeys({ target, accountName }: { target: Target; accountName: string }) {
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [revision, setRevision] = useState(0)
  const [paging, setPaging] = useState({ current: 1, pageSize: 20 })
  const [error, setError] = useState('')
  const [dialog, setDialog] = useState<'create' | Row>()
  const [feedback, setFeedback] = useState('')
  const [busy, setBusy] = useState(false)
  const [credentials, setCredentials] = useState<Credentials>()
  const mutation = useRef<AbortController>(null)
  const [form] = Form.useForm<Values>()
  const oauth = Form.useWatch('oauth', form)
  const jsSDK = Form.useWatch('jssdk', form)
  const { tid, appid, page } = target
  useEffect(() => () => mutation.current?.abort(), [])
  useEffect(() => {
    const ctrl = new AbortController()
    void oaAPI<{ items: Row[]; binding_changed_ids: string[] }>({ tid, appid, page }, '/access-keys', { signal: ctrl.signal }).then(({ items, binding_changed_ids }) => {
      if (!ctrl.signal.aborted) {
        const changed = new Set(binding_changed_ids)
        setRows(items.map(row => ({ ...row, bindingChanged: changed.has(row.id) })))
      }
    }).catch((cause: unknown) => {
      if (ctrl.signal.aborted) return
      if (cause instanceof ApiError && cause.code === 401) window.location.replace(loginPath({ tid, appid, page }))
      else setError(cause instanceof ApiError ? cause.message : '暂时无法读取访问密钥。')
    }).finally(() => { if (!ctrl.signal.aborted) setLoading(false) })
    return () => ctrl.abort()
  }, [tid, appid, page, revision])

  function refresh() { setLoading(true); setError(''); setRevision(rev => rev + 1) }
  function report(cause: unknown) {
    if (cause instanceof ApiError && cause.code === 401) window.location.replace(loginPath(target))
    else if (cause instanceof ApiError && cause.code === 400) setFeedback('请核对权限、HTTPS 回调地址、页面来源和有效期。')
    else setFeedback(cause instanceof Error ? cause.message : '操作失败，请稍后重试。')
  }
  async function save(input: Values) {
    if (mutation.current) return
    if (!input.oauth && !input.jssdk) { setFeedback('请至少选择一项开放接口权限。'); return }
    const ctrl = new AbortController(); mutation.current = ctrl
    setFeedback(''); setBusy(true)
    try {
      const value = await createAccessKey(client_public_key => oaAPI(target, '/access-keys', { method: 'POST', signal: ctrl.signal, body: JSON.stringify({
        name: input.name, oauth: !!input.oauth, jssdk: !!input.jssdk, client_public_key,
        callback_url: input.oauth ? input.callback_url?.trim() : '',
        allowed_origins: input.jssdk ? (input.origins ?? '').split(/\s+/).filter(Boolean) : [],
        expires_at: input.expires_at?.toISOString() ?? null,
      }) }))
      if (ctrl.signal.aborted) return
      setCredentials(value); setDialog(undefined); form.resetFields(); refresh()
    } catch (cause) { if (!ctrl.signal.aborted) report(cause) }
    finally { if (!ctrl.signal.aborted) { mutation.current = null; setBusy(false) } }
  }
  async function revoke(row: Row) {
    if (mutation.current) return
    const ctrl = new AbortController(); mutation.current = ctrl
    setFeedback(''); setBusy(true)
    try {
      await oaAPI(target, `/access-keys/${row.id}/revoke`, { method: 'POST', signal: ctrl.signal })
      if (ctrl.signal.aborted) return
      setDialog(undefined); refresh()
    } catch (cause) { if (!ctrl.signal.aborted) report(cause) }
    finally { if (!ctrl.signal.aborted) { mutation.current = null; setBusy(false) } }
  }

  return <>
    <div className="page-heading">
      <div>
        <h1>访问密钥</h1>
        <p className="subtle">{accountName} · <Typography.Text className="mono" copyable>{target.appid}</Typography.Text></p>
      </div>
      <Button type="primary" icon={<PlusOutlined />} onClick={() => {
        setFeedback(''); form.resetFields(); setDialog('create')
      }}>创建密钥</Button>
    </div>
    {error && <Alert type="error" showIcon title={error} action={<Button onClick={refresh}>重试</Button>} />}
    {!error && <Table<Row> className="table-panel" size="small" tableLayout="fixed" rowKey="id" loading={loading} dataSource={rows} locale={{ emptyText: '尚未创建访问密钥' }}
      pagination={{ ...paging, onChange: (current, pageSize) => setPaging({ current, pageSize }) }} columns={[
        { title: '序号', width: 72, render: (_, __, i) => (paging.current - 1) * paging.pageSize + i + 1 },
        { title: '用途', width: '15%', dataIndex: 'name' },
        { title: 'AccessKey', width: '23%', render: (_, row) => <Typography.Text className="mono" copyable>{row.access_key}</Typography.Text> },
        { title: '权限与范围', render: (_, row) => <div className="key-scope">
          {row.oauth && <span>网页授权 · {row.callback_url}</span>}
          {row.jssdk && <span>JS-SDK · {row.allowed_origins.join('、')}</span>}
        </div> },
        { title: '有效期', width: 118, render: (_, row) => row.expires_at ? date.format(new Date(row.expires_at)) : '永久有效' },
        { title: '状态', width: 108, render: (_, row) => keyStatus(row) },
        { title: '操作', width: 72, render: (_, row) => row.revoked_at ? '—' : <Button size="small" type="link" danger onClick={() => { setFeedback(''); setDialog(row) }}>吊销</Button> },
      ]} />}
    <Modal centered open={dialog === 'create'} title="创建访问密钥" okText="创建密钥" cancelText="取消"
      confirmLoading={busy} onOk={() => form.submit()} onCancel={() => { if (!busy) setDialog(undefined) }}>
      <Form form={form} layout="vertical" onFinish={input => void save(input)}
        onFinishFailed={({ errorFields }) => {
          if (errorFields.length) form.scrollToField(errorFields[0].name, { focus: true })
        }}>
        <Form.Item label="所属公众号">{accountName} · {target.appid}</Form.Item>
        <Form.Item name="name" label="密钥用途" rules={[{ required: true, whitespace: true, message: '请输入密钥用途' }]}><Input maxLength={64} /></Form.Item>
        <Space>
          <Form.Item name="oauth" valuePropName="checked"><Checkbox>网页授权</Checkbox></Form.Item>
          <Form.Item name="jssdk" valuePropName="checked"><Checkbox>JS-SDK 签名</Checkbox></Form.Item>
        </Space>
        {oauth && <Form.Item name="callback_url" label="固定网页授权业务回调地址" rules={[{ required: true, message: '请输入固定 HTTPS 回调地址' }]}>
          <Input placeholder="https://example.com/callback" /></Form.Item>}
        {jsSDK && <Form.Item name="origins" label="允许的 JS-SDK 页面来源" extra="每行一项完整 HTTPS 来源，不填写页面路径。" rules={[{ required: true, message: '请至少填写一个 HTTPS 页面来源' }]}>
          <Input.TextArea rows={3} placeholder="https://example.com" /></Form.Item>}
        <Form.Item name="expires_at" label="到期时间" extra="留空表示永久有效。"><DatePicker showTime /></Form.Item>
      </Form>
      {feedback && <Alert type="error" showIcon title={feedback} />}
    </Modal>
    <Modal centered open={typeof dialog === 'object'} title="吊销访问密钥" okText="吊销" cancelText="取消" okButtonProps={{ danger: true }}
      confirmLoading={busy} onCancel={() => { if (!busy) setDialog(undefined) }} onOk={() => { if (typeof dialog === 'object') void revoke(dialog) }}>
      <p>吊销「{typeof dialog === 'object' ? dialog.name : ''}」后，该密钥将永久失效，使用此密钥的接入方无法继续调用开放接口。</p>
      {feedback && <Alert type="error" showIcon title={feedback} />}
    </Modal>
    <Modal centered open={!!credentials} title="请保存访问密钥" cancelButtonProps={{ style: { display: 'none' } }}
      okText="已保存" closable={false} mask={{ closable: false }} keyboard={false} onOk={() => setCredentials(undefined)}>
      <Alert type="warning" showIcon title="AccessSecret 仅显示一次。请在接入方后端安全保管，不要放入网页。" />
      {credentials && <dl className="credentials">
        <dt>AccessKey</dt><dd><Typography.Text className="mono" copyable>{credentials.access_key}</Typography.Text></dd>
        <dt>AccessSecret</dt><dd><Typography.Text className="mono" copyable>{credentials.access_secret}</Typography.Text></dd>
      </dl>}
    </Modal>
  </>
}
