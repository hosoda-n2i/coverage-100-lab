import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { createTask, deleteTask, errorStatus, fetchMembers, fetchTasks, updateTask } from './api'
import { DeleteTaskDialog } from './components/DeleteTaskDialog'
import { TaskFormDialog } from './components/TaskFormDialog'
import { TaskItem } from './components/TaskItem'
import { STATUS_FILTER_OPTIONS, todayString, visibleTasks } from './tasks'
import type { Member, StatusFilter, Task, TaskInput, TaskStatus } from './types'

type LoadState = 'loading' | 'failed' | 'ready'

type DialogState = { type: 'add' } | { type: 'edit'; task: Task } | { type: 'delete'; task: Task }

interface Notice {
  /** 同じ文言でも出し直したことがわかるように付ける番号 */
  id: number
  text: string
}

const MESSAGES = {
  loading: '読み込み中...',
  loadFailed: 'タスクを取得できませんでした。',
  noTasks: 'タスクはまだありません。',
  noMatches: '条件に合うタスクはありません。',
  added: 'タスクを追加しました。',
  updated: 'タスクを更新しました。',
  deleted: 'タスクを削除しました。',
  statusFailed: '状態を変更できませんでした。時間をおいて再度お試しください。',
  statusConflict: '状態がほかで変更されています。最新の内容を表示しました。',
  alreadyDeleted: 'このタスクは既に削除されています。',
} as const

const SUCCESS_NOTICE_DURATION_MS = 3000

