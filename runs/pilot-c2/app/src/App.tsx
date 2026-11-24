import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { fetchBoard, updateTask } from './api'
import { DeleteDialog } from './components/DeleteDialog'
import { TaskFormDialog } from './components/TaskFormDialog'
import { TaskItem } from './components/TaskItem'
import { MESSAGES } from './messages'
import { FILTER_OPTIONS, filterTasks, sortTasks, todayString } from './taskUtils'
import type { Member, StatusFilter, Task, TaskStatus } from './types'
import './App.css'

type View = 'loading' | 'error' | 'ready'

type DialogState = { kind: 'form'; task: Task | null } | { kind: 'delete'; task: Task } | null

function App() {
  const id = useId()
  const [view, setView] = useState<View>('loading')
  const [tasks, setTasks] = useState<Task[]>([])
  const [members, setMembers] = useState<Member[]>([])
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [keyword, setKeyword] = useState('')
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(() => new Set())
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)
  const [dialog, setDialog] = useState<DialogState>(null)
  // 同じ文言でも出し直すたびに 3 秒を数え直せるよう、オブジェクトで持つ
  const [success, setSuccess] = useState<{ text: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const loadSeq = useRef(0)

  // タスクとメンバーを取得する。いちばん新しい取得の結果だけを使う
  const load = useCallback(() => {
    const seq = ++loadSeq.current
    return fetchBoard().then((board) => {
      if (seq !== loadSeq.current) return
      if (board) {
        setTasks(board.tasks)
        setMembers(board.members)
        setView('ready')
      } else {
        setView('error')
        setError(null)
        setSuccess(null)
        setDialog(null)
        setOpenMenuId(null)
      }
    })
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (success === null) return
    const timer = setTimeout(() => setSuccess(null), 3000)
    return () => clearTimeout(timer)
  }, [success])

  function reload() {
    setView('loading')
    void load()
  }

  function replaceTask(task: Task) {
    setTasks((prev) => prev.map((t) => (t.id === task.id ? task : t)))
  }

  function handleGone() {
    setDialog(null)
    setError(MESSAGES.alreadyDeleted)
    void load()
  }

  async function changeStatus(task: Task, status: TaskStatus) {
    setPendingIds((prev) => new Set(prev).add(task.id))
    const result = await updateTask(task.id, { status })
    setPendingIds((prev) => {
      const next = new Set(prev)
      next.delete(task.id)
      return next
    })
    if (result.ok) {
      replaceTask(result.data)
      return
    }
    if (result.reason === 'failed') {
      setError(MESSAGES.statusFailed)
      return
    }
    setError(result.reason === 'conflict' ? MESSAGES.statusConflict : MESSAGES.alreadyDeleted)
    void load()
  }

  function handleSaved(editing: Task | null, saved: Task) {
    if (editing === null) {
      setTasks((prev) => [...prev, saved])
      setSuccess({ text: MESSAGES.added })
    } else {
      replaceTask(saved)
      setSuccess({ text: MESSAGES.updated })
    }
    setDialog(null)
  }

  function handleDeleted(deletedId: string) {
    setTasks((prev) => prev.filter((t) => t.id !== deletedId))
    setSuccess({ text: MESSAGES.deleted })
    setDialog(null)
  }

  const closeDialog = useCallback(() => setDialog(null), [])
  const toggleMenu = useCallback((taskId: string) => setOpenMenuId((cur) => (cur === taskId ? null : taskId)), [])
  const closeMenu = useCallback((taskId: string) => setOpenMenuId((cur) => (cur === taskId ? null : cur)), [])

  if (view === 'loading') {
    return (
      <div className="app">
        <h1>タスク管理</h1>
        <p className="placeholder">読み込み中...</p>
      </div>
    )
  }

  if (view === 'error') {
    return (
      <div className="app">
        <h1>タスク管理</h1>
        <p role="alert" className="load-error">
          {MESSAGES.loadFailed}
        </p>
        <button type="button" onClick={reload}>
          再読み込み
        </button>
      </div>
    )
  }

  const visibleTasks = filterTasks(sortTasks(tasks), statusFilter, keyword)
  const today = todayString()
  const modalOpen = dialog !== null

  let content
  if (tasks.length === 0) {
    content = <p className="placeholder">タスクはまだありません。</p>
  } else if (visibleTasks.length === 0) {
    content = <p className="placeholder">条件に合うタスクはありません。</p>
  } else {
    content = (
      <ul className="task-list" aria-label="タスク一覧">
        {visibleTasks.map((task) => (
          <TaskItem
            key={task.id}
            task={task}
            members={members}
            today={today}
            pending={pendingIds.has(task.id)}
            menuOpen={openMenuId === task.id}
            onChangeStatus={changeStatus}
            onToggleMenu={toggleMenu}
            onCloseMenu={closeMenu}
            onEdit={(t) => setDialog({ kind: 'form', task: t })}
            onDelete={(t) => setDialog({ kind: 'delete', task: t })}
          />
        ))}
      </ul>
    )
  }

  return (
    <>
      {/* ダイアログが開いている間は背後を操作できなくする（C-4） */}
      <div className="app" inert={modalOpen} aria-hidden={modalOpen}>
        <div className="app-header">
          <h1>タスク管理</h1>
          <button type="button" className="primary" onClick={() => setDialog({ kind: 'form', task: null })}>
            タスクを追加
          </button>
        </div>
        <div className="toolbar">
          <div className="field-inline">
            <label htmlFor={`${id}-status`}>状態</label>
            <select
              id={`${id}-status`}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            >
              {FILTER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field-inline">
            <label htmlFor={`${id}-keyword`}>キーワード</label>
            <input id={`${id}-keyword`} type="text" value={keyword} onChange={(e) => setKeyword(e.target.value)} />
          </div>
          <p className="count">{`${visibleTasks.length} 件`}</p>
        </div>
        <div className="notices">
          {success && (
            <p role="status" className="notice notice-success">
              {success.text}
            </p>
          )}
          {error && (
            <div className="notice notice-error">
              <p role="alert">{error}</p>
              <button type="button" onClick={() => setError(null)}>
                メッセージを閉じる
              </button>
            </div>
          )}
        </div>
        {content}
      </div>
      {dialog?.kind === 'form' && (
        <TaskFormDialog
          task={dialog.task}
          members={members}
          onClose={closeDialog}
          onSaved={(saved) => handleSaved(dialog.task, saved)}
          onGone={handleGone}
        />
      )}
      {dialog?.kind === 'delete' && (
        <DeleteDialog task={dialog.task} onClose={closeDialog} onDeleted={handleDeleted} onGone={handleGone} />
      )}
    </>
  )
}

export default App
