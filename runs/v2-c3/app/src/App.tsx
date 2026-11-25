import { useCallback, useEffect, useId, useReducer, useRef, useState } from 'react'
import { api } from './api'
import ConfirmDialog from './components/ConfirmDialog'
import TaskFormDialog, { type SaveResult } from './components/TaskFormDialog'
import TaskItem from './components/TaskItem'
import { todayString } from './dates'
import { parseFilters, syncUrl } from './query'
import { boardReducer, initBoard } from './state'
import { canChangeStatus, visibleTasks } from './tasks'
import type { Filters, SortKey, Status, StatusFilter, Task, TaskInput } from './types'

type DialogState =
  | { type: 'add' }
  | { type: 'edit'; task: Task }
  | { type: 'delete'; task: Task }
  | { type: 'bulkDelete'; ids: string[] }

/** ダイアログを閉じたあとにフォーカスを移す先（K-2〜K-4） */
type FocusTarget = { kind: 'add' } | { kind: 'menu'; id: string } | { kind: 'bulkDelete' }

interface SuccessNotice {
  text: string
  /** 削除の成功のメッセージで、「元に戻す」で戻すタスク（U-1） */
  undoIds?: string[]
}

const SUCCESS_MS = 3000
const DELETED_MS = 5000

const BULK_STATUS_ACTIONS: { to: Status; label: string }[] = [
  { to: 'todo', label: '選択したタスクを未着手にする' },
  { to: 'doing', label: '選択したタスクを進行中にする' },
  { to: 'done', label: '選択したタスクを完了にする' },
]

const MSG_DELETED_ELSEWHERE = 'このタスクは既に削除されています。'

/** list から ids を 1 つずつ取り除く */
function removeOnce(list: string[], ids: string[]): string[] {
  const rest = [...list]
  for (const id of ids) rest.splice(rest.indexOf(id), 1)
  return rest
}

