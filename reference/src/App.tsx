import { useCallback, useEffect, useRef, useState } from 'react'
import { changeTaskStatus, deleteTask, fetchTasksAndMembers, restoreTask } from './api'
import { DeleteDialog } from './DeleteDialog'
import {
  STATUS_LABELS,
  canChangeStatus,
  filterTasks,
  localToday,
  readViewSettings,
  sortTasks,
  writeViewSettings,
} from './logic'
import { TaskFormDialog } from './TaskFormDialog'
import { TaskItem } from './TaskItem'
import type { Member, SortKey, StatusFilter, Task, TaskStatus } from './types'

type Phase = 'loading' | 'error' | 'ready'

type DialogState =
  | { kind: 'add' }
  | { kind: 'edit'; task: Task }
  | { kind: 'delete'; task: Task }
  | { kind: 'bulkDelete'; ids: string[] }
  | null

/** Where the focus goes after the next render (K-2 to K-4). */
type FocusTarget = { kind: 'add' } | { kind: 'menu'; id: string } | { kind: 'bulkDelete' }

interface SuccessMessage {
  text: string
  /** Ids deleted by this message's deletion; the message offers "元に戻す" (U-1). */
  undoIds?: string[]
}

const DELETED_MESSAGE = 'このタスクは既に削除されています。'

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'すべて' },
  { value: 'todo', label: '未着手' },
  { value: 'doing', label: '進行中' },
  { value: 'done', label: '完了' },
]

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'due', label: '期限の早い順' },
  { value: 'created', label: '作成の新しい順' },
  { value: 'title', label: 'タイトル順' },
]

const BULK_STATUS: { to: TaskStatus; label: string }[] = [
  { to: 'todo', label: `選択したタスクを${STATUS_LABELS.todo}にする` },
  { to: 'doing', label: `選択したタスクを${STATUS_LABELS.doing}にする` },
  { to: 'done', label: `選択したタスクを${STATUS_LABELS.done}にする` },
]

