import { useEffect, useId, useReducer, useRef, useState, type SyntheticEvent } from 'react'
import { api } from './api'
import { ConfirmDeleteDialog } from './ConfirmDeleteDialog'
import { todayString } from './dates'
import { Notices, type SuccessNotice } from './Notices'
import { parseFilters, syncUrl } from './query'
import { boardReducer, initialBoardState } from './state'
import { TaskFormDialog, type SaveOutcome } from './TaskFormDialog'
import { TaskItem } from './TaskItem'
import { canChangeStatus, visibleTasks } from './tasks'
import type { Filters, SortKey, Status, Task, TaskInput } from './types'
import './App.css'

type DialogState =
  | { kind: 'add' }
  | { kind: 'edit'; task: Task }
  | { kind: 'delete'; task: Task }
  | { kind: 'bulkDelete'; ids: string[] }

/** Where focus goes after a dialog closes (K-2, K-3, K-4). */
type FocusTarget = { kind: 'add' } | { kind: 'menu'; id: string } | { kind: 'bulkDelete' }

const SUCCESS_MS = 3000
const DELETE_SUCCESS_MS = 5000

const ALREADY_DELETED = 'このタスクは既に削除されています。'

const BULK_STATUS_ACTIONS: { to: Status; label: string }[] = [
  { to: 'todo', label: '選択したタスクを未着手にする' },
  { to: 'doing', label: '選択したタスクを進行中にする' },
  { to: 'done', label: '選択したタスクを完了にする' },
]

