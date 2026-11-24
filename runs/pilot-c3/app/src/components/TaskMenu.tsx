import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent } from 'react'

interface TaskMenuProps {
  title: string
  open: boolean
  disabled: boolean
  onToggle: () => void
  /** このメニューを閉じる。ほかのメニューが開いていれば何もしない */
  onClose: () => void
  onEdit: () => void
  onDelete: () => void
}

export function TaskMenu({ title, open, disabled, onToggle, onClose, onEdit, onDelete }: TaskMenuProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  // 開いたら最初の項目にフォーカスする
  useEffect(() => {
    if (open) menuRef.current!.querySelector<HTMLElement>('[role="menuitem"]')!.focus()
  }, [open])

  // 外側のクリックと Esc キーで閉じる（M-2）。
  // クリックは閉じるだけで止めないので、クリックした要素の操作もそのまま行われる
  useEffect(() => {
    if (!open) return
    function handleClick(event: MouseEvent) {
      if (!rootRef.current!.contains(event.target as Node)) onClose()
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose()
        buttonRef.current!.focus()
      }
    }
    document.addEventListener('click', handleClick)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('click', handleClick)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, onClose])

  function select(action: () => void) {
    onClose()
    buttonRef.current!.focus()
    action()
  }

  function handleMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const items = Array.from(menuRef.current!.querySelectorAll<HTMLElement>('[role="menuitem"]'))
    const current = items.indexOf(document.activeElement as HTMLElement)
    const step = event.key === 'ArrowDown' ? 1 : -1
    items[(current + step + items.length) % items.length].focus()
  }

  const label = `${title} のメニュー`
  return (
    <div className="task-menu" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="menu-button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={onToggle}
      >
        …
      </button>
      {open && (
        <div ref={menuRef} role="menu" aria-label={label} className="menu" onKeyDown={handleMenuKeyDown}>
          <button type="button" role="menuitem" onClick={() => select(onEdit)}>
            編集
          </button>
          <button type="button" role="menuitem" onClick={() => select(onDelete)}>
            削除
          </button>
        </div>
      )}
    </div>
  )
}
