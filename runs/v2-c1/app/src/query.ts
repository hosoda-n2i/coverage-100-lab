import type { Filters, SortKey, Status } from './types'

const STATUS_VALUES: readonly string[] = ['todo', 'doing', 'done']
const SORT_PARAMS: Record<string, SortKey> = { created: 'created', title: 'title' }

export const DEFAULT_FILTERS: Filters = { status: 'all', q: '', sort: 'due' }

export function parseFilters(search: string): Filters {
  const params = new URLSearchParams(search)
  const status = params.get('status')
  const sort = params.get('sort')
  return {
    status: status !== null && STATUS_VALUES.includes(status) ? (status as Status) : 'all',
    q: params.get('q') ?? '',
    sort: (sort !== null && Object.hasOwn(SORT_PARAMS, sort) ? SORT_PARAMS[sort] : 'due'),
  }
}

function filterParams(filters: Filters): [string, string | null][] {
  return [
    ['status', filters.status === 'all' ? null : filters.status],
    ['q', filters.q === '' ? null : filters.q],
    ['sort', filters.sort === 'due' ? null : filters.sort],
  ]
}

/**
 * Returns the query string for `filters`, keeping every other parameter of `search` as it is.
 * Returns `null` when `search` already has the canonical form.
 */
export function buildSearch(search: string, filters: Filters): string | null {
  const params = new URLSearchParams(search)
  let changed = false
  for (const [key, value] of filterParams(filters)) {
    const current = params.getAll(key)
    const expected = value === null ? [] : [value]
    if (current.length === expected.length && current.every((v, i) => v === expected[i])) continue
    changed = true
    if (value === null) params.delete(key)
    else params.set(key, value)
  }
  if (!changed) return null
  const query = params.toString()
  return query === '' ? '' : `?${query}`
}

/** Writes `filters` to the URL without adding a history entry. */
export function syncUrl(filters: Filters): void {
  const { pathname, search, hash } = window.location
  const next = buildSearch(search, filters)
  if (next === null) return
  window.history.replaceState(window.history.state, '', `${pathname}${next}${hash}`)
}
