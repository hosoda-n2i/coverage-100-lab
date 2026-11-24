import type { Member, Task } from '../../src/types'

/** テストの「今日」。ローカルの 2026-11-24 の 10 時 */
export const NOW = new Date(2026, 10, 24, 10, 0, 0)

export const members: Member[] = [
  { id: 'm1', name: '山田 太郎', email: 'yamada@example.com' },
  { id: 'm2', name: null, email: 'no-name@example.com' },
  { id: 'm3', name: '佐藤 花子', email: 'sato@example.com' },
]

let seq = 0

export function task(overrides: Partial<Task> = {}): Task {
  seq += 1
  return {
    id: String(seq),
    title: `タスク${seq}`,
    description: '',
    status: 'todo',
    dueDate: null,
    assigneeId: null,
    createdAt: new Date(Date.UTC(2026, 10, 1, 0, 0, seq)).toISOString(),
    ...overrides,
  }
}
