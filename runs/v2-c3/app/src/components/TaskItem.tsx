import { useRef } from 'react'
import { assigneeLabel, dueLabel, dueNotes, STATUS_ACTIONS, STATUS_LABELS } from '../tasks'
import type { Member, Status, Task } from '../types'
import TaskMenu from './TaskMenu'

interface TaskItemProps {
  task: Task
  members: Member[]
  today: string
  selected: boolean
  /** 一括の操作の応答を待っている間は選択を変えられない（B-7） */
  selectionDisabled: boolean
  /** 状態の変更の応答を待っている（S-3、B-7） */
  pending: boolean
  menuOpen: boolean
  registerMenuButton: (id: string, el: HTMLButtonElement | null) => void
  onToggleSelect: (id: string) => void
  onChangeStatus: (task: Task, to: Status) => void
  onToggleMenu: (id: string) => void
  onCloseMenu: (id: string, returnFocus: boolean) => void
  onEdit: (task: Task) => void
  onDelete: (task: Task) => void
}

function TaskItem({
  task,
  members,
  today,
  selected,
  selectionDisabled,
  pending,
  menuOpen,
  registerMenuButton,
  onToggleSelect,
  onChangeStatus,
  onToggleMenu,
  onCloseMenu,
  onEdit,
  onDelete,
}: TaskItemProps) {
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const menuLabel = `${task.title} のメニュー`

  return (
    <li className="task">
      <input
        type="checkbox"
        aria-label={`${task.title} を選択`}
        checked={selected}
        disabled={selectionDisabled}
        onChange={() => onToggleSelect(task.id)}
      />
      <span className="task-title">{task.title}</span>
      <span className="task-status">{STATUS_LABELS[task.status]}</span>
      <span className="task-due">{dueLabel(task)}</span>
      {dueNotes(task, today).map((note) => (
        <span key={note} className="task-due-note">
          {note}
        </span>
      ))}
      <span className="task-assignee">{assigneeLabel(task, members)}</span>
      <span className="task-actions">
        {STATUS_ACTIONS[task.status].map((action) => (
          <button
            key={action.to}
            type="button"
            disabled={pending}
            onClick={() => onChangeStatus(task, action.to)}
          >
            {action.label}
          </button>
        ))}
        <span className="menu-anchor">
          <button
            ref={(el) => {
              menuButtonRef.current = el
              registerMenuButton(task.id, el)
            }}
            type="button"
            aria-label={menuLabel}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            disabled={pending}
            onClick={() => onToggleMenu(task.id)}
          >
            ⋯
          </button>
          {menuOpen && (
            <TaskMenu
              label={menuLabel}
              buttonRef={menuButtonRef}
              onClose={(returnFocus) => onCloseMenu(task.id, returnFocus)}
              onEdit={() => onEdit(task)}
              onDelete={() => onDelete(task)}
            />
          )}
        </span>
      </span>
    </li>
  )
}

export default TaskItem