function App() {
  const [board, dispatch] = useReducer(boardReducer, window.location.search, (search) =>
    initBoard(parseFilters(search)),
  )
  /** 状態の変更の応答を待っているタスクの id（重なれば同じ id が複数入る） */
  const [pending, setPending] = useState<string[]>([])
  const [bulkBusy, setBulkBusy] = useState(false)
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const [success, setSuccess] = useState<SuccessNotice | null>(null)
  const [error, setError] = useState<string | null>(null)

  const controlId = useId()
  const boardRef = useRef(board)
  /** 開いたときの取得を 1 回だけにする（StrictMode で effect が 2 回走っても） */
  const started = useRef(false)
  /** 最後に始めた取得の番号（G-1） */
  const fetchSeq = useRef(0)
  /** 最後に画面に使った取得の番号（G-2） */
  const appliedSeq = useRef(0)
  const menuButtons = useRef(new Map<string, HTMLButtonElement>())
  const addButtonRef = useRef<HTMLButtonElement>(null)
  const bulkDeleteRef = useRef<HTMLButtonElement>(null)
  const focusRequest = useRef<FocusTarget | null>(null)

  useEffect(() => {
    boardRef.current = board
  })

  useEffect(() => {
    syncUrl(board.filters)
  }, [board.filters])

  useEffect(() => {
    const target = focusRequest.current
    if (target === null) return
    focusRequest.current = null
    let el: HTMLElement | null | undefined = addButtonRef.current
    if (target.kind === 'menu') el = menuButtons.current.get(target.id)
    if (target.kind === 'bulkDelete') el = bulkDeleteRef.current
    ;(el ?? addButtonRef.current)!.focus()
  })

  useEffect(() => {
    if (success === null) return
    const timer = setTimeout(() => setSuccess(null), success.undoIds ? DELETED_MS : SUCCESS_MS)
    return () => clearTimeout(timer)
  }, [success])

  const load = useCallback(() => {
    const seq = ++fetchSeq.current
    return Promise.all([api.getTasks(), api.getMembers()]).then(([tasks, members]) => {
      if (seq !== fetchSeq.current) return
      if (!tasks.ok || !members.ok) {
        setSuccess(null)
        setError(null)
        setDialog(null)
        setOpenMenuId(null)
        dispatch({ type: 'loadFailed' })
        return
      }
      appliedSeq.current = seq
      dispatch({ type: 'loaded', tasks: tasks.data, members: members.data })
    })
  }, [])

  useEffect(() => {
    if (started.current) return
    started.current = true
    load()
  }, [load])

  const reload = () => {
    dispatch({ type: 'loading' })
    load()
  }

  const closeDialog = (focus: FocusTarget) => {
    focusRequest.current = focus
    setDialog(null)
  }

  const showSuccess = (text: string, undoIds?: string[]) => setSuccess({ text, undoIds })

  const setFilters = (filters: Partial<Filters>) => dispatch({ type: 'setFilters', filters })

  const registerMenuButton = useCallback((id: string, el: HTMLButtonElement | null) => {
    if (el) menuButtons.current.set(id, el)
    else menuButtons.current.delete(id)
  }, [])

  const toggleMenu = (id: string) => setOpenMenuId((cur) => (cur === id ? null : id))

  // 外のクリックで閉じる処理は、クリックした要素の操作より先に走る（TaskMenu）
  const closeMenu = (id: string, returnFocus: boolean) => {
    setOpenMenuId(null)
    if (returnFocus) menuButtons.current.get(id)!.focus()
  }

  const changeStatus = async (task: Task, to: Status) => {
    const startSeq = fetchSeq.current
    setPending((p) => [...p, task.id])
    const result = await api.changeStatus(task.id, to)
    setPending((p) => removeOnce(p, [task.id]))
    if (result.ok) {
      if (appliedSeq.current <= startSeq) dispatch({ type: 'upsert', tasks: [result.data] })
    } else if (result.status === 409) {
      setError('状態がほかで変更されています。最新の内容を表示しました。')
      load()
    } else if (result.status === 404) {
      setError(MSG_DELETED_ELSEWHERE)
      load()
    } else {
      setError('状態を変更できませんでした。時間をおいて再度お試しください。')
    }
  }

  const selectedTasks = () => {
    const { tasks, selected } = boardRef.current
    return tasks.filter((t) => selected.includes(t.id))
  }

  const bulkChangeStatus = async (to: Status) => {
    const chosen = selectedTasks()
    const targets = chosen.filter((t) => canChangeStatus(t, to))
    const ids = targets.map((t) => t.id)
    const startSeq = fetchSeq.current
    setBulkBusy(true)
    setPending((p) => [...p, ...ids])
    const results = await Promise.all(ids.map((id) => api.changeStatus(id, to)))
    setBulkBusy(false)
    setPending((p) => removeOnce(p, ids))
    const updated = results.flatMap((r) => (r.ok ? [r.data] : []))
    const failedIds = ids.filter((_, i) => !results[i].ok)
    if (appliedSeq.current <= startSeq) dispatch({ type: 'upsert', tasks: updated })
    dispatch({ type: 'setSelected', ids: failedIds })
    if (updated.length > 0) {
      const skipped = chosen.length - targets.length
      showSuccess(
        `${updated.length} 件の状態を変更しました。` +
          (skipped > 0 ? `${skipped} 件はその状態に変えられないため、変更していません。` : ''),
      )
    }
    if (failedIds.length > 0) setError(`${failedIds.length} 件の状態を変更できませんでした。`)
    if (results.some((r) => r.status === 404 || r.status === 409)) load()
  }

  const saveNew = async (input: TaskInput): Promise<SaveResult> => {
    const result = await api.createTask(input)
    if (!result.ok) return 'failed'
    dispatch({ type: 'upsert', tasks: [result.data] })
    showSuccess('タスクを追加しました。')
    closeDialog({ kind: 'add' })
    return 'ok'
  }

  const saveEdit = async (task: Task, input: TaskInput): Promise<SaveResult> => {
    const result = await api.updateTask(task.id, input)
    if (result.ok) {
      dispatch({ type: 'upsert', tasks: [result.data] })
      showSuccess('タスクを更新しました。')
      closeDialog({ kind: 'menu', id: task.id })
      return 'ok'
    }
    if (result.status !== 404) return 'failed'
    setError(MSG_DELETED_ELSEWHERE)
    closeDialog({ kind: 'add' })
    load()
    return 'closed'
  }

  const deleteOne = async (task: Task): Promise<'ok' | 'failed'> => {
    const result = await api.deleteTask(task.id)
    if (result.ok) {
      // K-3：すぐ後ろ、なければすぐ前のタスクのメニューを開くボタンへ
      const list = visibleTasks(boardRef.current.tasks, boardRef.current.filters)
      const index = list.findIndex((t) => t.id === task.id)
      const neighbor = list[index + 1] ?? list[index - 1]
      dispatch({ type: 'remove', ids: [task.id] })
      showSuccess('タスクを削除しました。', [task.id])
      closeDialog(neighbor ? { kind: 'menu', id: neighbor.id } : { kind: 'add' })
      return 'ok'
    }
    if (result.status !== 404) return 'failed'
    setError(MSG_DELETED_ELSEWHERE)
    closeDialog({ kind: 'add' })
    load()
    return 'ok'
  }

  const deleteMany = async (ids: string[]): Promise<'ok'> => {
    setBulkBusy(true)
    setPending((p) => [...p, ...ids])
    const results = await Promise.all(ids.map((id) => api.deleteTask(id)))
    setBulkBusy(false)
    setPending((p) => removeOnce(p, ids))
    const deleted = ids.filter((_, i) => results[i].ok)
    const failed = ids.filter((_, i) => !results[i].ok)
    dispatch({ type: 'remove', ids: deleted })
    dispatch({ type: 'setSelected', ids: failed })
    if (deleted.length > 0) showSuccess(`${deleted.length} 件のタスクを削除しました。`, deleted)
    if (failed.length > 0) setError(`${failed.length} 件のタスクを削除できませんでした。`)
    closeDialog({ kind: 'add' })
    if (results.some((r) => r.status === 404)) load()
    return 'ok'
  }

  const undoDelete = async (ids: string[]) => {
    setSuccess(null)
    const results = await Promise.all(ids.map((id) => api.restoreTask(id)))
    const restored = results.flatMap((r) => (r.ok ? [r.data] : []))
    if (restored.length === ids.length) {
      dispatch({ type: 'upsert', tasks: restored })
      showSuccess('削除を取り消しました。')
    } else {
      setError('削除を取り消せませんでした。')
      load()
    }
  }

  if (board.phase === 'loading') {
    return (
      <main className="app">
        <h1>タスク管理</h1>
        <p>読み込み中...</p>
      </main>
    )
  }

  if (board.phase === 'error') {
    return (
      <main className="app">
        <h1>タスク管理</h1>
        <p role="alert">タスクを取得できませんでした。</p>
        <button type="button" onClick={reload}>
          再読み込み
        </button>
      </main>
    )
  }

  const { tasks, members, filters, selected } = board
  const visible = visibleTasks(tasks, filters)
  const today = todayString()
  const chosen = tasks.filter((t) => selected.includes(t.id))

  return (
    <>
      <main className="app" inert={dialog !== null}>
        <h1>タスク管理</h1>
        <div className="toolbar">
          <button ref={addButtonRef} type="button" onClick={() => setDialog({ type: 'add' })}>
            タスクを追加
          </button>
          <label htmlFor={`${controlId}-status`}>状態</label>
          <select
            id={`${controlId}-status`}
            value={filters.status}
            onChange={(e) => setFilters({ status: e.target.value as StatusFilter })}
          >
            <option value="all">すべて</option>
            <option value="todo">未着手</option>
            <option value="doing">進行中</option>
            <option value="done">完了</option>
          </select>
          <label htmlFor={`${controlId}-keyword`}>キーワード</label>
          <input
            id={`${controlId}-keyword`}
            type="text"
            value={filters.keyword}
            onChange={(e) => setFilters({ keyword: e.target.value })}
          />
          <label htmlFor={`${controlId}-sort`}>並び順</label>
          <select
            id={`${controlId}-sort`}
            value={filters.sort}
            onChange={(e) => setFilters({ sort: e.target.value as SortKey })}
          >
            <option value="due">期限の早い順</option>
            <option value="created">作成の新しい順</option>
            <option value="title">タイトル順</option>
          </select>
          <span className="count">{visible.length} 件</span>
        </div>

        {(success || error) && (
          <div className="notices">
            {success && (
              <div role="status" className="notice notice-success">
                <span>{success.text}</span>
                {success.undoIds && (
                  <button type="button" onClick={() => undoDelete(success.undoIds!)}>
                    元に戻す
                  </button>
                )}
              </div>
            )}
            {error && (
              <div role="alert" className="notice notice-error">
                <span>{error}</span>
                <button type="button" onClick={() => setError(null)}>
                  メッセージを閉じる
                </button>
              </div>
            )}
          </div>
        )}

        {selected.length > 0 && (
          <div className="bulk-actions">
            <span>{selected.length} 件を選択中</span>
            {BULK_STATUS_ACTIONS.map((action) => (
              <button
                key={action.to}
                type="button"
                disabled={bulkBusy || !chosen.some((t) => canChangeStatus(t, action.to))}
                onClick={() => bulkChangeStatus(action.to)}
              >
                {action.label}
              </button>
            ))}
            <button
              ref={bulkDeleteRef}
              type="button"
              disabled={bulkBusy}
              onClick={() => setDialog({ type: 'bulkDelete', ids: [...selected] })}
            >
              選択したタスクを削除
            </button>
          </div>
        )}

        {tasks.length === 0 ? (
          <p>タスクはまだありません。</p>
        ) : visible.length === 0 ? (
          <p>条件に合うタスクはありません。</p>
        ) : (
          <>
            <label className="select-all">
              <input
                type="checkbox"
                checked={selected.length === visible.length}
                disabled={bulkBusy}
                onChange={() => dispatch({ type: 'selectAllVisible', checked: selected.length !== visible.length })}
              />
              表示中をすべて選択
            </label>
            <ul aria-label="タスク一覧" className="task-list">
              {visible.map((task) => (
                <TaskItem
                  key={task.id}
                  task={task}
                  members={members}
                  today={today}
                  selected={selected.includes(task.id)}
                  selectionDisabled={bulkBusy}
                  pending={pending.includes(task.id)}
                  menuOpen={openMenuId === task.id}
                  registerMenuButton={registerMenuButton}
                  onToggleSelect={(id) => dispatch({ type: 'toggleSelect', id })}
                  onChangeStatus={changeStatus}
                  onToggleMenu={toggleMenu}
                  onCloseMenu={closeMenu}
                  onEdit={(t) => {
                    setOpenMenuId(null)
                    setDialog({ type: 'edit', task: t })
                  }}
                  onDelete={(t) => {
                    setOpenMenuId(null)
                    setDialog({ type: 'delete', task: t })
                  }}
                />
              ))}
            </ul>
          </>
        )}
      </main>

      {dialog?.type === 'add' && (
        <TaskFormDialog members={members} onSave={saveNew} onCancel={() => closeDialog({ kind: 'add' })} />
      )}
      {dialog?.type === 'edit' && (
        <TaskFormDialog
          task={dialog.task}
          members={members}
          onSave={(input) => saveEdit(dialog.task, input)}
          onCancel={() => closeDialog({ kind: 'menu', id: dialog.task.id })}
        />
      )}
      {dialog?.type === 'delete' && (
        <ConfirmDialog
          title="タスクを削除"
          message={`「${dialog.task.title}」を削除します。`}
          onConfirm={() => deleteOne(dialog.task)}
          onCancel={() => closeDialog({ kind: 'menu', id: dialog.task.id })}
        />
      )}
      {dialog?.type === 'bulkDelete' && (
        <ConfirmDialog
          title="選択したタスクを削除"
          message={`${dialog.ids.length} 件のタスクを削除します。`}
          onConfirm={() => deleteMany(dialog.ids)}
          onCancel={() => closeDialog({ kind: 'bulkDelete' })}
        />
      )}
    </>
  )
}

export default App
