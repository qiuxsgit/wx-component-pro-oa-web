import { Button, DatePicker, Space } from 'antd'
import type { Dayjs } from 'dayjs'
import { beijingTime } from './publishing'

const before = (n: number) => Array.from({ length: n }, (_, i) => i)

export function Schedule({ value, onChange }: { value: Dayjs; onChange: (value: Dayjs) => void }) {
  const now = beijingTime()
  const today = now.startOf('day')
  const shortcuts: [string, Dayjs][] = [
    ['30 分钟后', now.add(30, 'minute')], ['今晚 20:00', today.hour(20)],
    ['明早 09:00', today.add(1, 'day').hour(9)], ['明晚 20:00', today.add(1, 'day').hour(20)],
  ]
  return <div className="oa-pub-stack">
    <Space><DatePicker value={value} onChange={time => { if (time) onChange(time) }} format="YYYY-MM-DD HH:mm" allowClear={false} showNow={false}
      showTime={{ format: 'HH:mm', showSecond: false, hideDisabledOptions: true }}
      disabledDate={d => d.isBefore(beijingTime().add(1, 'minute'), 'day')}
      disabledTime={d => {
        const first = beijingTime().add(1, 'minute')
        return !d?.isSame(first, 'day') ? {} : {
          disabledHours: () => before(first.hour()),
          disabledMinutes: (h: number) => h === first.hour() ? before(first.minute()) : [],
        }
      }} />北京时间</Space>
    <Space wrap>{shortcuts.map(([label, time]) => <Button key={label} size="small"
      type={value.isSame(time, 'minute') ? 'primary' : 'default'} disabled={!time.isAfter(now)}
      onClick={() => onChange(label === '30 分钟后' ? beijingTime().add(30, 'minute') : time)}>{label}</Button>)}</Space>
    {!value.isAfter(now, 'minute') && <span role="alert">请选择未来的时间</span>}
  </div>
}
