import { Alert, Button, Checkbox, Input, Modal, Select, Space, Typography } from 'antd'
import { useState } from 'react'
import { errorText } from '../../lib/api'
import { candidates, linkState, miniID, type LinkTarget, type MiniLinksControl } from '../../lib/miniLinks'
import { workspacePath, type WeChatAccount } from '../../lib/model'
import { useRequest } from '../../lib/useRequest'

export function LinkDialog({ tenant, account, links, target, close }: {
  tenant: string; account: WeChatAccount; links: MiniLinksControl; target: LinkTarget; close: () => void
}) {
  const [accounts] = useRequest<{ items: WeChatAccount[] }>(target.appid ? null : `${workspacePath(tenant)}/authorizers`)
  const [id, setID] = useState(target.appid)
  const [show, setShow] = useState(false)
  const [notify, setNotify] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const options = accounts.status === 'success' ? candidates(accounts.data.items).map(a => {
    const state = linkState(links.items!, a.appid)
    return { value: a.appid, label: a.nick_name + ' · ' + a.appid + ' · ' + state.label, disabled: !state.canLink || !!links.pendingFor(a.appid) }
  }) : []
  const unlink = target.unlink
  const name = target.nickname || id
  const title = unlink ? '解除关联' : confirming ? '确认通知公众号粉丝' : '关联小程序'
  const change = (value: string) => { setID(value.trim()); setError('') }

  async function submit() {
    if (busy) return
    if (!miniID.test(id) || id === account.appid) return setError('请填写正确的小程序 AppID。')
    if (links.pendingFor(id)) return setError('已有申请待核对，请刷新关联状态。')
    const state = linkState(links.items!, id)
    if (!unlink && !state.canLink) return setError('该小程序' + state.label + '，请刷新核对。')
    if (notify && !confirming) return setConfirming(true)
    setBusy(true)
    try {
      await links.submit({ appid: id, unlink }, notify, show)
      close()
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }
  return <Modal open centered width={490} title={title} confirmLoading={busy}
    onCancel={() => !busy && close()} onOk={submit} cancelText="取消" okText={unlink ? '申请解除' : confirming ? '确认发起关联' : '发起关联'}
    okButtonProps={{ danger: unlink || confirming }} cancelButtonProps={{ disabled: busy }}>
    <Space orientation="vertical" size={14} style={{ width: '100%' }}>
      <Space><b>{account.nick_name}</b><Typography.Text type="secondary" className="mono">{account.appid}</Typography.Text></Space>
      {unlink ? <p>确认申请解除与「{name}」的关联？公众号管理员确认后，使用该小程序的菜单可能无法正常跳转。</p>
        : confirming ? <p>关联「{name}」成功后，微信将向当前公众号的粉丝发送通知。确认发起关联？</p>
          : <>
            {target.appid ? target.nickname && <b>{target.nickname}</b> :
              <div>工作空间小程序
                <Select aria-label="工作空间小程序" style={{ width: '100%', marginTop: 6 }} options={options} disabled={busy}
                  loading={accounts.status === 'loading'} placeholder="选择小程序" showSearch={{ optionFilterProp: 'label' }}
                  value={options.find(o => o.value === id)?.value} onChange={change} />
                {accounts.status === 'error' && <Alert type="warning" title="小程序列表加载失败，可手填 AppID。" />}
              </div>}
            <label>小程序 AppID<Input aria-label="小程序 AppID" style={{ marginTop: 6 }} readOnly={!!target.appid || busy}
              placeholder="输入小程序 AppID" value={id} onChange={e => change(e.target.value)} /></label>
            <Checkbox checked={show} disabled={busy} onChange={e => setShow(e.target.checked)}>在公众号主页展示</Checkbox>
            <Checkbox checked={notify} disabled={busy} onChange={e => setNotify(e.target.checked)}>通知公众号粉丝</Checkbox>
          </>}
      {error && <Alert type="error" showIcon title={error} action={<Button size="small" onClick={() => { close(); links.refresh() }}>刷新状态</Button>} />}
    </Space>
  </Modal>
}
