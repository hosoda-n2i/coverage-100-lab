import { toDateString } from '../../src/taskUtils'
import type { Member, Task } from '../../src/types'

/** 今日から `days` 日あとのローカルの日付（YYYY-MM-DD） */
export function dayOffset(days: number): string {
  const now = new Date()
  return toDateString(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days))
}

export function defaultMembers(): Member[] {
  return [
    { id: 'm1', name: '山田 太郎', email: 'yamada@example.com' },
    { id: 'm2', name: null, email: 'no-name@example.com' },
    { id: 'm3', name: '佐藤 花子', email: 'sato@example.com' },
  ]
}

let seq = 0

export function makeTask(overrides: Partial<Task> = {}): Task {
  seq += 1
  return {
    id: `t${seq}`,
    title: `タスク${seq}`,
    description: '',
    status: 'todo',
    dueDate: null,
    assigneeId: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

/**
 * 既定のタスク。一覧に出る順（L-5）は
 * 議事録をまとめる → 古い資料を片付ける → 請求書を送る → Release notes を書く → デザインの確認 → 来月の予定を立てる → 備品を注文する
 */
export function defaultTasks(): Task[] {
  return [
    {
      id: '1',
      title: '議事録をまとめる',
      description: '先週の定例の議事録',
      status: 'todo',
      dueDate: dayOffset(-3),
      assigneeId: 'm1',
      createdAt: '2026-01-01T09:00:00.000Z',
    },
    {
      id: '2',
      title: '請求書を送る',
      description: '',
      status: 'doing',
      dueDate: dayOffset(0),
      assigneeId: 'm2',
      createdAt: '2026-01-02T09:00:00.000Z',
    },
    {
      id: '3',
      title: 'デザインの確認',
      description: '新しい画面のデザインを確認する',
      status: 'todo',
      dueDate: dayOffset(5),
      assigneeId: 'm9',
      createdAt: '2026-01-03T09:00:00.000Z',
    },
    {
      id: '4',
      title: '備品を注文する',
      description: '',
      status: 'done',
      dueDate: null,
      assigneeId: null,
      createdAt: '2026-01-04T09:00:00.000Z',
    },
    {
      id: '5',
      title: 'Release notes を書く',
      description: '',
      status: 'doing',
      dueDate: dayOffset(5),
      assigneeId: 'm3',
      createdAt: '2026-01-05T09:00:00.000Z',
    },
    {
      id: '6',
      title: '古い資料を片付ける',
      description: '',
      status: 'done',
      dueDate: dayOffset(-1),
      assigneeId: 'm1',
      createdAt: '2026-01-06T09:00:00.000Z',
    },
    {
      id: '7',
      title: '来月の予定を立てる',
      description: '',
      status: 'todo',
      dueDate: null,
      assigneeId: null,
      createdAt: '2026-01-07T09:00:00.000Z',
    },
  ]
}
