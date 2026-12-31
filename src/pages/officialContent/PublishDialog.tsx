import { MobileOutlined } from '@ant-design/icons'
import { Alert, Avatar, Button, Modal, Popconfirm, Radio, Space } from 'antd'
import { useReducer, useState } from 'react'
import { api, ApiError, errorText, type ApiPath } from '../../lib/api'
import type { WeChatAccount } from '../../lib/model'
import { notifyContent, previewCover, type Draft, type PublishJob } from '../../lib/officialContent'
import { useRequest } from '../../lib/useRequest'
import { RequestError } from '../../ui'
import { ArticleDetail } from './ArticleDetail'
import { useAudience } from './AudiencePicker'
import { MassSettings, PhonePreview, ReprintPolicy } from './MassSettings'
import { Schedule } from './Schedule'
import { type ScheduleFields, reprintText, scheduleText, scheduleValue, speedText, type MassConfig, type PublishAccess } from './publishing'

export function PublishDialog({ planDate, onPreview, path, draft, account, access, onClose, showRecords, reload, initialIDs = [], onResolve }: {
  planDate?: string; onPreview?: () => void
  path: ApiPath; draft: Draft; account: WeChatAccount; access: PublishAccess; onClose: () => void
  showRecords: (id: string) => void; reload: () => void; initialIDs?: string[]; onResolve?: () => void
}) {
  const [mass, setMass] = useState(!access.canPublish || initialIDs.length > 0)
  const [scheduled, setScheduled] = useState(!!planDate)
  const [time, setTime] = useState<ScheduleFields>({ date: planDate ?? '' })
  const [policy, setPolicy] = useState<boolean>()
  const [settings, refresh] = useRequest<MassConfig>(access.canMass ? `${path}/mass-settings` : null)
  const [overlay, setOverlay] = useState<'preview' | 'settings' | 'detail'>()
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const config = settings.status === 'success' ? settings.data : undefined
  const allow = policy ?? !!config?.allow_reprint
  const target = useAudience(path, mass && access.canMass, access.canSelect, initialIDs)
  const label = mass ? '群发' : '发布'
  const action = '确认' + (scheduled ? '定时' : '立即') + label
  const disabled = !draft.revision ||
    (mass ? !access.canMass || !target.ready || !config : !access.canPublish)

  async function submit() {
    const scheduled_at = scheduled ? scheduleValue(time) : undefined
    if (scheduled && !scheduled_at) {
      setConfirm(false)
      return
    }
    setBusy(true)
    setError('')
    try {
      const job = await api<PublishJob>(`${path}/publish-jobs`, { method: 'POST', body: {
        media_id: draft.media_id, revision: draft.revision, mode: mass ? 'mass' : 'publish',
        scheduled_at,
        ...(mass && { audience: target.audience, allow_reprint: allow }),
        ...(draft.platform_changed && { confirmed_revision: draft.platform_revision }),
      } })
      notifyContent(path, 'records')
      notifyContent(path, 'wechat-drafts')
      notifyContent(path, 'drafts')
      showRecords(job.id)
    } catch (cause) {
      if (scheduled && cause instanceof ApiError && cause.code === 400) setConfirm(false)
      setError(errorText(cause))
    } finally { setBusy(false) }
  }

  const [, refreshSchedule] = useReducer((tick: number) => tick + 1, 0)
  const nextDisabled = disabled || (scheduled && !scheduleValue(time))
  function review() {
    setError('')
    if (!scheduled || scheduleValue(time)) setConfirm(true)
  }
  const next = <Button type="primary" disabled={nextDisabled} onClick={draft.platform_changed ? undefined : review}>下一步，确认{label}</Button>
  const name = account.nick_name || account.appid
  return <>
    <Modal open centered width={940} title={<Space size="large">{confirm ? action : '发布设置'}<small className="subtle">微信草稿 · {draft.articles.length} 篇图文</small></Space>}
      onCancel={() => { if (!busy) onClose() }} footer={<Space>
        {confirm ? <>
          <Button disabled={busy} onClick={() => { setConfirm(false); setError('') }}>上一步</Button>
          <Button loading={busy} type="primary" disabled={disabled || !!error} onClick={submit}>{action}</Button>
        </> : <>
          <Button onClick={onClose}>取消</Button>
          {draft.platform_changed ? <Popconfirm disabled={nextDisabled} title="仍要使用当前微信草稿吗？" placement="topRight"
            description={<div style={{ maxWidth: 280 }}>平台稿有未推送的修改。本次{label}不包含这些修改，平台稿会保留。</div>}
            cancelText="取消" okText="使用微信草稿继续" onConfirm={review}>{next}</Popconfirm> : next}
        </>}
      </Space>}>
      <div className="oa-pub-body">
        <section className="oa-pub-summary">
          <Space><Avatar src={account.head_img || undefined}>{name[0]}</Avatar><strong>{name}</strong></Space>
          <button type="button" className="oa-pub-story" onClick={() => setOverlay('detail')} title="查看本组图文">
            {draft.articles.map((article, i) => {
              const cover = previewCover(path, article)
              return <span key={i}>{cover && <img src={cover} alt="" referrerPolicy="no-referrer" />}<b>{article.title || '未命名文章'}</b></span>
            })}
          </button>
          {!confirm && access.canPreview && <Button block icon={<MobileOutlined />} onClick={() => setOverlay('preview')}>发送手机预览</Button>}
          {draft.platform_changed && <Alert type="warning" title="平台稿有未推送的修改。本次使用当前微信草稿，平台稿的修改会保留。" />}
        </section>
        <section className="oa-pub-form">
          {confirm ? <>
            <dl className="oa-fields">
              <div><dt>发布账号</dt><dd>{name} · {account.appid}</dd></div>
              <div><dt>发布方式</dt><dd>{mass ? '发布并群发' : '仅发布'}</dd></div>
              {mass && <>
                <div><dt>群发对象</dt><dd>{target.label}</dd></div>
                <div><dt>预计人数</dt><dd>{target.summary}</dd></div>
                <div><dt>转载处理</dt><dd>{reprintText(allow)}</dd></div>
              </>}
              <div><dt>执行时间</dt><dd>{scheduled ? scheduleText(time) + '（北京时间）' : '立即执行'}</dd></div>
            </dl>
            <Alert type="info" title={scheduled ? '定时后将锁定微信草稿，到时提交给微信。服务中断时恢复后自动补发。' : '确认后将提交微信处理。'}
              description={mass && target.audience?.kind === 'all' && '如已开启 API 群发保护，管理员需在微信端 30 分钟内确认。'} />
            {error && <Alert showIcon type="error" title={error} description="请先核对发布记录和当前微信草稿，避免重复提交。"
              action={<Button onClick={reload}>重新读取草稿</Button>} />}
          </> : <>
            <div className="oa-pub-stack"><b>发布方式</b>
              <Radio.Group value={mass} onChange={event => setMass(event.target.value)} className="oa-pub-mode">
                <Radio disabled={!access.canPublish} value={false}><b>仅发布</b><small>{access.canPublish ? '生成链接，不推送给粉丝' : '需要图文发布权限和微信授权'}</small></Radio>
                <Radio disabled={!access.canMass} value={true}><b>发布并群发</b><small>{access.canMass ? '把图文推送给粉丝' : '需要群发权限与微信认证授权'}</small></Radio>
              </Radio.Group>
            </div>
            {mass ? target.picker : <Alert type="info" title="发布成功后，可在发布记录中查看每篇文章的公开链接。本次不占用群发次数。" />}
            <div className="oa-pub-stack"><b>执行时间</b>
              <Radio.Group value={scheduled} onChange={event => { setScheduled(event.target.value); setError('') }}>
                <Radio value={false}>立即执行</Radio><Radio value={true}>定时执行</Radio>
              </Radio.Group>
              {scheduled && <Schedule value={time} onTick={refreshSchedule} onChange={value => { setTime(value); setError('') }} />}
              {error && <Alert showIcon type="error" title={error} />}
            </div>
            {mass && <>
              {settings.status === 'error' && <RequestError error={settings.error} retry={refresh} />}
              <div className="oa-pub-stack"><b>转载处理</b><ReprintPolicy value={allow} change={setPolicy} /></div>
              <div className="oa-toolbar"><span className="subtle">群发速度 {speedText(config?.speed)}</span>
                <Button type="link" disabled={!config} onClick={() => { setPolicy(allow); setOverlay('settings') }}>账号设置</Button>
              </div>
              <small className="subtle">{access.service ? '服务号每月全量群发上限 4 次，每名粉丝每月最多接收 4 条。' : '订阅号每日最多成功群发 1 次。'}额度与送达人数以微信为准。</small>
            </>}
            {onResolve && !mass && <Button type="link" size="small" onClick={onResolve}>核对后解除旧任务限制</Button>}
          </>}
        </section>
      </div>
    </Modal>
    {overlay === 'preview' && <PhonePreview account={account} onPreview={onPreview} path={path} draft={draft} onClose={() => setOverlay(undefined)} />}
    {overlay === 'detail' && <ArticleDetail path={path} kind="草稿" item={draft} account={account} onClose={() => setOverlay(undefined)} />}
    {overlay === 'settings' && <Modal open centered title="群发设置" width={840} onCancel={() => { setOverlay(undefined); refresh() }}
      footer={<Button type="primary" onClick={() => { setOverlay(undefined); refresh() }}>返回发布设置</Button>}>
      <MassSettings path={path} account={account} access={access} />
    </Modal>}
  </>
}
