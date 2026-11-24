import { useEffect, useEffectEvent, useRef, type KeyboardEvent } from 'react'
import { STATUS_ACTIONS, STATUS_LABELS, assigneeLabel, dueLabel, dueWarnings } from './tasks'
import type { Member, Status, Task } from './types'

interface TaskItemProps {
  task: Task
  members: Member[]
  today: string
  selected: boolean
  selectionDisabled: boolean
  /** A status change for this task is waiting for its response (S-3). */
  busy: boolean
  menuOpen: boolean
  onToggleSelected: () => void
  onChangeStatus: (to: Status) => void
  onToggleMenu: () => void
  onCloseMenu: () => void
  onEdit: () => void
  onDelete: () => void
  registerMenuButton: (element: HTMLButtonElement | null) => void
}

export function TaskItem({
  task,
  members,
  today,
  selected,
  selectionDisabled,
  busy,
  menuOpen,
  onToggleSelected,
  onChangeStatus,
  onToggleMenu,
  onCloseMenu,
  onEdit,
  onDelete,
  registerMenuButton,
}: TaskItemProps) {
  const menuLabel = `${task.title} のメニュー`

  return (
    <li className={`task task-${task.status}`}>
      <input
        type="checkbox"
        className="task-check"
        aria-label={`${task.title} を選択`}
        checked={selected}
        disabled={selectionDisabled}
        onChange={onToggleSelected}
      />
      <div className="task-body">
        <span className="task-title">{task.title}</span>
        <div className="task-meta">
          <span className={`badge badge-${task.status}`}>{STATUS_LABELS[task.status]}</span>
          <span>{dueLabel(task)}</span>
          {dueWarnings(task, today).map((warning) => (
            <span key={warning} className="warning">
              {warning}
            </span>
          ))}
          <span>{assigneeLabel(task, members)}</span>
        </div>
      </div>
      <div className="task-actions">
        {STATUS_ACTIONS[task.status].map((action) => (
          <button key={action.to} type="button" disabled={busy} onClick={() => onChangeStatus(action.to)}>
            {action.label}
          </button>
        ))}
        <TaskMenu
          label={menuLabel}
          open={menuOpen}
          disabled={busy}
          onToggle={onToggleMenu}
          onClose={onCloseMenu}
          onEdit={onEdit}
          onDelete={onDelete}
          registerButton={registerMenuButton}
        />
      </div>
    </li>
  )
}

interface TaskMenuProps {
  label: string
  open: boolean
  disabled: boolean
  onToggle: () => void
  onClose: () => void
  onEdit: () => void
  onDelete: () => void
  registerButton: (element: HTMLButtonElement | null) => void
}

function TaskMenu({ label, open, disabled, onToggle, onClose, onEdit, onDelete, registerButton }: TaskMenuProps) {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const close = useEffectEvent(onClose)

  useEffect(() => {
    if (!open) return
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()

    // Capture phase, so that the menu closes first and the clicked element still gets the click (M-2).
    function handleClick(event: MouseEvent) {
      if (!wrapperRef.current?.contains(event.target as Node)) close()
    }
    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      close()
      buttonRef.current?.focus()
    }
    document.addEventListener('click', handleClick, true)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('click', handleClick, true)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  function handleMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])
    const index = items.indexOf(document.activeElement as HTMLElement)
    const last = items.length - 1
    const next: Record<string, number> = {
      ArrowDown: index >= last ? 0 : index + 1,
      ArrowUp: index <= 0 ? last : index - 1,
      Home: 0,
      End: last,
    }
    if (!(event.key in next)) return
    event.preventDefault()
    items[next[event.key]]?.focus()
  }

  return (
    <div ref={wrapperRef} className="menu-wrapper">
      <button
        ref={(element) => {
          buttonRef.current = element
          registerButton(element)
        }}
        type="button"
        className="menu-button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={onToggle}
      >
        ⋯
      </button>
      {open && (
        <div ref={menuRef} role="menu" aria-label={label} className="menu" onKeyDown={handleMenuKeyDown}>
          <button type="button" role="menuitem" tabIndex={-1} onClick={onEdit}>
            編集
          </button>
          <button type="button" role="menuitem" tabIndex={-1} onClick={onDelete}>
            削除
          </button>
        </div>
      )}
    </div>
  )
}
