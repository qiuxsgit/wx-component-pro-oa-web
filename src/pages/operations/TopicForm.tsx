import { Alert, Checkbox, DatePicker, Input, Modal, Radio, type InputRef } from 'antd'
import dayjs from 'dayjs'
import { useRef, useState } from 'react'
import { errorText, oaAPI } from '../../lib/api'
import { dayFormat, type Account, type Topic } from '../../lib/operations'
import type { WorkspaceTarget } from '../../routes'
import { AccountName } from './Workspace'

export type TopicEdit = { topic?: Topic; date?: string; appid?: string; writing?: boolean }

export function TopicForm({
  target,
  accounts,
  initial,
  close,
  saved,
  write,
  single = false,
}: {
  target: WorkspaceTarget
  accounts: Account[]
  initial: TopicEdit
  close: () => void
  saved: () => void
  write?: (appid: string) => void
  single?: boolean
}) {
  const { topic, writing } = initial
  const [account, setAccount] = useState(initial.appid || (accounts.length === 1 ? accounts[0].appid : ''))
  const [title, setTitle] = useState(topic?.title ?? '')
  const [notes, setNotes] = useState(topic?.notes ?? '')
  const [links, setLinks] = useState(topic?.links.join('\n') ?? '')
  const [dates, setDates] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      topic ? topic.plans.map((p) => [p.appid, p.date]) : initial.appid ? [[initial.appid, initial.date ?? '']] : [],
    ),
  )
  const [error, setError] = useState('')
  const [withdraw, setWithdraw] = useState(false)
  const plan = single ? topic?.plans.find((p) => p.appid === initial.appid) : undefined
  const [busy, setBusy] = useState(false)
  const input = useRef<InputRef>(null)
  const alert = useRef<HTMLDivElement>(null)
  async function submit() {
    if (busy) return
    if (writing) {
      if (account) write?.(account)
      return
    }
    if (!title.trim()) {
      setError('请填写选题标题')
      input.current?.focus()
      return
    }
    const plans = accounts.flatMap<{ appid: string; id?: string; withdraw?: boolean; date?: string }>(({ appid }) => {
      const old = topic?.plans.find((p) => p.appid === appid)
      if (old) return Object.hasOwn(dates, appid) ? [] : [{ appid, id: old.id, withdraw: true }]
      return Object.hasOwn(dates, appid) ? [{ appid, date: dates[appid] }] : []
    })
    if (single && !topic && initial.appid) plans.push({ appid: initial.appid, date: dates[initial.appid] })
    if (plan && withdraw) plans.push({ appid: plan.appid, id: plan.id, withdraw: true })
    const current = single ? initial.appid : undefined
    setBusy(true)
    try {
      await oaAPI(
        target,
        `/topics${topic ? `/${topic.id}` : ''}${current ? '?appid=' + encodeURIComponent(current) : ''}`,
        {
          method: topic ? 'PATCH' : 'POST',
          body: JSON.stringify({
            title,
            notes,
            links: links
              .split('\n')
              .map((s) => s.trim())
              .filter(Boolean),
            plans,
            version: topic?.version,
          }),
        },
      )
      saved()
      close()
    } catch (e) {
      setError(errorText(e))
      alert.current?.focus()
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      centered
      open
      title={writing ? '选择写作账号' : topic ? '编辑选题' : '记选题'}
      afterOpenChange={(v) => {
        if (v) input.current?.focus()
      }}
      onCancel={() => {
        if (!busy) close()
      }}
      confirmLoading={busy}
      okText={writing ? '开始写' : '保存选题'}
      okButtonProps={{ disabled: !!writing && !account }}
      onOk={() => void submit()}
    >
      <div className="op-form">
        {writing ? (
          <Radio.Group value={account} onChange={(e) => setAccount(e.target.value)}>
            {accounts.map((a) => (
              <Radio key={a.appid} value={a.appid}>
                <AccountName account={a} />
              </Radio>
            ))}
          </Radio.Group>
        ) : (
          <>
            <label>
              选题标题
              <Input
                ref={input}
                autoFocus
                value={title}
                aria-label="选题标题"
                onChange={(e) => setTitle(e.target.value)}
                onPressEnter={() => void submit()}
              />
            </label>
            <label>
              思路与笔记
              <Input.TextArea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </label>
            <label>
              参考链接（每行一条）
              <Input.TextArea rows={2} value={links} onChange={(e) => setLinks(e.target.value)} />
            </label>
            {plan && !plan.draft_id && (
              <Checkbox checked={withdraw} onChange={(e) => setWithdraw(e.target.checked)}>
                撤回当前公众号的未开稿分配
              </Checkbox>
            )}
            {single && !topic && initial.appid && (
              <label>
                计划日
                <DatePicker
                  value={dates[initial.appid] ? dayjs(dates[initial.appid]) : null}
                  onChange={(d) => setDates({ [initial.appid!]: d?.format(dayFormat) ?? '' })}
                />
              </label>
            )}
            {!single && !!accounts.length && <b>公众号与计划日</b>}
            {!single &&
              accounts.map((a) => {
                const id = a.appid,
                  old = topic?.plans.find((p) => p.appid === id)
                const checked = Object.hasOwn(dates, id)
                return (
                  <div className="op-line" key={id}>
                    <Checkbox
                      disabled={!!old?.draft_id || (!checked && Object.keys(dates).length > 0)}
                      checked={checked}
                      onChange={(e) => {
                        const next = { ...dates }
                        if (e.target.checked) next[id] = old?.date ?? initial.date ?? ''
                        else delete next[id]
                        setDates(next)
                      }}
                    >
                      <AccountName account={a} />
                    </Checkbox>
                    {checked &&
                      (old ? (
                        <span>{old.date || '待排期'}</span>
                      ) : (
                        <DatePicker
                          aria-label={(a.name || id) + '计划日'}
                          placeholder="选择计划日"
                          style={{ width: 172 }}
                          value={dates[id] ? dayjs(dates[id]) : null}
                          onChange={(d) => setDates({ ...dates, [id]: d?.format(dayFormat) ?? '' })}
                        />
                      ))}
                  </div>
                )
              })}
          </>
        )}
        <div tabIndex={-1} ref={alert}>
          {error && <Alert role="alert" type="error" title={error} />}
        </div>
      </div>
    </Modal>
  )
}
