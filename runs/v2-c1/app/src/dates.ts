function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** Today's date in the browser's local time zone, as `YYYY-MM-DD`. */
export function todayString(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

function toDayNumber(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / 86_400_000
}

/** Calendar days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round(toDayNumber(to) - toDayNumber(from))
}

export function formatDate(date: string): string {
  return date.replaceAll('-', '/')
}
