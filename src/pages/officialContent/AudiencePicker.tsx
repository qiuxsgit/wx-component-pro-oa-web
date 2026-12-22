import { Alert, Button, Input, Modal, Radio, Select } from 'antd'
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { api, errorText, type ApiPath } from '../../lib/api'
import type { FanTag } from '../../lib/fans'
import { useRequest } from '../../lib/useRequest'
import { Loading, RequestError } from '../../ui'
import { audienceFromTags, parseIDs, type Audience } from './publishing'

const FanPicker = lazy(() => import('../Fans').then(module => ({ default: module.FanPicker })))
type Source = 'all' | 'tag' | 'filter' | 'manual' | 'import'
type Estimate = { count: number; batches: number }
const sources = { all: '全部粉丝', tag: '按标签群发', filter: '组合筛选', manual: '指定粉丝', import: '导入 OpenID' }

export function useAudience(path: ApiPath, enabled: boolean, canSelect: boolean, initialIDs: string[]) {
  const [source, setSource] = useState<Source>(initialIDs.length ? 'manual' : 'all')
  const [ids, setIDs] = useState(initialIDs)
  const [selection, setSelection] = useState<string[]>()
  const [raw, setRaw] = useState('')
  const [tag, setTag] = useState<string>()
  const [include, setInclude] = useState<string[]>([])
  const [exclude, setExclude] = useState<string[]>([])
  const [matchAll, setMatchAll] = useState(false)
  const [readError, setReadError] = useState('')
  const useTags = source === 'tag' || source === 'filter'
  const [result, retry] = useRequest<FanTag[]>(enabled && useTags ? `${path}/fans/tags` : null)
  const tags = result.status === 'success' ? result.data : undefined
  const names = (values: string[]) => values.map(value => tags?.find(item => item.id === value)?.name).join('、')
  let label: string = sources[source]
  if (source === 'tag' && tag) label = names([tag])
  if (source === 'filter') label = (matchAll ? '同时满足' : '满足任一') + ' · ' + names(include) + (exclude.length ? '，排除 ' + names(exclude) : '')
  const audience = useMemo((): Audience | undefined => {
    if (!enabled) return
    if (source === 'all') return { kind: 'all' }
    if (source === 'tag' && tag && tags) {
      const selected = audienceFromTags(tags, [tag], [], false)
      return selected?.kind === 'tag' || canSelect ? selected : undefined
    }
    if (!canSelect) return
    if (source === 'filter' && tags) return audienceFromTags(tags, include, exclude, matchAll)
    if (source === 'manual' || source === 'import') {
      const openids = source === 'manual' ? ids : parseIDs(raw)
      if (openids.length >= 2 && (source === 'manual' || !readError)) return { kind: 'openids', openids }
    }
  }, [enabled, source, tag, tags, canSelect, include, exclude, matchAll, ids, raw, readError])
  const [response, setResponse] = useState<{ audience: Audience; estimate?: Estimate; error?: string }>()
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    if (!audience) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      void api<Estimate>(`${path}/publish-audience`, { method: 'POST', body: audience, signal: controller.signal })
        .then(estimate => { if (!controller.signal.aborted) setResponse({ audience, estimate }) })
        .catch(error => { if (!controller.signal.aborted) setResponse({ audience, error: errorText(error) }) })
    }, 250)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [path, audience, revision])
  const current = audience && response?.audience === audience ? response : undefined
  const estimate = current?.estimate
  const fixed = source === 'manual' || source === 'import'
  const insufficient = (fixed || audience?.kind === 'filter') && (!audience || (estimate && estimate.count < 2))
  const tagOptions = (others: string[]) => (tags ?? []).filter(t => canSelect || !!t.wx_id).map(item => ({
    value: item.id, disabled: item.pending > 0 || others.includes(item.id),
    label: item.name + ' · ' + (item.wx_id ? item.local ? '已关联微信标签' : '微信标签' : '本地标签') + (item.pending ? '（待同步）' : ''),
  }))
  const hint = fixed ? '固定名单，发送前排除取关和无效用户' : '按执行时的最新成员计算'
  const summary = estimate && (estimate.count === 0 && audience?.kind === 'all'
    ? <span>暂无可靠的人数估计，仍将面向全部粉丝。实际人数以微信为准。</span>
    : <>预计 <b>{estimate.count.toLocaleString('zh-CN')}</b> 人 · {estimate.batches} 批<br />{hint}</>)
  return { audience, label, summary, ready: !!estimate && !insufficient, picker: <div className="oa-pub-stack">
    <b>群发对象</b>
    <Select value={source} onChange={setSource} options={Object.entries(sources).map(([value, label]) => ({
      value, label, disabled: !canSelect && !['all', 'tag'].includes(value),
    }))} />
    {!canSelect && <small className="subtle">组合、指定和导入名单需认证服务号及粉丝查看权限。</small>}
    {useTags && result.status === 'error' && <RequestError error={result.error} retry={retry} />}
    {source === 'tag' && <Select placeholder="请选择标签" loading={!tags} options={tagOptions([])} value={tag} onChange={setTag} />}
    {source === 'filter' && <>
      <Radio.Group value={matchAll} onChange={e => setMatchAll(e.target.value)}>
        <Radio value={false}>满足任一</Radio><Radio value={true}>同时满足</Radio>
      </Radio.Group>
      <Select mode="multiple" placeholder="包含以下标签" loading={!tags} options={tagOptions(exclude)} value={include} onChange={setInclude} />
      <Select mode="multiple" placeholder="排除以下标签" options={tagOptions(include)} value={exclude} onChange={setExclude} />
    </>}
    {source === 'manual' && <>
      <Button onClick={() => setSelection(ids)}>{ids.length ? `已选 ${ids.length} 位粉丝，修改名单` : '选择粉丝'}</Button>
      {selection && <Modal open centered width={840} title="指定粉丝" onCancel={() => setSelection(undefined)}
        okText="使用名单" cancelText="取消" okButtonProps={{ disabled: selection.length < 2 }}
        onOk={() => { setIDs(selection); setSelection(undefined) }}>
        <Suspense fallback={<Loading />}><FanPicker path={path} value={selection} onChange={setSelection} /></Suspense>
      </Modal>}
    </>}
    {source === 'import' && <>
      <input aria-label="导入 OpenID 名单" type="file" accept=".txt,.csv" onChange={async event => {
        const file = event.target.files?.[0]
        if (!file) return
        setRaw('')
        setReadError('')
        try { setRaw(await file.text()) } catch { setReadError('文件读取失败，请重新选择。') }
      }} />
      <Input.TextArea rows={3} placeholder="粘贴当前账号的 OpenID，用逗号、空格或换行分隔" value={raw}
        onChange={event => { setRaw(event.target.value); setReadError('') }} />
      {readError && <Alert type="error" title={readError} />}
    </>}
    {current?.error ? <Alert type="error" title={current.error} action={<Button onClick={() => setRevision(n => n + 1)}>重试</Button>} /> :
      <small className="subtle">{summary || (audience ? '正在预估人数…' : hint)}</small>}
    {insufficient && <Alert type="warning" title="指定群发至少需要 2 位有效粉丝" />}
    {source === 'all' && <small className="subtle">开启 API 群发保护后，管理员需在微信端 30 分钟内确认。</small>}
  </div> }
}
