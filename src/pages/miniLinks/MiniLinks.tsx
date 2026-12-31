import { PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import { Alert, Avatar, Badge, Button, Flex, Segmented, Space, Table, Typography } from 'antd'
import { useState } from 'react'
import { statusLabel, useMiniLinks, type LinkTarget, type MiniLink } from '../../lib/miniLinks'
import type { WorkspaceDetail, WeChatAccount } from '../../lib/model'
import { LinkDialog } from './LinkDialog'

const filters = ['全部', '已关联', '待确认', '已拒绝']
const flag = (value: number | undefined, yes: string, no: string) => value === 1 ? yes : value === 0 ? no : '—'

export function MiniLinks({ workspace, account, onReauthorize }: {
  workspace: WorkspaceDetail; account: WeChatAccount; onReauthorize: () => void
}) {
  const [target, setTarget] = useState<LinkTarget & { trigger: HTMLElement }>()
  const [filter, setFilter] = useState('全部')
  const manage = workspace.role === 'owner' || workspace.permissions.includes('oa.miniprogram.manage')
  const authorized = account.auth_status === 1
  const links = useMiniLinks(workspace.tenant_id, account.appid, authorized)
  const rows = links.items?.filter(({ status }) => filter === '全部' || (filter === '已关联' ? status === 1 :
    filter === '待确认' ? status === 12 || status === 2 : status === 3))
  if (!authorized) return <Alert type="warning" showIcon title="公众号授权已失效。"
    action={(workspace.role === 'owner' || workspace.permissions.includes('authorizer.authorize')) &&
      <Button onClick={onReauthorize}>重新授权</Button>} />
  return <Flex vertical gap={16}>
    <Flex justify="space-between" align="center">
      <Segmented options={filters} value={filter} onChange={setFilter} />
      <Space>
        <Button icon={<ReloadOutlined />} loading={links.loading} onClick={links.refresh}>刷新</Button>
        {manage && links.items && <Button type="primary" icon={<PlusOutlined />} onClick={e => setTarget({ appid: '', trigger: e.currentTarget })}>关联小程序</Button>}
      </Space>
    </Flex>
    {links.message && <Alert showIcon type={links.receipt?.unknown ? 'warning' : 'info'} title={links.message} />}
    {links.error ? <Alert type="error" showIcon title={links.error} action={<Button size="small" onClick={links.refresh}>重试</Button>} /> :
      <Table<MiniLink> rowKey={row => row.appid || row.username || row.nickname!} dataSource={rows || []}
        loading={links.loading} pagination={false} locale={{ emptyText: links.loading ? '加载中…' : '暂无关联记录' }}
        columns={[
          { title: '序号', width: 64, align: 'center', render: (_, __, index) => index + 1 },
          { title: '小程序', render: (_, row) => <Space>
            <Avatar shape="square" src={row.headimg_url}>{row.nickname?.[0] || '微'}</Avatar>
            <div>{row.nickname || row.username || '小程序'}<br />
              <Typography.Text type="secondary" className="mono" copyable={!!row.appid}>{row.appid || row.username || '—'}</Typography.Text>
            </div>
          </Space> },
          { title: '关联状态', render: (_, { status }) => <Badge status={status === 1 ? 'success' : status === 3 ? 'error' :
            status === 12 || status === 2 ? 'warning' : 'default'} text={statusLabel(status)} /> },
          { title: '发布状态', render: (_, row) => flag(row.released, '已发布', '未发布') },
          { title: '主页展示', render: (_, row) => flag(row.selected, '已展示', '未展示') },
          { title: '操作', hidden: !manage, render: (_, row) => {
            const { appid, nickname, status } = row
            if (!appid || (status !== 1 && status !== 3)) return '—'
            const pending = links.pendingFor(appid)
            if (pending) return pending.unknown ? '待核对' : pending.unlink ? '已申请解除' : '已申请关联'
            return <Button size="small" type="link" onClick={e => setTarget({ appid, nickname, unlink: status === 1, trigger: e.currentTarget })}>
              {status === 1 ? '解除关联' : '重新关联'}
            </Button>
          } },
        ]} />}
    {target && manage && links.items && <LinkDialog tenant={workspace.tenant_id} account={account} links={links} target={target}
      close={() => { setTarget(undefined); requestAnimationFrame(() => target.trigger.focus()) }} />}
  </Flex>
}
