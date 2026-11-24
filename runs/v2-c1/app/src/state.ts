import { visibleTasks } from './tasks'
import type { Filters, Member, Task } from './types'

export interface BoardState {
  phase: 'loading' | 'error' | 'ready'
  tasks: Task[]
  members: Member[]
  filters: Filters
  /** Ids of selected tasks. Always a subset of the visible tasks (B-4). */
  selected: Set<string>
}

export type BoardAction =
  | { type: 'loadStarted' }
  | { type: 'loaded'; tasks: Task[]; members: Member[] }
  | { type: 'loadFailed' }
  | { type: 'filtersChanged'; filters: Filters }
  | { type: 'tasksSaved'; tasks: Task[] }
  | { type: 'tasksRemoved'; ids: string[] }
  | { type: 'selectionChanged'; ids: Iterable<string> }

function upsert(tasks: Task[], saved: Task[]): Task[] {
  const byId = new Map(saved.map((t) => [t.id, t]))
  const next = tasks.map((t) => byId.get(t.id) ?? t)
  const known = new Set(tasks.map((t) => t.id))
  return [...next, ...saved.filter((t) => !known.has(t.id))]
}

function apply(state: BoardState, action: BoardAction): BoardState {
  switch (action.type) {
    case 'loadStarted':
      return { ...state, phase: 'loading' }
    case 'loaded':
      return { ...state, phase: 'ready', tasks: action.tasks, members: action.members }
    case 'loadFailed':
      return { ...state, phase: 'error' }
    case 'filtersChanged':
      return { ...state, filters: action.filters }
    case 'tasksSaved':
      return { ...state, tasks: upsert(state.tasks, action.tasks) }
    case 'tasksRemoved': {
      const ids = new Set(action.ids)
      return { ...state, tasks: state.tasks.filter((t) => !ids.has(t.id)) }
    }
    case 'selectionChanged':
      return { ...state, selected: new Set(action.ids) }
  }
}

/** Drops tasks that are no longer shown from the selection. */
function pruneSelection(state: BoardState): BoardState {
  if (state.selected.size === 0) return state
  const shown = state.phase === 'ready' ? new Set(visibleTasks(state.tasks, state.filters).map((t) => t.id)) : new Set()
  const selected = new Set([...state.selected].filter((id) => shown.has(id)))
  return selected.size === state.selected.size ? state : { ...state, selected }
}

export function boardReducer(state: BoardState, action: BoardAction): BoardState {
  return pruneSelection(apply(state, action))
}

export function initialBoardState(filters: Filters): BoardState {
  return { phase: 'loading', tasks: [], members: [], filters, selected: new Set() }
}
