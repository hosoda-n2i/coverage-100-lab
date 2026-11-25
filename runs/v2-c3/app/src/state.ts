import { visibleTasks } from './tasks'
import type { Filters, Member, Task } from './types'

export interface BoardState {
  phase: 'loading' | 'error' | 'ready'
  tasks: Task[]
  members: Member[]
  filters: Filters
  /** 選んでいるタスクの id。表示中のタスクだけを持つ（B-4） */
  selected: string[]
}

export type BoardAction =
  | { type: 'loading' }
  | { type: 'loadFailed' }
  | { type: 'loaded'; tasks: Task[]; members: Member[] }
  | { type: 'setFilters'; filters: Partial<Filters> }
  | { type: 'upsert'; tasks: Task[] }
  | { type: 'remove'; ids: string[] }
  | { type: 'toggleSelect'; id: string }
  | { type: 'selectAllVisible'; checked: boolean }
  | { type: 'setSelected'; ids: string[] }

export function initBoard(filters: Filters): BoardState {
  return { phase: 'loading', tasks: [], members: [], filters, selected: [] }
}

/** 表示されなくなったタスクを選択から外す */
function pruneSelection(state: BoardState): BoardState {
  const visible = new Set(visibleTasks(state.tasks, state.filters).map((t) => t.id))
  const selected = state.selected.filter((id) => visible.has(id))
  return selected.length === state.selected.length ? state : { ...state, selected }
}

function reduce(state: BoardState, action: BoardAction): BoardState {
  switch (action.type) {
    case 'loading':
      return { ...state, phase: 'loading' }
    case 'loadFailed':
      return { ...state, phase: 'error', selected: [] }
    case 'loaded':
      return { ...state, phase: 'ready', tasks: action.tasks, members: action.members }
    case 'setFilters':
      return { ...state, filters: { ...state.filters, ...action.filters } }
    case 'upsert': {
      const byId = new Map(action.tasks.map((t) => [t.id, t]))
      const tasks = state.tasks.map((t) => byId.get(t.id) ?? t)
      const known = new Set(state.tasks.map((t) => t.id))
      return { ...state, tasks: [...tasks, ...action.tasks.filter((t) => !known.has(t.id))] }
    }
    case 'remove':
      return { ...state, tasks: state.tasks.filter((t) => !action.ids.includes(t.id)) }
    case 'toggleSelect':
      return {
        ...state,
        selected: state.selected.includes(action.id)
          ? state.selected.filter((id) => id !== action.id)
          : [...state.selected, action.id],
      }
    case 'selectAllVisible':
      return {
        ...state,
        selected: action.checked ? visibleTasks(state.tasks, state.filters).map((t) => t.id) : [],
      }
    case 'setSelected':
      return { ...state, selected: action.ids }
  }
}

export function boardReducer(state: BoardState, action: BoardAction): BoardState {
  return pruneSelection(reduce(state, action))
}
