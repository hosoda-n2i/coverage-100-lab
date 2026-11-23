import { useCallback, useEffect, useState } from 'react'
import { changeTaskStatus, fetchTasksAndMembers } from './api'
import { DeleteDialog } from './DeleteDialog'
import { filterTasks, localToday, sortTasks } from './logic'
import { TaskFormDialog } from './TaskFormDialog'
import { TaskItem } from './TaskItem'
import type { Member, StatusFilter, Task, TaskStatus } from './types'

type Phase = 'loading' | 'error' | 'ready'

type DialogState = { kind: 'add' } | { kind: 'edit'; task: Task } | { kind: 'delete'; task: Task } | null

const DELETED_MESSAGE = 'このタスクは既に削除されています。'

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'すべて' },
  { value: 'todo', label: '未着手' },
  { value: 'doing', label: '進行中' },
  { value: 'done', label: '完了' },
]

function App() {
  const [phase, setPhase] = useState<Phase>('loading')
  const [tasks, setTasks] = useState<Task[]>([])
  const [members, setMembers] = useState<Member[]>([])
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [keyword, setKeyword] = useState('')
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(new Set())
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)
  const [dialog, setDialog] = useState<DialogState>(null)
  const [success, setSuccess] = useState<{ text: string } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (initial: boolean) => {
    if (initial) setPhase('loading')
    try {
      const data = await fetchTasksAndMembers()
      setTasks(data.tasks)
      setMembers(data.members)
      setPhase('ready')
    } catch {
      setError(null)
      setSuccess(null)
      setDialog(null)
      setOpenMenuId(null)
      setPhase('error')
    }
  }, [])

  useEffect(() => {
    // Initial fetch on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(true)
  }, [load])

  useEffect(() => {
    if (!success) return
    const timer = setTimeout(() => setSuccess(null), 3000)
    return () => clearTimeout(timer)
  }, [success])

  useEffect(() => {
    if (openMenuId === null) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Element && target.closest(`[data-menu-root="${CSS.escape(openMenuId)}"]`)) return
      setOpenMenuId(null)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenMenuId(null)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [openMenuId])

  const replaceTask = (updated: Task) => setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)))

  const showError = (message: string) => setError(message)

  async function handleChangeStatus(task: Task, next: TaskStatus) {
    setPendingIds((prev) => new Set(prev).add(task.id))
    const result = await changeTaskStatus(task.id, next)
    setPendingIds((prev) => {
      const copy = new Set(prev)
      copy.delete(task.id)
      return copy
    })
    if (result.ok) {
      replaceTask(result.value)
    } else if (result.status === 409) {
      showError('状態がほかで変更されています。最新の内容を表示しました。')
      void load(false)
    } else if (result.status === 404) {
      showError(DELETED_MESSAGE)
      void load(false)
    } else {
      showError('状態を変更できませんでした。時間をおいて再度お試しください。')
    }
  }

  function handleNotFound() {
    setDialog(null)
    showError(DELETED_MESSAGE)
    void load(false)
  }

  if (phase === 'loading') {
    return (
      <main>
        <h1>タスク管理</h1>
        <p>読み込み中...</p>
      </main>
    )
  }

  if (phase === 'error') {
    return (
      <main>
        <h1>タスク管理</h1>
        <p role="alert">タスクを取得できませんでした。</p>
        <button type="button" onClick={() => void load(true)}>
          再読み込み
        </button>
      </main>
    )
  }

  const today = localToday()
  const visible = sortTasks(filterTasks(tasks, statusFilter, keyword))

  return (
    <main>
      <h1>タスク管理</h1>
      <button type="button" onClick={() => setDialog({ kind: 'add' })}>
        タスクを追加
      </button>
      <div>
        <label htmlFor="status-filter">状態</label>
        <select
          id="status-filter"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
        >
          {STATUS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <label htmlFor="keyword-filter">キーワード</label>
        <input id="keyword-filter" type="text" value={keyword} onChange={(e) => setKeyword(e.target.value)} />
      </div>
      <p>{visible.length} 件</p>
      {success && <p role="status">{success.text}</p>}
      {error && (
        <div role="alert">
          <p>{error}</p>
          <button type="button" onClick={() => setError(null)}>
            メッセージを閉じる
          </button>
        </div>
      )}
      {tasks.length === 0 ? (
        <p>タスクはまだありません。</p>
      ) : visible.length === 0 ? (
        <p>条件に合うタスクはありません。</p>
      ) : (
        <ul aria-label="タスク一覧">
          {visible.map((task) => (
            <TaskItem
              key={task.id}
              task={task}
              members={members}
              today={today}
              pending={pendingIds.has(task.id)}
              menuOpen={openMenuId === task.id}
              onChangeStatus={handleChangeStatus}
              onToggleMenu={(id) => setOpenMenuId((current) => (current === id ? null : id))}
              onEdit={(t) => {
                setOpenMenuId(null)
                setDialog({ kind: 'edit', task: t })
              }}
              onDelete={(t) => {
                setOpenMenuId(null)
                setDialog({ kind: 'delete', task: t })
              }}
            />
          ))}
        </ul>
      )}
      {(dialog?.kind === 'add' || dialog?.kind === 'edit') && (
        <TaskFormDialog
          task={dialog.kind === 'edit' ? dialog.task : null}
          members={members}
          onClose={() => setDialog(null)}
          onSaved={(saved) => {
            if (dialog.kind === 'add') {
              setTasks((prev) => [...prev, saved])
              setSuccess({ text: 'タスクを追加しました。' })
            } else {
              replaceTask(saved)
              setSuccess({ text: 'タスクを更新しました。' })
            }
            setDialog(null)
          }}
          onNotFound={handleNotFound}
        />
      )}
      {dialog?.kind === 'delete' && (
        <DeleteDialog
          task={dialog.task}
          onClose={() => setDialog(null)}
          onDeleted={(id) => {
            setTasks((prev) => prev.filter((t) => t.id !== id))
            setDialog(null)
            setSuccess({ text: 'タスクを削除しました。' })
          }}
          onNotFound={handleNotFound}
        />
      )}
    </main>
  )
}

export default App
