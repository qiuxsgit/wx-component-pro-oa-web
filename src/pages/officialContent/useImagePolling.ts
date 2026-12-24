import { useEffect, useEffectEvent } from 'react'
import { api, ApiError, errorText, type ApiPath } from '../../lib/api'
import { notifyWorkspaceCredits } from '../../lib/workspaceCredits'
import { pendingImageJob, type ImageJob, type ImagePurpose, type ImageQuote } from './imageJob'

type ImageInput = { draft_id: string; article_id: string; purpose: ImagePurpose; prompt: string }

export async function startImage(path: ApiPath, workspaceID: string, body: ImageInput, requestID: string) {
  const quote = await api<ImageQuote>(`${path}/image-jobs/quote`, { method: 'POST', body })
  const job = await api<ImageJob>(`${path}/image-jobs`, {
    method: 'POST', body: { ...body, request_id: requestID, quote_id: quote.quote_id, points: quote.points },
  })
  notifyWorkspaceCredits(workspaceID, pendingImageJob(job.state) ? 'started' : 'finished')
  return job
}

export function useImagePolling(path: ApiPath, workspaceID: string, job: ImageJob | undefined,
  onUpdate: (job: ImageJob) => void, onError: (error: string) => void) {
  const jobID = pendingImageJob(job?.state) ? job?.id : undefined
  const purpose = job?.purpose
  const update = useEffectEvent(onUpdate)
  const fail = useEffectEvent(onError)
  useEffect(() => {
    if (!jobID || !purpose) return
    const controller = new AbortController()
    let timer: number
    const poll = async () => {
      try {
        const next = await api<ImageJob>(`${path}/image-jobs/${encodeURIComponent(jobID)}`, { signal: controller.signal })
        if (controller.signal.aborted) return
        update(next)
        if (!pendingImageJob(next.state)) {
          notifyWorkspaceCredits(workspaceID, 'finished')
          return
        }
      } catch (cause) {
        if (controller.signal.aborted) return
        if (cause instanceof ApiError && cause.subCode === 40401) {
          update({ id: jobID, purpose, state: 'failed', error: '当前账号无法查看此任务，请忽略或重新生成。' })
          return
        }
        fail(errorText(cause))
      }
      timer = window.setTimeout(poll, document.hidden ? 10000 : 5000)
    }
    timer = window.setTimeout(poll, document.hidden ? 10000 : 5000)
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [jobID, path, purpose, workspaceID])
}
