import { useCallback, useEffect, useState } from 'react'
import { api, oaAPI, type ApiPath } from './api'

type Result<T> = { status: 'loading' } | { status: 'success'; data: T } | { status: 'error'; error: unknown }

export function useRequest<T>(path: ApiPath | null, { keepData = false, revision = 0, workspace = '' } = {}): [Result<T>, () => void] {
  const [version, setVersion] = useState(0)
  const [loaded, setLoaded] = useState<{ workspace: string; path: ApiPath; version: number; revision: number; result: Result<T> }>()
  const retry = useCallback(() => setVersion(previous => previous + 1), [])

  useEffect(() => {
    if (path === null) return
    const controller = new AbortController()
    const finish = (result: Result<T>) => {
      if (!controller.signal.aborted) setLoaded({ workspace, path, version, revision, result })
    }
    const request = workspace
      ? oaAPI<T>({ tid: workspace, page: 'workspace' }, path, { signal: controller.signal, cache: 'no-store' })
      : api<T>(path, { signal: controller.signal })
    void request.then(
      data => finish({ status: 'success', data }),
      error => finish({ status: 'error', error }),
    )
    return () => controller.abort()
  }, [path, version, revision, workspace])

  const current = loaded?.path === path && loaded.workspace === workspace && (
    (loaded.version === version && loaded.revision === revision) || (keepData && loaded.result.status === 'success')
  )
  return [current ? loaded.result : { status: 'loading' }, retry]
}
