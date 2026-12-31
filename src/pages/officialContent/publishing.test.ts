import { expect, it } from 'vitest'
import { actionOptions, audienceFromTags, contactExists, parseIDs, scheduleWindow, scheduleFields, scheduleValue, beijingTime, taskBody } from './publishing'

it.each([
  ['2027-01-31T10:02', '2027-01-31 10:05', '2027-02-28 10:00'],
  ['2027-01-31T10:05', '2027-01-31 10:10', '2027-02-28 10:05'],
  ['2028-01-31T10:03', '2028-01-31 10:05', '2028-02-29 10:00'],
  ['2026-12-31T23:59', '2027-01-01 00:00', '2027-01-31 23:55'],
  ['2027-03-14T02:00', '2027-03-14 02:05', '2027-04-14 02:00'],
  ['2027-02-01T01:00', '2027-02-01 01:05', '2027-03-01 01:00'],
])('北京时间 %s 严格下一档至下月最后可选档', (now, first, last) => {
  const window = scheduleWindow(beijingTime(now + ':00+08:00'))
  expect(window.first.format('YYYY-MM-DD HH:mm')).toBe(first)
  expect(window.last.format('YYYY-MM-DD HH:mm')).toBe(last)
  const time = scheduleFields(window.last)
  expect(scheduleValue(time, Date.parse(now + ':00+08:00'))).toBe(last.replace(' ', 'T') + ':00+08:00')
  expect(taskBody('reschedule', 1, scheduleFields(window.last.add(5, 'minute')), Date.parse(now + ':00+08:00'))).toBeUndefined()
})

it('改期按北京时间提交，二次确认错过该档不改成立即发送', () => {
  const slot = { date: '2026-12-23', hour: 0, minute: 10 }
  expect(taskBody('reschedule', 8, slot, Date.parse('2026-12-22T16:10:00Z'))).toBeUndefined()
  expect(taskBody('reschedule', 8, slot, Date.parse('2026-12-22T16:09:59Z'))).toEqual({
    action: 'reschedule', version: 8, scheduled_at: '2026-12-23T00:10:00+08:00',
  })
})

it('计划日不预填零点，越界计划和手输非法日期都不能提交', () => {
  const now = Date.parse('2027-01-31T10:02:00+08:00')
  expect(scheduleValue({ date: '2027-02-01' }, now)).toBeUndefined()
  for (const date of ['2027-01-01', '2027-02-29', '2027-03-01', '2027-02-01T00:00']) {
    expect(scheduleValue({ date, hour: 10, minute: 0 }, now)).toBeUndefined()
  }
})

it.each(['08:00', '10:01', '10:00.001', '10:00.000000001'])('旧任务时分秒不合法时不能静默取整 %s', part => {
  const time = scheduleFields('2027-01-31T10:' + part + '+08:00')
  expect(taskBody('reschedule', 2, time, Date.parse('2027-01-31T10:02:00+08:00'))).toBeUndefined()
})

it('仅暂停时可以继续余批或终止，部分成功和未知结果不能直接重发', () => {
  expect(actionOptions('pending')).toEqual(['reschedule', 'run', 'cancel'])
  expect(actionOptions('paused')).toEqual(['resume', 'stop'])
  expect(taskBody('resume', 11)).toEqual({ action: 'resume', version: 11 })
  for (const status of ['partial', 'unknown', 'failed'] as const) expect(actionOptions(status)).toEqual([])
})

it('关联标签单选走微信，筛选按内部 ID，待同步标签及空选择不退回全量', () => {
  const tag = { id: '9007199254740995', local: true, name: '会员', wx_id: '23', count: 4, actual: 4, pending: 0 }
  expect(audienceFromTags([tag], [tag.id], [], false)).toEqual({ kind: 'tag', tag_id: '23' })
  expect(audienceFromTags([tag, { ...tag, id: '9', wx_id: '' }], [tag.id], ['9'], true)).toEqual({
    kind: 'filter', include: [tag.id], exclude: ['9'], match_all: true,
  })
  expect(audienceFromTags([{ ...tag, pending: 1 }], [tag.id], [], false)).toBeUndefined()
  expect(audienceFromTags([tag], [], [], true)).toBeUndefined()
})

it('名单按 OpenID 精确去重，接收人编辑排除自身', () => {
  expect(parseIDs('ab,ab\nCD，cd  CD')).toEqual(['ab','CD','cd'])
  const contact = { name: '甲', type: 'OpenID' as const, value: 'AB' }
  expect(contactExists([contact], contact, 0)).toBe(false)
  expect(contactExists([contact], { ...contact, value: ' AB ' }, -1)).toBe(true)
})

it('首尾两日只开放范围内的小时和分钟', () => {
  const { allows } = scheduleWindow(beijingTime('2027-01-31T10:02:00+08:00'))
  expect(allows('2027-01-30')).toBe(false)
  expect(allows('2027-01-31', 9)).toBe(false)
  expect(allows('2027-01-31', 10)).toBe(true)
  expect(allows('2027-01-31', 10, 0)).toBe(false)
  expect(allows('2027-01-31', 10, 5)).toBe(true)
  expect(allows('2027-02-28', 10, 0)).toBe(true)
  expect(allows('2027-02-28', 10, 5)).toBe(false)
  expect(allows('2027-02-28', 11)).toBe(false)
  expect(allows('2027-03-01')).toBe(false)
})
