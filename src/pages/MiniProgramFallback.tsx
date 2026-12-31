import { Button, Flex, Input } from 'antd'
import { useId } from 'react'

const upgradeURL = 'https://h5.oa.huacuinet.cn/wechat-upgrade'

export function MiniProgramFallback({ value, onChange, readOnly }: {
  value?: string; onChange: (url: string) => void; readOnly?: boolean
}) {
  const id = useId()
  return <Flex vertical gap={5}>
    <Flex align="center" justify="space-between">
      <label htmlFor={id}>备用网页</label>
      {!readOnly && <Button type="link" size="small" disabled={value === upgradeURL}
        onClick={() => onChange(upgradeURL)}>填入微信升级页</Button>}
    </Flex>
    <Input id={id} aria-label="备用网页" value={value ?? ''} readOnly={readOnly}
      placeholder="https://" onChange={event => onChange(event.target.value)} />
  </Flex>
}
