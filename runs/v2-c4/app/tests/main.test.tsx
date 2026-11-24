import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { members, task } from './helpers/data'
import { setupServer } from './helpers/server'

describe('エントリーポイント', () => {
  it('#root に画面を描く', async () => {
    setupServer({ tasks: [task({ title: '牛乳を買う' })], members })
    const root = document.createElement('div')
    root.id = 'root'
    document.body.append(root)
    try {
      await import('../src/main')
      expect(await screen.findByText('牛乳を買う')).toBeInTheDocument()
      expect(root).toContainElement(screen.getByRole('heading', { level: 1, name: 'タスク管理' }))
    } finally {
      root.remove()
    }
  })
})