function App() {
  const id = useId()
  const [board, dispatch] = useReducer(boardReducer, undefined, () =>
    initialBoardState(parseFilters(window.location.search)),
  )
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)
  /** Number of in-flight status changes and deletions per task id. */
  const [busyCounts, setBusyCounts] = useState<ReadonlyMap<string, number>>(new Map())
  const [bulkBusy, setBulkBusy] = useState(false)
  const [success, setSuccess] = useState<SuccessNotice | null>(null)
  const [error, setError] = useState<string | null>(null)

  /** Sequence number of the latest fetch started, and of the latest fetch whose result is shown (G-1, G-2). */
  const startedFetch = useRef(0)
  const appliedFetch = useRef(0)
  const addButtonRef = useRef<HTMLButtonElement>(null)
  const bulkDeleteButtonRef = useRef<HTMLButtonElement>(null)
  const menuButtons = useRef(new Map<string, HTMLButtonElement>())
  const pendingFocus = useRef<FocusTarget | null>(null)

  const { phase, tasks, members, filters, selected } = board
  const visible = visibleTasks(tasks, filters)
  const visibleRef = useRef(visible)
  const today = todayString()

  async function fetchAll() {
    const seq = ++startedFetch.current
    const [tasksResult, membersResult] = await Promise.all([api.getTasks(), api.getMembers()])
    if (seq !== startedFetch.current) return
    if (tasksResult.ok && membersResult.ok) {
      appliedFetch.current = seq
      dispatch({ type: 'loaded', tasks: tasksResult.data, members: membersResult.data })
      return
    }
    dispatch({ type: 'loadFailed' })
    setError(null)
    setSuccess(null)
    setDialog(null)
    setOpenMenuId(null)
  }

  const initialized = useRef(false)
  useEffect(() => {
    if (initialized.current) return
    initialized.current = true
    syncUrl(board.filters)
    void fetchAll()
  })

  useEffect(() => {
    visibleRef.current = visible
  })

  useEffect(() => {
    const target = pendingFocus.current
    if (!target || dialog) return
    pendingFocus.current = null
    let element: HTMLButtonElement | null | undefined = addButtonRef.current
    if (target.kind === 'menu') element = menuButtons.current.get(target.id)
    if (target.kind === 'bulkDelete') element = bulkDeleteButtonRef.current
    if (!element?.isConnected || element.disabled) element = addButtonRef.current
    element?.focus()
  })

  useEffect(() => {
    if (!success) return
    const timer = setTimeout(
      () => setSuccess((current) => (current === success ? null : current)),
      success.undoIds ? DELETE_SUCCESS_MS : SUCCESS_MS,
    )
    return () => clearTimeout(timer)
  }, [success])

  function reload() {
    dispatch({ type: 'loadStarted' })
    void fetchAll()
  }

  function changeFilters(next: Partial<Filters>) {
    const nextFilters = { ...filters, ...next }
    dispatch({ type: 'filtersChanged', filters: nextFilters })
    syncUrl(nextFilters)
  }

  function addBusy(ids: string[], delta: 1 | -1) {
    setBusyCounts((prev) => {
      const next = new Map(prev)
      for (const taskId of ids) {
        const count = (next.get(taskId) ?? 0) + delta
        if (count > 0) next.set(taskId, count)
        else next.delete(taskId)
      }
      return next
    })
  }

  function closeDialog(focus: FocusTarget) {
    pendingFocus.current = focus
    setDialog(null)
  }

  async function changeStatus(task: Task, to: Status) {
    const startedAfter = startedFetch.current
    addBusy([task.id], 1)
    const result = await api.changeStatus(task.id, to)
    addBusy([task.id], -1)
    if (result.ok) {
      if (appliedFetch.current <= startedAfter) dispatch({ type: 'tasksSaved', tasks: [result.data] })
    } else if (result.status === 409) {
      setError('状態がほかで変更されています。最新の内容を表示しました。')
      void fetchAll()
    } else if (result.status === 404) {
      setError(ALREADY_DELETED)
      void fetchAll()
    } else {
      setError('状態を変更できませんでした。時間をおいて再度お試しください。')
    }
  }

  async function changeSelectedStatus(to: Status) {
    const selectedTasks = tasks.filter((t) => selected.has(t.id))
    const targets = selectedTasks.filter((t) => canChangeStatus(t.status, to))
    if (targets.length === 0) return
    const skipped = selectedTasks.length - targets.length
    const ids = targets.map((t) => t.id)
    const startedAfter = startedFetch.current
    setBulkBusy(true)
    addBusy(ids, 1)
    const results = await Promise.all(targets.map((t) => api.changeStatus(t.id, to)))
    setBulkBusy(false)
    addBusy(ids, -1)

    const saved: Task[] = []
    const failedIds: string[] = []
    let needsRefetch = false
    results.forEach((result, i) => {
      if (result.ok) {
        saved.push(result.data)
      } else {
        failedIds.push(ids[i])
        if (result.status === 404 || result.status === 409) needsRefetch = true
      }
    })
    if (appliedFetch.current <= startedAfter) dispatch({ type: 'tasksSaved', tasks: saved })
    dispatch({ type: 'selectionChanged', ids: failedIds })
    if (saved.length > 0) {
      const note = skipped > 0 ? `${skipped} 件はその状態に変えられないため、変更していません。` : ''
      setSuccess({ text: `${saved.length} 件の状態を変更しました。${note}` })
    }
    if (failedIds.length > 0) setError(`${failedIds.length} 件の状態を変更できませんでした。`)
    if (needsRefetch) void fetchAll()
  }

  async function addTask(input: TaskInput): Promise<SaveOutcome> {
    const result = await api.createTask(input)
    if (!result.ok) return 'failed'
    dispatch({ type: 'tasksSaved', tasks: [result.data] })
    closeDialog({ kind: 'add' })
    setSuccess({ text: 'タスクを追加しました。' })
    return 'done'
  }

  async function updateTask(task: Task, input: TaskInput): Promise<SaveOutcome> {
    const result = await api.updateTask(task.id, input)
    if (result.ok) {
      dispatch({ type: 'tasksSaved', tasks: [result.data] })
      closeDialog({ kind: 'menu', id: task.id })
      setSuccess({ text: 'タスクを更新しました。' })
      return 'done'
    }
    if (result.status !== 404) return 'failed'
    closeDialog({ kind: 'add' })
    setError(ALREADY_DELETED)
    void fetchAll()
    return 'done'
  }

  async function deleteTask(task: Task): Promise<SaveOutcome> {
    addBusy([task.id], 1)
    const result = await api.deleteTask(task.id)
    addBusy([task.id], -1)
    if (result.ok) {
      const shown = visibleRef.current
      const index = shown.findIndex((t) => t.id === task.id)
      const neighbor = index === -1 ? undefined : (shown[index + 1] ?? shown[index - 1])
      dispatch({ type: 'tasksRemoved', ids: [task.id] })
      closeDialog(neighbor ? { kind: 'menu', id: neighbor.id } : { kind: 'add' })
      setSuccess({ text: 'タスクを削除しました。', undoIds: [task.id] })
      return 'done'
    }
    if (result.status !== 404) return 'failed'
    closeDialog({ kind: 'add' })
    setError(ALREADY_DELETED)
    void fetchAll()
    return 'done'
  }

  async function deleteSelected(ids: string[]): Promise<SaveOutcome> {
    setBulkBusy(true)
    addBusy(ids, 1)
    const results = await Promise.all(ids.map((taskId) => api.deleteTask(taskId)))
    setBulkBusy(false)
    addBusy(ids, -1)

    const deletedIds = ids.filter((_, i) => results[i].ok)
    const failedIds = ids.filter((_, i) => !results[i].ok)
    const needsRefetch = results.some((r) => !r.ok && r.status === 404)
    dispatch({ type: 'tasksRemoved', ids: deletedIds })
    dispatch({ type: 'selectionChanged', ids: failedIds })
    closeDialog({ kind: 'add' })
    if (deletedIds.length > 0) {
      setSuccess({ text: `${deletedIds.length} 件のタスクを削除しました。`, undoIds: deletedIds })
    }
    if (failedIds.length > 0) setError(`${failedIds.length} 件のタスクを削除できませんでした。`)
    if (needsRefetch) void fetchAll()
    return 'done'
  }

  async function undoDelete(ids: string[]) {
    setSuccess(null)
    const results = await Promise.all(ids.map((taskId) => api.restoreTask(taskId)))
    const restored = results.flatMap((r) => (r.ok ? [r.data] : []))
    if (restored.length > 0) dispatch({ type: 'tasksSaved', tasks: restored })
    if (restored.length === results.length) {
      setSuccess({ text: '削除を取り消しました。' })
      return
    }
    setError('削除を取り消せませんでした。')
    void fetchAll()
  }

  function toggleSelected(taskId: string) {
    const next = new Set(selected)
    if (next.has(taskId)) next.delete(taskId)
    else next.add(taskId)
    dispatch({ type: 'selectionChanged', ids: next })
  }

  const allVisibleSelected = visible.length > 0 && visible.every((t) => selected.has(t.id))
  const selectedTasks = visible.filter((t) => selected.has(t.id))

  function toggleAllVisible() {
    dispatch({ type: 'selectionChanged', ids: allVisibleSelected ? [] : visible.map((t) => t.id) })
  }

  function openDialog(next: DialogState) {
    setOpenMenuId(null)
    setDialog(next)
  }

  const modalOpen = dialog !== null
  // Real browsers honor `inert`; these guards keep the background inert where it is not supported.
  const blockWhileModal = modalOpen
    ? (event: SyntheticEvent) => {
        event.preventDefault()
        event.stopPropagation()
      }
    : undefined

  const ids = {
    status: `${id}-status`,
    keyword: `${id}-keyword`,
    sort: `${id}-sort`,
    selectAll: `${id}-select-all`,
  }

  return (
    <div className="app">
      <div
        className="board"
        inert={modalOpen}
        onClickCapture={blockWhileModal}
        onMouseDownCapture={blockWhileModal}
        onChangeCapture={blockWhileModal}
        onKeyDownCapture={blockWhileModal}
      >
        <h1>タスク管理</h1>
        {phase === 'loading' && <p>読み込み中...</p>}
        {phase === 'error' && (
          <div className="load-error">
            <p role="alert">タスクを取得できませんでした。</p>
            <button type="button" onClick={reload}>
              再読み込み
            </button>
          </div>
        )}
        {phase === 'ready' && (
          <>
            <div className="toolbar">
              <button ref={addButtonRef} type="button" className="primary" onClick={() => openDialog({ kind: 'add' })}>
                タスクを追加
              </button>
              <div className="control">
                <label htmlFor={ids.status}>状態</label>
                <select
                  id={ids.status}
                  value={filters.status}
                  onChange={(e) => changeFilters({ status: e.target.value as Filters['status'] })}
                >
                  <option value="all">すべて</option>
                  <option value="todo">未着手</option>
                  <option value="doing">進行中</option>
                  <option value="done">完了</option>
                </select>
              </div>
              <div className="control">
                <label htmlFor={ids.keyword}>キーワード</label>
                <input
                  id={ids.keyword}
                  type="text"
                  value={filters.q}
                  onChange={(e) => changeFilters({ q: e.target.value })}
                />
              </div>
              <div className="control">
                <label htmlFor={ids.sort}>並び順</label>
                <select
                  id={ids.sort}
                  value={filters.sort}
                  onChange={(e) => changeFilters({ sort: e.target.value as SortKey })}
                >
                  <option value="due">期限の早い順</option>
                  <option value="created">作成の新しい順</option>
                  <option value="title">タイトル順</option>
                </select>
              </div>
              <span className="count">{visible.length} 件</span>
            </div>

            <Notices success={success} error={error} onUndo={(undoIds) => void undoDelete(undoIds)} onDismissError={() => setError(null)} />

            {visible.length > 0 && (
              <div className="bulk">
                <div className="select-all">
                  <input
                    id={ids.selectAll}
                    type="checkbox"
                    checked={allVisibleSelected}
                    disabled={bulkBusy}
                    onChange={toggleAllVisible}
                  />
                  <label htmlFor={ids.selectAll}>表示中をすべて選択</label>
                </div>
                {selectedTasks.length > 0 && (
                  <div className="bulk-actions">
                    <span>{selectedTasks.length} 件を選択中</span>
                    {BULK_STATUS_ACTIONS.map((action) => (
                      <button
                        key={action.to}
                        type="button"
                        disabled={bulkBusy || !selectedTasks.some((t) => canChangeStatus(t.status, action.to))}
                        onClick={() => void changeSelectedStatus(action.to)}
                      >
                        {action.label}
                      </button>
                    ))}
                    <button
                      ref={bulkDeleteButtonRef}
                      type="button"
                      className="danger"
                      disabled={bulkBusy}
                      onClick={() => openDialog({ kind: 'bulkDelete', ids: selectedTasks.map((t) => t.id) })}
                    >
                      選択したタスクを削除
                    </button>
                  </div>
                )}
              </div>
            )}

            {tasks.length === 0 && <p className="empty">タスクはまだありません。</p>}
            {tasks.length > 0 && visible.length === 0 && <p className="empty">条件に合うタスクはありません。</p>}
            {visible.length > 0 && (
              <ul className="task-list" aria-label="タスク一覧">
                {visible.map((task) => (
                  <TaskItem
                    key={task.id}
                    task={task}
                    members={members}
                    today={today}
                    selected={selected.has(task.id)}
                    selectionDisabled={bulkBusy}
                    busy={busyCounts.has(task.id)}
                    menuOpen={openMenuId === task.id}
                    onToggleSelected={() => toggleSelected(task.id)}
                    onChangeStatus={(to) => void changeStatus(task, to)}
                    onToggleMenu={() => setOpenMenuId((current) => (current === task.id ? null : task.id))}
                    onCloseMenu={() => setOpenMenuId((current) => (current === task.id ? null : current))}
                    onEdit={() => openDialog({ kind: 'edit', task })}
                    onDelete={() => openDialog({ kind: 'delete', task })}
                    registerMenuButton={(element) => {
                      if (element) menuButtons.current.set(task.id, element)
                      else menuButtons.current.delete(task.id)
                    }}
                  />
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      {dialog?.kind === 'add' && (
        <TaskFormDialog members={members} onCancel={() => closeDialog({ kind: 'add' })} onSave={addTask} />
      )}
      {dialog?.kind === 'edit' && (
        <TaskFormDialog
          task={dialog.task}
          members={members}
          onCancel={() => closeDialog({ kind: 'menu', id: dialog.task.id })}
          onSave={(input) => updateTask(dialog.task, input)}
        />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDeleteDialog
          heading="タスクを削除"
          message={`「${dialog.task.title}」を削除します。`}
          onCancel={() => closeDialog({ kind: 'menu', id: dialog.task.id })}
          onConfirm={() => deleteTask(dialog.task)}
        />
      )}
      {dialog?.kind === 'bulkDelete' && (
        <ConfirmDeleteDialog
          heading="選択したタスクを削除"
          message={`${dialog.ids.length} 件のタスクを削除します。`}
          onCancel={() => closeDialog({ kind: 'bulkDelete' })}
          onConfirm={() => deleteSelected(dialog.ids)}
        />
      )}
    </div>
  )
}

export default App
