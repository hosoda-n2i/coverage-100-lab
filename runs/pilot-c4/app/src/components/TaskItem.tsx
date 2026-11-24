import { STATUS_ACTIONS, STATUS_LABELS, assigneeLabel, dueWarning, formatDueDate } from '../taskUtils'
import type { Member, Task, TaskStatus } from '../types'
import { TaskMenu } from './TaskMenu'

interface TaskItemProps {
  task: Task
  members: Member[]
  today: string
  /** 状態の変更の応答を待っている */
  pending: boolean
  menuOpen: boolean
  onChangeStatus: (task: Task, status: TaskStatus) => void
  onToggleMenu: (id: string) => void
  onCloseMenu: (id: string) => void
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
  onCloseMenu,
  onEdit,
  onDelete,
}: TaskItemProps) {
  const warning = dueWarning(task, today)
  return (
    <li className="task">
      <div className="task-main">
        <h2 className="task-title">{task.title}</h2>
        <div className="task-meta">
          <span className={`badge badge-${task.status}`}>{STATUS_LABELS[task.status]}</span>
          <span>{formatDueDate(task.dueDate)}</span>
          {warning && <span className="warning">{warning}</span>}
          <span>{assigneeLabel(task.assigneeId, members)}</span>
        </div>
      </div>
      <div className="task-actions">
        {STATUS_ACTIONS[task.status].map((action) => (
          <button key={action.to} type="button" disabled={pending} onClick={() => onChangeStatus(task, action.to)}>
            {action.label}
          </button>
        ))}
        <TaskMenu
          title={task.title}
          open={menuOpen}
          disabled={pending}
          onToggle={() => onToggleMenu(task.id)}
          onClose={() => onCloseMenu(task.id)}
          onEdit={() => onEdit(task)}
          onDelete={() => onDelete(task)}
        />
      </div>
    </li>
  )
}
