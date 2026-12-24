import { Modal } from 'antd'
import type { RefObject } from 'react'
import { useBeforeUnload, useBlocker } from 'react-router-dom'

export function DraftLeaveGuard({ closing }: { closing: RefObject<boolean> }) {
  const blocker = useBlocker(({ historyAction, nextLocation }) =>
    !closing.current && !(historyAction === 'REPLACE' && nextLocation.state?.fromSave))
  useBeforeUnload(event => {
    if (closing.current) return
    event.preventDefault()
    event.returnValue = true
  })
  return <Modal centered open={blocker.state === 'blocked'} title="放弃未保存的草稿修改？"
    okText="放弃并离开" cancelText="继续编辑" onCancel={blocker.reset} onOk={blocker.proceed}>
    离开后，本次未保存的修改将丢失。
  </Modal>
}
