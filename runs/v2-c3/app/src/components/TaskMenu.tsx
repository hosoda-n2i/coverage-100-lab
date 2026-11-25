import { useEffect, useEffectEvent, useRef, type KeyboardEvent, type RefObject } from 'react'

interface TaskMenuProps {
  label: string
  buttonRef: RefObject<HTMLButtonElement | null>
  /** returnFocus が true なら、メニューを開くボタンにフォーカスを戻す */
  onClose: (returnFocus: boolean) => void
  onEdit: () => void
  onDelete: () => void
}

/** タスクのメニュー（M-1〜M-4、K-6、K-7） */
function TaskMenu({ label, buttonRef, onClose, onEdit, onDelete }: TaskMenuProps) {
  const ref = useRef<HTMLDivElement>(null)

  const handleDocumentClick = useEffectEvent((event: MouseEvent) => {
    const target = event.target as Node
    if (ref.current!.contains(target) || buttonRef.current!.contains(target)) return
    onClose(false)
  })

  const handleDocumentKeyDown = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.key === 'Escape') onClose(true)
  })

  useEffect(() => {
    ref.current!.querySelector<HTMLElement>('[role="menuitem"]')!.focus()
    // 外をクリックしたときは閉じるだけで、クリックした要素の操作は止めない
    document.addEventListener('click', handleDocumentClick, true)
    document.addEventListener('keydown', handleDocumentKeyDown)
    return () => {
      document.removeEventListener('click', handleDocumentClick, true)
      document.removeEventListener('keydown', handleDocumentKeyDown)
    }
  }, [])

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(ref.current!.querySelectorAll<HTMLElement>('[role="menuitem"]'))
    const index = items.indexOf(document.activeElement as HTMLElement)
    const last = items.length - 1
    const next: Record<string, number> = {
      ArrowDown: index === last ? 0 : index + 1,
      ArrowUp: index <= 0 ? last : index - 1,
      Home: 0,
      End: last,
    }
    if (!(event.key in next)) return
    event.preventDefault()
    items[next[event.key]].focus()
  }

  return (
    <div ref={ref} role="menu" aria-label={label} className="menu" onKeyDown={handleKeyDown}>
      <button type="button" role="menuitem" tabIndex={-1} onClick={onEdit}>
        編集
      </button>
      <button type="button" role="menuitem" tabIndex={-1} onClick={onDelete}>
        削除
      </button>
    </div>
  )
}

export default TaskMenu