function App() {
  const [initialSettings] = useState(() => readViewSettings(window.location.search))
  const [phase, setPhase] = useState<Phase>('loading')
  const [tasks, setTasks] = useState<Task[]>([])
  const [members, setMembers] = useState<Member[]>([])
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(initialSettings.status)
  const [keyword, setKeyword] = useState(initialSettings.keyword)
  const [sort, setSort] = useState<SortKey>(initialSettings.sort)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [bulkBusy, setBulkBusy] = useState(false)
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(new Set())
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)
  const [dialog, setDialog] = useState<DialogState>(null)
  const [success, setSuccess] = useState<SuccessMessage | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Refetches are numbered when they start. Only the latest one is used (G-1), and a status
  // change ignores its response when a later-started refetch has already been used (G-2).
  const fetchStarted = useRef(0)
  const fetchApplied = useRef(0)
  const addButtonRef = useRef<HTMLButtonElement>(null)
  const bulkDeleteRef = useRef<HTMLButtonElement>(null)
  const focusTarget = useRef<FocusTarget | null>(null)

  const load = useCallback(async (initial: boolean) => {
    const seq = ++fetchStarted.current
    if (initial) setPhase('loading')
    try {
      const data = await fetchTasksAndMembers()
      if (seq !== fetchStarted.current) return
      fetchApplied.current = seq
      setTasks(data.tasks)
      setMembers(data.members)
      setPhase('ready')
    } catch {
      if (seq !== fetchStarted.current) return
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

  // The URL query always shows the filter and the sort order (Q-1, Q-4), without new history entries.
  useEffect(() => {
    const search = writeViewSettings(window.location.search, { status: statusFilter, keyword, sort })
    if (search !== window.location.search) {
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${search}${window.location.hash}`)
    }
  }, [statusFilter, keyword, sort])

  useEffect(() => {
    if (!success) return
    const timer = setTimeout(() => setSuccess(null), success.undoIds ? 5000 : 3000)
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
      if (event.key !== 'Escape') return
      setOpenMenuId(null)
      document.querySelector<HTMLElement>(`[data-menu-button="${CSS.escape(openMenuId)}"]`)?.focus()
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [openMenuId])

  const visible = phase === 'ready' ? sortTasks(filterTasks(tasks, statusFilter, keyword), sort) : []
  const visibleKey = visible.map((t) => t.id).join('\n')

  // Only shown tasks can stay selected (B-4).
  useEffect(() => {
    const shown = new Set(visibleKey === '' ? [] : visibleKey.split('\n'))
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelected((prev) => {
      const next = new Set([...prev].filter((id) => shown.has(id)))
      return next.size === prev.size ? prev : next
    })
  }, [visibleKey])

  // Moves the focus once the dialog has closed and the list has been updated.
  useEffect(() => {
    const target = focusTarget.current
    if (!target) return
    focusTarget.current = null
    let el: HTMLElement | null = null
    if (target.kind === 'menu') {
      el = document.querySelector<HTMLElement>(`[data-menu-button="${CSS.escape(target.id)}"]`)
    } else if (target.kind === 'bulkDelete') {
      el = bulkDeleteRef.current
    }
    ;(el ?? addButtonRef.current)?.focus()
  })

  const closeDialog = (focus: FocusTarget) => {
    focusTarget.current = focus
    setDialog(null)
  }

  const replaceTasks = (updated: Task[]) => {
    const byId = new Map(updated.map((t) => [t.id, t]))
    setTasks((prev) => prev.map((t) => byId.get(t.id) ?? t))
  }

  const setPending = (ids: string[], on: boolean) =>
    setPendingIds((prev) => {
      const copy = new Set(prev)
      for (const id of ids) {
        if (on) copy.add(id)
        else copy.delete(id)
      }
      return copy
    })

  const showError = (message: string) => setError(message)

  async function handleChangeStatus(task: Task, next: TaskStatus) {
    setPending([task.id], true)
    const startedAfter = fetchStarted.current
    const result = await changeTaskStatus(task.id, next)
    setPending([task.id], false)
    if (result.ok) {
      if (fetchApplied.current <= startedAfter) replaceTasks([result.value])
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
    closeDialog({ kind: 'add' })
    showError(DELETED_MESSAGE)
    void load(false)
  }

  const selectedTasks = visible.filter((t) => selected.has(t.id))

  async function handleBulkStatus(to: TaskStatus) {
    const targets = selectedTasks.filter((t) => canChangeStatus(t.status, to))
    const skipped = selectedTasks.length - targets.length
    const ids = targets.map((t) => t.id)
    setBulkBusy(true)
    setPending(ids, true)
    const startedAfter = fetchStarted.current
    const results = await Promise.all(targets.map((t) => changeTaskStatus(t.id, to)))
    setPending(ids, false)
    setBulkBusy(false)
    const updated: Task[] = []
    const failedIds: string[] = []
    let refetch = false
    results.forEach((result, i) => {
      if (result.ok) updated.push(result.value)
      else {
        failedIds.push(ids[i])
        if (result.status === 404 || result.status === 409) refetch = true
      }
    })
    if (fetchApplied.current <= startedAfter) replaceTasks(updated)
    setSelected(new Set(failedIds))
    if (updated.length > 0) {
      const rest = skipped > 0 ? `${skipped} 件はその状態に変えられないため、変更していません。` : ''
      setSuccess({ text: `${updated.length} 件の状態を変更しました。${rest}` })
    }
    if (failedIds.length > 0) showError(`${failedIds.length} 件の状態を変更できませんでした。`)
    if (refetch) void load(false)
  }

  async function handleDeleteOne(task: Task): Promise<'failed' | 'done'> {
    const result = await deleteTask(task.id)
    if (result.ok) {
      const at = visible.findIndex((t) => t.id === task.id)
      const neighbour = visible[at + 1] ?? visible[at - 1]
      setTasks((prev) => prev.filter((t) => t.id !== task.id))
      closeDialog(neighbour ? { kind: 'menu', id: neighbour.id } : { kind: 'add' })
      setSuccess({ text: 'タスクを削除しました。', undoIds: [task.id] })
      return 'done'
    }
    if (result.status === 404) {
      handleNotFound()
      return 'done'
    }
    return 'failed'
  }

  async function handleDeleteMany(ids: string[]): Promise<'done'> {
    setBulkBusy(true)
    const results = await Promise.all(ids.map((id) => deleteTask(id)))
    setBulkBusy(false)
    const deleted = ids.filter((_, i) => results[i].ok)
    const failedIds = ids.filter((_, i) => !results[i].ok)
    const refetch = results.some((r) => !r.ok && r.status === 404)
    setTasks((prev) => prev.filter((t) => !deleted.includes(t.id)))
    setSelected(new Set(failedIds))
    closeDialog({ kind: 'add' })
    if (deleted.length > 0) setSuccess({ text: `${deleted.length} 件のタスクを削除しました。`, undoIds: deleted })
    if (failedIds.length > 0) showError(`${failedIds.length} 件のタスクを削除できませんでした。`)
    if (refetch) void load(false)
    return 'done'
  }

  async function handleUndo(ids: string[]) {
    setSuccess(null)
    const results = await Promise.all(ids.map((id) => restoreTask(id)))
    const restored: Task[] = []
    for (const r of results) if (r.ok) restored.push(r.value)
    if (restored.length === ids.length) {
      setTasks((prev) => [...prev.filter((t) => !ids.includes(t.id)), ...restored])
      setSuccess({ text: '削除を取り消しました。' })
    } else {
      showError('削除を取り消せませんでした。')
      void load(false)
    }
  }

  function toggleSelected(id: string) {
    setSelected((prev) => {
      const copy = new Set(prev)
      if (copy.has(id)) copy.delete(id)
      else copy.add(id)
      return copy
    })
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
  const allVisibleSelected = visible.length > 0 && selectedTasks.length === visible.length

  return (
    <main>
      <h1>タスク管理</h1>
      <button ref={addButtonRef} type="button" onClick={() => setDialog({ kind: 'add' })}>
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
        <label htmlFor="sort-order">並び順</label>
        <select id="sort-order" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
          {SORT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <p>{visible.length} 件</p>
      {selectedTasks.length > 0 && (
        <div>
          <p>{selectedTasks.length} 件を選択中</p>
          {BULK_STATUS.map((b) => (
            <button
              key={b.to}
              type="button"
              disabled={bulkBusy || !selectedTasks.some((t) => canChangeStatus(t.status, b.to))}
              onClick={() => void handleBulkStatus(b.to)}
            >
              {b.label}
            </button>
          ))}
          <button
            ref={bulkDeleteRef}
            type="button"
            disabled={bulkBusy}
            onClick={() => setDialog({ kind: 'bulkDelete', ids: selectedTasks.map((t) => t.id) })}
          >
            選択したタスクを削除
          </button>
        </div>
      )}
      {success && (
        <div role="status">
          <p>{success.text}</p>
          {success.undoIds && (
            <button type="button" onClick={() => void handleUndo(success.undoIds ?? [])}>
              元に戻す
            </button>
          )}
        </div>
      )}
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
        <>
          <label>
            <input
              type="checkbox"
              checked={allVisibleSelected}
              disabled={bulkBusy}
              onChange={() =>
                setSelected((prev) => {
                  const copy = new Set(prev)
                  for (const t of visible) {
                    if (allVisibleSelected) copy.delete(t.id)
                    else copy.add(t.id)
                  }
                  return copy
                })
              }
            />
            表示中をすべて選択
          </label>
          <ul aria-label="タスク一覧">
            {visible.map((task) => (
              <TaskItem
                key={task.id}
                task={task}
                members={members}
                today={today}
                pending={pendingIds.has(task.id)}
                selected={selected.has(task.id)}
                selectionLocked={bulkBusy}
                menuOpen={openMenuId === task.id}
                onToggleSelected={toggleSelected}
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
        </>
      )}
      {(dialog?.kind === 'add' || dialog?.kind === 'edit') && (
        <TaskFormDialog
          task={dialog.kind === 'edit' ? dialog.task : null}
          members={members}
          onClose={() => closeDialog(dialog.kind === 'edit' ? { kind: 'menu', id: dialog.task.id } : { kind: 'add' })}
          onSaved={(saved) => {
            if (dialog.kind === 'add') {
              setTasks((prev) => [...prev, saved])
              setSuccess({ text: 'タスクを追加しました。' })
              closeDialog({ kind: 'add' })
            } else {
              replaceTasks([saved])
              setSuccess({ text: 'タスクを更新しました。' })
              closeDialog({ kind: 'menu', id: saved.id })
            }
          }}
          onNotFound={handleNotFound}
        />
      )}
      {dialog?.kind === 'delete' && (
        <DeleteDialog
          heading="タスクを削除"
          body={`「${dialog.task.title}」を削除します。`}
          onClose={() => closeDialog({ kind: 'menu', id: dialog.task.id })}
          onConfirm={() => handleDeleteOne(dialog.task)}
        />
      )}
      {dialog?.kind === 'bulkDelete' && (
        <DeleteDialog
          heading="選択したタスクを削除"
          body={`${dialog.ids.length} 件のタスクを削除します。`}
          onClose={() => closeDialog({ kind: 'bulkDelete' })}
          onConfirm={() => handleDeleteMany(dialog.ids)}
        />
      )}
    </main>
  )
}

export default App
