import { Calendar } from './Calendar'
import { renderToStaticMarkup } from 'react-dom/server'
import { it, expect } from 'vitest'
import { monthDays, weekDays, nextMonth } from '../../lib/operations'

it('周一到周日跨年，月格补齐首尾周', () => {
  expect(weekDays('2027-01-01')).toEqual([
    '2026-12-28',
    '2026-12-29',
    '2026-12-30',
    '2026-12-31',
    '2027-01-01',
    '2027-01-02',
    '2027-01-03',
  ])
  expect(monthDays('2027-01-31')).toHaveLength(35)
  expect(monthDays('2027-01-31')[0]).toBe('2026-12-28')
  expect(monthDays('2026-08-01')).toHaveLength(42)
})
it('平年闰年短月和跨年', () => {
  expect(nextMonth('2027-01-31', 1)).toBe('2027-02-28')
  expect(nextMonth('2028-01-31', 1)).toBe('2028-02-29')
  expect(nextMonth('2026-12-31', 1)).toBe('2027-01-31')
})

it('周历事件的时间和状态可独立换行，标题完整可查', () => {
  const markup = renderToStaticMarkup(
    <Calendar
      target={{ tid: '42', page: 'workspace/calendar' }}
      edit={false}
      accounts={[{ appid: 'a', name: '甲', head_img: '', type: '公众号' }]}
      items={[
        {
          key: 'j1',
          title: '跨年路线',
          appid: 'a',
          stage: '已完成',
          date: '2026-12-31',
          time: '09:00',
          label: '已群发',
        },
      ]}
      date="2026-12-31"
      today="2026-12-31"
      onDate={() => {}}
      month={false}
      setMonth={() => {}}
      actions={null}
      panel={null}
      open={() => {}}
      create={() => {}}
      change={() => {}}
    />,
  )
  expect(markup).toContain('title="跨年路线"')
  expect(markup).toContain('>已群发<')
})
