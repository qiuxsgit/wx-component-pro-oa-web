// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { useImagePolling, startImage } from './useImagePolling'
import { readImagePlans, saveImagePlans, type ImagePlan } from './imagePlan'

const path = '/tenants/1/authorizers/a/content'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  sessionStorage.clear()
})

it.each(['body', 'cover'] as const)('stops polling a %s job hidden after rebinding', async purpose => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers()
  const fetch = vi.fn().mockImplementation(async () => Response.json({ code: 404, subCode: 40401, message: '记录不存在' }))
  vi.stubGlobal('fetch', fetch)
  const update = vi.fn()
  const retry = vi.fn()
  function Poll() {
    useImagePolling(path, '1', { id: '12', state: 'running', purpose }, update, retry)
    return null
  }
  const root = createRoot(document.createElement('div'))
  await act(async () => root.render(<Poll />))
  await act(async () => { await vi.advanceTimersByTimeAsync(21000) })
  await act(async () => root.unmount())
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(update).toHaveBeenCalledWith(expect.objectContaining({ state: 'failed', id: '12', purpose }))
  expect(retry).not.toHaveBeenCalled()
})

it.each(['body', 'cover'] as const)('restores %s lost response without submitting until explicit retry', async purpose => {
  const plan: ImagePlan = { id: 'slot', purpose, prompt: '海边', requestID: 'same-request', submitting: true }
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ code: 200, data: { points: '13', quote_id: 'quote-1' } }))
    .mockResolvedValueOnce(Response.json({ code: 200, data: { id: '13', state: 'running', purpose } }))
  vi.stubGlobal('fetch', fetch)
  saveImagePlans('draft', { article: [plan] })
  const restored = readImagePlans('draft').article[0]
  expect(restored).toMatchObject({ requestID: plan.requestID, submitting: false, error: expect.any(String) })
  expect(fetch).not.toHaveBeenCalled()
  await startImage(path, '1', { draft_id: '12', article_id: 'article', purpose, prompt: restored.prompt }, restored.requestID!)
  expect(JSON.parse(fetch.mock.calls[1][1].body).request_id).toBe(plan.requestID)
})

it('checks the current authorization before reusing an image from session storage', () => {
  const plan: ImagePlan = { id: 'slot', purpose: 'body', prompt: '海边',
    job: { id: '15', purpose: 'body', state: 'succeeded', asset_id: '31', billing_pending: true } }
  saveImagePlans('draft', { article: [plan] })
  expect(readImagePlans('draft').article[0].job).toEqual({ id: '15', purpose: 'body', state: 'running' })
  saveImagePlans('draft', { article: [] })
  expect(readImagePlans('draft')).toEqual({})
})
