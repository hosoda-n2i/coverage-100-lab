import { useId } from 'react'
import { STATUS_ACTIONS, STATUS_LABELS, assigneeLabel, dueWarning, formatDueDate } from './logic'
import type { Member, Task, TaskStatus } from './types'

interface Props {
  task: Task
  members: Member[]
  today: string
  pending: boolean
  menuOpen: boolean
  onChangeStatus: (task: Task, next: TaskStatus) => void
  onToggleMenu: (taskId: string) => void
  onEdit: (task: Task) => void
  onDelete: (task: Task) => void
}

export function TaskItem({
  task,
  members,
  today,
  pending,
  menuOpen,
  onChangeStatus,
  onToggleMenu,
  onEdit,
  onDelete,
}: Props) {
  const menuId = useId()
  const warning = dueWarning(task, today)
  return (
    <li>
      <span>{task.title}</span>
      <span>{STATUS_LABELS[task.status]}</span>
      <span>{formatDueDate(task.dueDate)}</span>
      {warning && <span>{warning}</span>}
      <span>{assigneeLabel(task, members)}</span>
      {STATUS_ACTIONS[task.status].map((action) => (
        <button key={action.next} type="button" disabled={pending} onClick={() => onChangeStatus(task, action.next)}>
          {action.label}
        </button>
      ))}
      <span data-menu-root={task.id}>
        <button
          type="button"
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
          <span id={menuId} role="menu">
            <button type="button" role="menuitem" onClick={() => onEdit(task)}>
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
