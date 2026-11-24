export interface SuccessNotice {
  text: string
  /** Ids of the tasks the "元に戻す" button restores (U-1). */
  undoIds?: string[]
}

interface NoticesProps {
  success: SuccessNotice | null
  error: string | null
  onUndo: (ids: string[]) => void
  onDismissError: () => void
}

export function Notices({ success, error, onUndo, onDismissError }: NoticesProps) {
  return (
    <div className="notices">
      {success && (
        <div role="status" className="notice notice-success">
          <span>{success.text}</span>
          {success.undoIds && (
            <button type="button" onClick={() => onUndo(success.undoIds!)}>
              元に戻す
            </button>
          )}
        </div>
      )}
      {error && (
        <div role="alert" className="notice notice-error">
          <span>{error}</span>
          <button type="button" onClick={onDismissError}>
            メッセージを閉じる
          </button>
        </div>
      )}
    </div>
  )
}
