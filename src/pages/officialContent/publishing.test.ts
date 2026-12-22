import { expect, it } from 'vitest'
import { actionOptions, audienceFromTags, contactExists, parseIDs, scheduleValue, beijingTime, taskBody } from './publishing'

it('改期始终按北京时间精确到分钟并拒绝过去时间', () => {
  const at = beijingTime('2026-12-22T16:08:47Z')
  expect(scheduleValue(at)).toBe('2026-12-23T00:08:00+08:00')
  expect(taskBody('reschedule', 8, at, Date.parse('2026-12-22T16:08:00Z'))).toBeUndefined()
  expect(taskBody('reschedule', 8, at, Date.parse('2026-12-22T16:07:59Z'))).toEqual({
    action: 'reschedule', version: 8, scheduled_at: '2026-12-23T00:08:00+08:00',
  })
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
