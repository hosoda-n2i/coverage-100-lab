import type { Filters, SortKey, StatusFilter } from './types'

export const DEFAULT_FILTERS: Filters = { status: 'all', keyword: '', sort: 'due' }

const STATUS_VALUES: readonly string[] = ['todo', 'doing', 'done']
const SORT_VALUES: readonly string[] = ['created', 'title']
const KEYS = ['status', 'q', 'sort'] as const

function decodeKey(segment: string): string {
  const raw = segment.split('=')[0].replace(/\+/g, ' ')
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

/** URL のクエリから「状態」「キーワード」「並び順」を決める（Q-3、Q-4） */
export function parseFilters(search: string): Filters {
  const params = new URLSearchParams(search)
  const status = params.get('status') ?? ''
  const sort = params.get('sort') ?? ''
  return {
    status: STATUS_VALUES.includes(status) ? (status as StatusFilter) : 'all',
    keyword: params.get('q') ?? '',
    sort: SORT_VALUES.includes(sort) ? (sort as SortKey) : 'due',
  }
}

function encodeParam(key: string, value: string): string {
  return new URLSearchParams([[key, value]]).toString()
}

function ownSegments(filters: Filters): Record<(typeof KEYS)[number], string | null> {
  return {
    status: filters.status === 'all' ? null : encodeParam('status', filters.status),
    q: filters.keyword === '' ? null : encodeParam('q', filters.keyword),
    sort: filters.sort === 'due' ? null : encodeParam('sort', filters.sort),
  }
}

/**
 * Q-1 の決まりの形のクエリ（先頭の ? を含む。空なら空文字）を作る。
 * ほかのパラメータは、書き方も位置も変えずに残す。
 */
export function buildSearch(search: string, filters: Filters): string {
  const own = ownSegments(filters)
  const written = new Set<string>()
  const segments: string[] = []
  for (const segment of search.replace(/^\?/, '').split('&')) {
    if (segment === '') continue
    const key = KEYS.find((k) => k === decodeKey(segment))
    if (key === undefined) {
      segments.push(segment)
    } else if (!written.has(key)) {
      written.add(key)
      if (own[key] !== null) segments.push(own[key])
    }
  }
  for (const key of KEYS) {
    if (!written.has(key) && own[key] !== null) segments.push(own[key])
  }
  return segments.length === 0 ? '' : `?${segments.join('&')}`
}

/** URL のクエリを指定に合わせる。履歴の数は増やさない */
export function syncUrl(filters: Filters): void {
  const { search, hash } = window.location
  const next = buildSearch(search, filters)
  if (next !== search) {
    window.history.replaceState(window.history.state, '', `/${next}${hash}`)
  }
}
