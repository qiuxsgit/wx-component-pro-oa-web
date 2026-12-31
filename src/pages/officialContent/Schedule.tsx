import { Button, DatePicker, Select, Space } from 'antd'
import dayjs, { type Dayjs } from 'dayjs'
import { useEffect, useState } from 'react'
import { beijingTime, scheduleFields, scheduleValue, scheduleWindow, twoDigits, type ScheduleFields } from './publishing'

const hours = Array.from({ length: 24 }, (_, i) => i)
const minutes = Array.from({ length: 12 }, (_, i) => i * 5)

export function Schedule({ value, onChange, onTick }: { onTick?: () => void; value: ScheduleFields; onChange: (value: ScheduleFields) => void }) {
  const [now, setNow] = useState(() => beijingTime())
  useEffect(() => {
    const timer = setTimeout(() => {
      setNow(beijingTime())
      onTick?.()
    }, 300_000 - Date.now() % 300_000)
    return () => clearTimeout(timer)
  }, [now, onTick])
  const { date, hour, minute } = value
  const { first, last, allows } = scheduleWindow(now)
  const today = now.startOf('day')
  const shortcuts: [string, Dayjs][] = [
    ['下一档 ' + first.format('HH:mm'), first],
    ['今晚 20:00', today.hour(20)],
    ['明早 09:00', today.add(1, 'day').hour(9)],
  ]
  const outside = date && !allows(date)
  return <div className="oa-pub-stack">
    <Space wrap>
      <DatePicker aria-label="执行日期" value={date ? dayjs(date) : null} inputReadOnly allowClear={false}
        disabledDate={d => !allows(d.format('YYYY-MM-DD'))}
        onChange={d => { if (d) onChange({ ...value, date: d.format('YYYY-MM-DD') }) }} />
      <Select aria-label="小时" placeholder="时" style={{ width: 75 }} value={hour} disabled={!date || !!outside}
        options={hours.map(h => ({ value: h, label: twoDigits(h), disabled: !allows(date, h) }))}
        onChange={h => onChange({ ...value, hour: h })} />
      <Select aria-label="分钟" placeholder="分" style={{ width: 75 }} value={minute} disabled={hour == null || !allows(date, hour)}
        options={minutes.map(m => ({ value: m, label: twoDigits(m), disabled: !allows(date, hour, m) }))}
        onChange={m => onChange({ ...value, minute: m })} />
      北京时间
    </Space>
    <span>最晚可选 {last.format('YYYY-MM-DD HH:mm')}</span>
    <Space wrap>{shortcuts.map(([label, time]) => <Button key={label} size="small"
      disabled={!time.isAfter(now)} onClick={() => onChange(scheduleFields(time))}>{label}</Button>)}</Space>
    {(outside || (hour != null && !allows(date, hour)) || (minute != null && !scheduleValue(value))) &&
      <span role="alert">{date < first.format('YYYY-MM-DD') ? '请选择未来的时间' : '该时间超出可选范围，请重新选择。'}</span>}
  </div>
}
