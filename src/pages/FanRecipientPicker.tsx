import { useEffect, useState } from 'react'
import { Button, Empty, Input, Pagination } from 'antd'
import type { ApiPath } from '../lib/api'
import { fanRequest, type FanPage } from '../lib/fans'
import { Loading, RequestError } from '../ui'

const size = 4

export function FanRecipientPicker({ path, onPick }: {
  path: ApiPath; onPick: (openid: string) => void
}) {
  const [draft, setDraft] = useState('')
  const [query, setQuery] = useState({ page: 1, word: '' })
  const [result, setResult] = useState<{ query: typeof query; data?: FanPage; error?: unknown }>()
  const current = result?.query === query ? result : undefined
  const data = current?.data
  const search = () => setQuery({ page: 1, word: draft.trim() })

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const { page, word } = query
    void fanRequest<FanPage>(path, 'list', { status: 'active', word, offset: (page - 1) * size, count: size }, signal).then(
      data => { if (!signal.aborted) setResult({ query, data }) },
      error => { if (!signal.aborted) setResult({ query, error }) },
    )
    return () => controller.abort()
  }, [path, query])

  return <div>
    <h3>选择粉丝</h3>
    <div className="subscribe-recipient">
      <Input autoFocus allowClear aria-label="搜索接收人" placeholder="搜索备注、OpenID 或 UnionID" value={draft}
        onChange={event => {
          setDraft(event.target.value)
          if (!event.target.value) setQuery({ page: 1, word: '' })
        }} onPressEnter={search} />
      <Button onClick={search}>查询</Button>
    </div>
    {!current ? <Loading /> : !data ? <RequestError error={current.error} retry={() => setQuery({ ...query })} /> : <>
      <div className="subscribe-people">
        {data.items.some(row => row.openid) ? data.items.map(row => {
          const id = row.openid
          return id && <button key={id} type="button" className="subscribe-person" aria-label={'选择 ' + id} onClick={() => onPick(id)}>
            {id}<span className="subtle">{[row.remark || row.wx_remark, row.unionid].filter(Boolean).join(' · ')}</span>
          </button>
        }) : <Empty description="暂无匹配的粉丝" />}
      </div>
      <Pagination current={query.page} total={data.total} pageSize={size} size="small" showSizeChanger={false}
        hideOnSinglePage onChange={page => setQuery({ ...query, page })} />
    </>}
  </div>
}
