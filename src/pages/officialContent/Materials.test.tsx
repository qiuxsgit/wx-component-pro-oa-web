// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { api } from '../../lib/api'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { Materials } from './Materials'
it('提供四种素材入口，上传按钮与权限对应', () => {
  const html = renderToStaticMarkup(
    <Materials
      path="/tenants/1/authorizers/a/content"
      canManage={false}
      account={{ appid: 'a', account_type: 1, nick_name: '甲', head_img: '', auth_status: 1 }}
    />,
  )
  for (const label of ['图片', '音频', '视频', '历史图文', '搜索']) expect(html).toContain(label)
  expect(html).not.toContain('上传图片')
})

vi.mock('../../lib/api', async (orig) => ({ ...(await orig<typeof import('../../lib/api')>()), api: vi.fn() }))
it('切换音频只取当前号语音，关闭播放窗口时暂停', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
  }))
  const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  const path = '/tenants/1/authorizers/a/content'
  vi.mocked(api).mockImplementation(async (url) =>
    url.includes('type=voice')
      ? {
          total: 1,
          items: [
            {
              media_id: 'music1',
              name: '语音测试',
              view_url: '/api/v1' + path + '/materials/file?media_id=music1&type=voice',
            },
          ],
        }
      : { total: 0, items: [] },
  )
  const host = document.body.appendChild(document.createElement('div')),
    root = createRoot(host)
  try {
    await act(async () =>
      root.render(
        <Materials
          path={path}
          canManage={false}
          account={{ appid: 'a', account_type: 1, nick_name: '甲', head_img: '', auth_status: 1 }}
        />,
      ),
    )
    await act(async () => host.querySelectorAll<HTMLInputElement>('input[type=radio]')[1].click())
    const play = Array.from(host.querySelectorAll('button')).find((e) => e.textContent?.includes('语音测试'))
    expect(play).toBeTruthy()
    await act(async () => play!.click())
    expect(document.querySelector('audio')).toBeTruthy()
    await act(async () => document.querySelector<HTMLButtonElement>('.ant-modal-close')!.click())
    expect(pause).toHaveBeenCalled()
    expect(document.querySelector('audio')).toBeNull()
  } finally {
    act(() => root.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
