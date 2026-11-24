import { useEffect, useId, useRef, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { assigneeLabel, dueWarning, formatDueDate, STATUS_ACTIONS, STATUS_LABELS } from '../tasks'
import type { Member, Task, TaskStatus } from '../types'

interface TaskItemProps {
  task: Task
  members: Member[]
  today: string
  /** 状態の変更の応答を待っている */
  pending: boolean
  menuOpen: boolean
  onToggleMenu: (taskId: string) => void
  onCloseMenu: () => void
  onChangeStatus: (task: Task, to: TaskStatus) => void
  /** `menuButton` はダイアログを閉じたあとにフォーカスを戻す先 */
  onEdit: (task: Task, menuButton: HTMLButtonElement | null) => void
  onDelete: (task: Task, menuButton: HTMLButtonElement | null) => void
}

export function TaskItem({
  task,
  members,
  today,
  pending,
  menuOpen,
  onToggleMenu,
  onCloseMenu,
  onChangeStatus,
  onEdit,
  onDelete,
}: TaskItemProps) {
  const menuId = useId()
  const buttonId = `${menuId}-button`
  const containerRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const warning = dueWarning(task, today)

  useEffect(() => {
    if (!menuOpen) return
    // メニューの外を押したら閉じる。押した要素の操作はそのまま行わせる
    function handleOutside(event: Event) {
      if (containerRef.current?.contains(event.target as Node)) return
      onCloseMenu()
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      onCloseMenu()
      buttonRef.current?.focus()
    }
    const pointerEvents = ['mousedown', 'click'] as const
    for (const type of pointerEvents) document.addEventListener(type, handleOutside, true)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      for (const type of pointerEvents) document.removeEventListener(type, handleOutside, true)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [menuOpen, onCloseMenu])

  return (
    <li className="task">
      <div className="task-heading">
        <span className="task-title">{task.title}</span>
        <span className={`status-badge status-${task.status}`}>{STATUS_LABELS[task.status]}</span>
      </div>
      <div className="task-meta">
        <span>{formatDueDate(task.dueDate)}</span>
        {warning && <span className={warning === '期限切れ' ? 'due-warning overdue' : 'due-warning'}>{warning}</span>}
        <span>{assigneeLabel(task.assigneeId, members)}</span>
      </div>
      <div className="task-actions">
        {STATUS_ACTIONS[task.status].map((action) => (
          <button key={action.to} type="button" disabled={pending} onClick={() => onChangeStatus(task, action.to)}>
            {action.label}
          </button>
        ))}
        <div className="menu-container" ref={containerRef}>
          <button
            ref={buttonRef}
            id={buttonId}
            type="button"
            className="menu-button"
            aria-label={`${task.title} のメニュー`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-controls={menuOpen ? menuId : undefined}
            disabled={pending}
            onClick={() => onToggleMenu(task.id)}
          >
            <span aria-hidden="true">⋯</span>
          </button>
          {menuOpen && (
            <TaskMenu
              id={menuId}
              labelledBy={buttonId}
              onClose={onCloseMenu}
              onEdit={() => onEdit(task, buttonRef.current)}
              onDelete={() => onDelete(task, buttonRef.current)}
            />
          )}
        </div>
      </div>
    </li>
  )
}

interface TaskMenuProps {
  id: string
  labelledBy: string
  onClose: () => void
  onEdit: () => void
  onDelete: () => void
}

function TaskMenu({ id, labelledBy, onClose, onEdit, onDelete }: TaskMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)

  function items(): HTMLElement[] {
    return Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])
  }

  useEffect(() => {
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
  }, [])

  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const list = items()
    const index = list.indexOf(document.activeElement as HTMLElement)
    let next: number
    switch (event.key) {
      case 'ArrowDown':
        next = (index + 1) % list.length
        break
      case 'ArrowUp':
        next = (index - 1 + list.length) % list.length
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = list.length - 1
        break
      case 'Tab':
        onClose()
        return
      default:
        return
    }
    event.preventDefault()
    list[next]?.focus()
  }

  return (
    <div ref={menuRef} id={id} role="menu" aria-labelledby={labelledBy} className="menu" onKeyDown={handleKeyDown}>
      <button type="button" role="menuitem" tabIndex={-1} onClick={onEdit}>
        編集
      </button>
      <button type="button" role="menuitem" tabIndex={-1} onClick={onDelete}>
        削除
      </button>
    </div>
  )
}
