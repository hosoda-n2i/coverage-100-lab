import { useEffect, useId, useRef, type KeyboardEvent } from 'react'
import { STATUS_ACTIONS, STATUS_LABELS, assigneeLabel, dueNotes, formatDueDate } from './logic'
import type { Member, Task, TaskStatus } from './types'

interface Props {
  task: Task
  members: Member[]
  today: string
  pending: boolean
  selected: boolean
  selectionLocked: boolean
  menuOpen: boolean
  onToggleSelected: (taskId: string) => void
  onChangeStatus: (task: Task, next: TaskStatus) => void
  onToggleMenu: (taskId: string) => void
  onEdit: (task: Task) => void
  onDelete: (task: Task) => void
}

/** Arrow keys, Home and End move the focus between the items of an open menu. */
function moveMenuFocus(event: KeyboardEvent<HTMLElement>) {
  const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'))
  const current = items.indexOf(document.activeElement as HTMLElement)
  let next: number
  if (event.key === 'ArrowDown') next = (current + 1) % items.length
  else if (event.key === 'ArrowUp') next = (current - 1 + items.length) % items.length
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = items.length - 1
  else return
  event.preventDefault()
  items[next].focus()
}

export function TaskItem({
  task,
  members,
  today,
  pending,
  selected,
  selectionLocked,
  menuOpen,
  onToggleSelected,
  onChangeStatus,
  onToggleMenu,
  onEdit,
  onDelete,
}: Props) {
  const menuId = useId()
  const firstItemRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (menuOpen) firstItemRef.current?.focus()
  }, [menuOpen])

  return (
    <li>
      <input
        type="checkbox"
        aria-label={`${task.title} を選択`}
        checked={selected}
        disabled={selectionLocked}
        onChange={() => onToggleSelected(task.id)}
      />
      <span>{task.title}</span>
      <span>{STATUS_LABELS[task.status]}</span>
      <span>{formatDueDate(task.dueDate)}</span>
      {dueNotes(task, today).map((note) => (
        <span key={note}>{note}</span>
      ))}
      <span>{assigneeLabel(task, members)}</span>
      {STATUS_ACTIONS[task.status].map((action) => (
        <button key={action.next} type="button" disabled={pending} onClick={() => onChangeStatus(task, action.next)}>
          {action.label}
        </button>
      ))}
      <span data-menu-root={task.id}>
        <button
          type="button"
          data-menu-button={task.id}
          aria-label={`${task.title} のメニュー`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-controls={menuOpen ? menuId : undefined}
          disabled={pending}
          onClick={() => onToggleMenu(task.id)}
        >
          ⋯
        </button>
        {menuOpen && (
          <span id={menuId} role="menu" onKeyDown={moveMenuFocus}>
            <button ref={firstItemRef} type="button" role="menuitem" onClick={() => onEdit(task)}>
              編集
            </button>
            <button type="button" role="menuitem" onClick={() => onDelete(task)}>
              削除
            </button>
          </span>
        )}
      </span>
    </li>
  )
}
