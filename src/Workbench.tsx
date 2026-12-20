import { Alert, Button, Layout, Menu, Select, Spin, Typography } from 'antd'
import { useEffect, useRef, useState } from 'react'
import { APIError, loginPath, oaAPI, type Operator } from './lib/api'
import { consolePath, standaloneSite, oaPath, parseRoute, shouldStartHandoff, type Target } from './routes'
import { AccessKeys } from './pages/AccessKeys'
import { Docs } from './pages/Docs'

export function Workbench() {
  const target = parseRoute(window.location.pathname)
  if (!target) return <Layout className="workbench">
    <Layout.Header className="top"><strong>公众号工作台</strong><a href={consolePath()}>返回微信工作台</a></Layout.Header>
    <Layout.Content className="content"><Alert type="info" showIcon title="请从微信工作台的公众号账号详情进入" /></Layout.Content>
  </Layout>
  return <AccountWorkspace key={oaPath(target)} target={target} />
}

function AccountWorkspace({ target }: { target: Target }) {
  const [result, setResult] = useState<Operator | Error>()
  const [switchError, setSwitchError] = useState('')
  const [switching, setSwitching] = useState(false)
  const [revision, setRevision] = useState(0)
  const switchRequest = useRef<AbortController | null>(null)
  useEffect(() => () => switchRequest.current?.abort(), [])
  useEffect(() => {
    const ctrl = new AbortController()
    void oaAPI<Operator>(target, '/context', { signal: ctrl.signal }).then(value => {
      if (ctrl.signal.aborted) return
      if (standaloneSite && !shouldStartHandoff(window.location.search)) {
        window.history.replaceState(null, '', oaPath(target))
      }
      setResult(value)
    }).catch((cause: unknown) => {
      if (ctrl.signal.aborted) return
      if (cause instanceof APIError && cause.status === 401) {
        if (standaloneSite && !shouldStartHandoff(window.location.search)) {
          setResult(new APIError(401, '未能保存登录状态，请确认浏览器允许 Cookie 后重试。'))
        } else window.location.replace(loginPath(target))
      } else setResult(cause instanceof Error ? cause : new Error('暂时无法读取公众号权限。'))
    })
    return () => ctrl.abort()
  }, [target, revision])

  const account = result && !(result instanceof Error) ? result.accounts.find(a => a.appid === target.appid) : undefined
  const selected = target.page === 'access-keys' && result && !(result instanceof Error) && !result.can_manage_keys ? 'overview' : target.page
  async function switchAccount(appid: string) {
    if (switchRequest.current || appid === target.appid) return
    const next = { ...target, appid }
    const controller = new AbortController()
    switchRequest.current = controller
    setSwitching(true)
    setSwitchError('')
    try {
      const scope = await oaAPI<Operator>(next, '/context', { signal: controller.signal })
      if (controller.signal.aborted) return
      if (!scope.accounts.some(account => account.appid === appid)) throw new APIError(403, '目标公众号已不可访问。')
      if (next.page === 'access-keys' && !scope.can_manage_keys) next.page = 'overview'
      window.location.assign(oaPath(next))
    } catch (error) {
      if (controller.signal.aborted) return
      if (error instanceof APIError && error.status === 401) window.location.replace(loginPath(target))
      else {
        setSwitchError(error instanceof APIError ? error.message : '暂时无法切换公众号，请稍后重试。')
        setRevision(value => value + 1)
      }
    } finally {
      if (!controller.signal.aborted) { switchRequest.current = null; setSwitching(false) }
    }
  }

  return <Layout className="workbench">
    <Layout.Header className="top"><strong>公众号工作台</strong><a href={consolePath(target)}>返回微信工作台</a></Layout.Header>
    {result instanceof Error ? <Layout.Content className="content"><Alert type="error" showIcon title={result instanceof APIError ? result.message : '暂时无法读取公众号权限。'}
      action={<Button onClick={() => result instanceof APIError && result.status === 401 ? window.location.replace(loginPath(target)) : window.location.reload()}>重试</Button>} /></Layout.Content>
      : !result ? <Layout.Content className="content"><Spin description="正在核验公众号权限" /></Layout.Content>
        : !account ? <Layout.Content className="content"><Alert type="warning" showIcon title="当前公众号不可访问，请返回微信工作台。" /></Layout.Content>
          : <Layout>
            <Layout.Sider width={224} theme="light" className="navigation">
              <Select aria-label="切换公众号" className="account-picker" value={target.appid} loading={switching} disabled={switching} onChange={appid => void switchAccount(appid)}
                options={result.accounts.map(row => ({ value: row.appid, label: `${row.name || row.appid} · ${row.type}` }))} />
              <Menu mode="inline" selectedKeys={[selected]} defaultOpenKeys={['open']} items={[
                { key: 'overview', label: <a href={oaPath({ ...target, page: 'overview' })}>账号概览</a> },
                { key: 'open', label: '开放接口', children: [
                  ...(result.can_manage_keys ? [{ key: 'access-keys', label: <a href={oaPath({ ...target, page: 'access-keys' })}>访问密钥</a> }] : []),
                  { key: 'docs', label: <a href={oaPath({ ...target, page: 'docs' })}>接口文档</a> },
                ] },
              ]} />
            </Layout.Sider>
            <Layout.Content className="content">
              {switchError && <Alert type="error" showIcon title={switchError} />}
              {selected === 'overview' && <>
                <Typography.Title level={3}>{account.name || account.appid}</Typography.Title>
                <p>{account.type} · <Typography.Text copyable>{account.appid}</Typography.Text></p>
              </>}
              {selected === 'docs' && <Docs />}
              {selected === 'access-keys' && <AccessKeys target={target} accountName={account.name || account.appid} />}
              {target.page !== selected && <Alert type="warning" showIcon title="当前账号没有管理开放接口密钥的权限。" />}
            </Layout.Content>
          </Layout>}
  </Layout>
}
