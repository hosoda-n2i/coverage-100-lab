import { useId, useRef, useState } from 'react'
import Modal from './Modal'

interface ConfirmDialogProps {
  title: string
  message: string
  /** 削除する。'failed' ならダイアログを開いたままにして、失敗のメッセージを出す */
  onConfirm: () => Promise<'ok' | 'failed'>
  onCancel: () => void
}

/** 削除の確認のダイアログ（D-1、B-11） */
function ConfirmDialog({ title, message, onConfirm, onCancel }: ConfirmDialogProps) {
  const messageId = useId()
  const cancelRef = useRef<HTMLButtonElement>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const handleConfirm = async () => {
    setFailed(false)
    setBusy(true)
    if ((await onConfirm()) === 'failed') {
      setBusy(false)
      setFailed(true)
    }
  }

  return (
    <Modal
      role="alertdialog"
      title={title}
      initialFocusRef={cancelRef}
      describedBy={messageId}
      onEscape={() => {
        if (!busy) onCancel()
      }}
    >
      <p id={messageId}>{message}</p>
      {failed && <p role="alert">削除に失敗しました。時間をおいて再度お試しください。</p>}
      <div className="actions">
        <button type="button" disabled={busy} onClick={handleConfirm}>
          {busy ? '削除中...' : '削除する'}
        </button>
        <button ref={cancelRef} type="button" disabled={busy} onClick={onCancel}>
          キャンセル
        </button>
      </div>
    </Modal>
  )
}

export default ConfirmDialog