function App() {
  const [loadState, setLoadState] = useState<LoadState>('loading')
  const [tasks, setTasks] = useState<Task[]>([])
  const [members, setMembers] = useState<Member[]>([])
  const [today, setToday] = useState(todayString)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [keyword, setKeyword] = useState('')
  const [openMenuTaskId, setOpenMenuTaskId] = useState<string | null>(null)
  const [pendingTaskIds, setPendingTaskIds] = useState<ReadonlySet<string>>(() => new Set())
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const [successNotice, setSuccessNotice] = useState<Notice | null>(null)
  const [errorNotice, setErrorNotice] = useState<Notice | null>(null)

  const loadRequestRef = useRef(0)
  const noticeIdRef = useRef(0)
  const addButtonRef = useRef<HTMLButtonElement>(null)
  /** ダイアログを閉じたあとにフォーカスを戻す先 */
  const returnFocusRef = useRef<HTMLElement | null>(null)

  const statusSelectId = useId()
  const keywordInputId = useId()

  const modalOpen = dialog !== null

  // タスクとメンバーを取得する。最初の表示、「再読み込み」、再取得で使う
  const load = useCallback(() => {
    const requestId = ++loadRequestRef.current
    Promise.all([fetchTasks(), fetchMembers()]).then(
      ([loadedTasks, loadedMembers]) => {
        if (requestId !== loadRequestRef.current) return
        setTasks(loadedTasks)
        setMembers(loadedMembers)
        setToday(todayString())
        setLoadState('ready')
      },
      () => {
        if (requestId !== loadRequestRef.current) return
        setSuccessNotice(null)
        setErrorNotice(null)
        setDialog(null)
        setOpenMenuTaskId(null)
        setLoadState('failed')
      },
    )
  }, [])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (!successNotice) return
    const timer = setTimeout(() => setSuccessNotice(null), SUCCESS_NOTICE_DURATION_MS)
    return () => clearTimeout(timer)
  }, [successNotice])

  useEffect(() => {
    if (dialog !== null) return
    const target = returnFocusRef.current
    returnFocusRef.current = null
    if (!target) return
    // 削除などで元の要素がなくなっていたら「タスクを追加」に戻す
    const focusTarget = target.isConnected ? target : addButtonRef.current
    focusTarget?.focus()
  }, [dialog])

  const shownTasks = useMemo(() => visibleTasks(tasks, statusFilter, keyword), [tasks, statusFilter, keyword])

  function showSuccess(text: string) {
    setSuccessNotice({ id: ++noticeIdRef.current, text })
  }

  function showError(text: string) {
    setErrorNotice({ id: ++noticeIdRef.current, text })
  }

  function replaceTask(updated: Task) {
    setTasks((prev) => prev.map((task) => (task.id === updated.id ? updated : task)))
  }

  function setTaskPending(taskId: string, pending: boolean) {
    setPendingTaskIds((prev) => {
      const next = new Set(prev)
      if (pending) next.add(taskId)
      else next.delete(taskId)
      return next
    })
  }

  function reload() {
    setLoadState('loading')
    load()
  }

  /** そのタスクがもうないとき（404）の扱い。ダイアログを閉じて再取得する */
  function handleTaskGone() {
    setDialog(null)
    showError(MESSAGES.alreadyDeleted)
    load()
  }

  const closeDialog = useCallback(() => setDialog(null), [])
  const closeMenu = useCallback(() => setOpenMenuTaskId(null), [])

  // ダイアログが開いている間は、外側を inert にしている。
  // inert を実装していない環境でも外側を操作できないように、外側の操作の処理でも確かめる。

  function openAddDialog() {
    if (modalOpen) return
    returnFocusRef.current = addButtonRef.current
    setDialog({ type: 'add' })
  }

  function toggleMenu(taskId: string) {
    if (modalOpen) return
    setOpenMenuTaskId((prev) => (prev === taskId ? null : taskId))
  }

  function openTaskDialog(type: 'edit' | 'delete', task: Task, menuButton: HTMLButtonElement | null) {
    if (modalOpen) return
    setOpenMenuTaskId(null)
    returnFocusRef.current = menuButton
    setDialog({ type, task })
  }

  async function changeStatus(task: Task, to: TaskStatus) {
    if (modalOpen || pendingTaskIds.has(task.id)) return
    setTaskPending(task.id, true)
    try {
      replaceTask(await updateTask(task.id, { status: to }))
    } catch (error) {
      const status = errorStatus(error)
      if (status === 409) {
        showError(MESSAGES.statusConflict)
        load()
      } else if (status === 404) {
        showError(MESSAGES.alreadyDeleted)
        load()
      } else {
        showError(MESSAGES.statusFailed)
      }
    } finally {
      setTaskPending(task.id, false)
    }
  }

  async function saveNewTask(input: TaskInput): Promise<boolean> {
    try {
      const created = await createTask(input)
      setTasks((prev) => [...prev, created])
      setDialog(null)
      showSuccess(MESSAGES.added)
      return true
    } catch {
      return false
    }
  }

  async function saveTask(task: Task, input: TaskInput): Promise<boolean> {
    try {
      replaceTask(await updateTask(task.id, input))
      setDialog(null)
      showSuccess(MESSAGES.updated)
      return true
    } catch (error) {
      if (errorStatus(error) !== 404) return false
      handleTaskGone()
      return true
    }
  }

  async function removeTask(task: Task): Promise<boolean> {
    try {
      await deleteTask(task.id)
      setTasks((prev) => prev.filter((t) => t.id !== task.id))
      setDialog(null)
      showSuccess(MESSAGES.deleted)
      return true
    } catch (error) {
      if (errorStatus(error) !== 404) return false
      handleTaskGone()
      return true
    }
  }

  if (loadState === 'loading') {
    return (
      <main className="app">
        <h1>タスク管理</h1>
        <p>{MESSAGES.loading}</p>
      </main>
    )
  }

  if (loadState === 'failed') {
    return (
      <main className="app">
        <h1>タスク管理</h1>
        <p role="alert" className="load-error">
          {MESSAGES.loadFailed}
        </p>
        <button type="button" onClick={reload}>
          再読み込み
        </button>
      </main>
    )
  }

  let content
  if (tasks.length === 0) {
    content = <p className="empty">{MESSAGES.noTasks}</p>
  } else if (shownTasks.length === 0) {
    content = <p className="empty">{MESSAGES.noMatches}</p>
  } else {
    content = (
      <ul className="task-list" aria-label="タスク一覧">
        {shownTasks.map((task) => (
          <TaskItem
            key={task.id}
            task={task}
            members={members}
            today={today}
            pending={pendingTaskIds.has(task.id)}
            menuOpen={openMenuTaskId === task.id}
            onToggleMenu={toggleMenu}
            onCloseMenu={closeMenu}
            onChangeStatus={changeStatus}
            onEdit={(t, button) => openTaskDialog('edit', t, button)}
            onDelete={(t, button) => openTaskDialog('delete', t, button)}
          />
        ))}
      </ul>
    )
  }

  return (
    <>
      <main className="app" inert={modalOpen}>
        <div className="app-header">
          <h1>タスク管理</h1>
          <button type="button" className="primary" ref={addButtonRef} onClick={openAddDialog}>
            タスクを追加
          </button>
        </div>
        <div className="filters">
          <div className="filter">
            <label htmlFor={statusSelectId}>状態</label>
            <select
              id={statusSelectId}
              value={statusFilter}
              onChange={(e) => {
                if (!modalOpen) setStatusFilter(e.target.value as StatusFilter)
              }}
            >
              {STATUS_FILTER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="filter">
            <label htmlFor={keywordInputId}>キーワード</label>
            <input
              id={keywordInputId}
              type="text"
              value={keyword}
              onChange={(e) => {
                if (!modalOpen) setKeyword(e.target.value)
              }}
            />
          </div>
          <p className="task-count">{`${shownTasks.length} 件`}</p>
        </div>
        <div className="notices">
          {successNotice && (
            <p key={successNotice.id} role="status" className="notice notice-success">
              {successNotice.text}
            </p>
          )}
          {errorNotice && (
            <div className="notice notice-error">
              <p key={errorNotice.id} role="alert">
                {errorNotice.text}
              </p>
              <button
                type="button"
                onClick={() => {
                  if (!modalOpen) setErrorNotice(null)
                }}
              >
                メッセージを閉じる
              </button>
            </div>
          )}
        </div>
        {content}
      </main>
      {dialog?.type === 'add' && (
        <TaskFormDialog task={null} members={members} onSave={saveNewTask} onClose={closeDialog} />
      )}
      {dialog?.type === 'edit' && (
        <TaskFormDialog
          task={dialog.task}
          members={members}
          onSave={(input) => saveTask(dialog.task, input)}
          onClose={closeDialog}
        />
      )}
      {dialog?.type === 'delete' && (
        <DeleteTaskDialog task={dialog.task} onDelete={() => removeTask(dialog.task)} onClose={closeDialog} />
      )}
    </>
  )
}

export default App
