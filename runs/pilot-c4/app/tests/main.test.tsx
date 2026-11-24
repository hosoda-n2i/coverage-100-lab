import { act, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { startServer } from './helpers/server'

describe('エントリーポイント', () => {
  it('index.html の #root に画面を表示する', async () => {
    startServer()
    document.body.innerHTML = '<div id="root"></div>'
    await act(async () => {
      await import('../src/main')
    })
    const root = document.getElementById('root')!
    expect(await within(root).findByRole('list', { name: 'タスク一覧' })).toBeInTheDocument()
    expect(within(root).getByRole('heading', { level: 1, name: 'タスク管理' })).toBeInTheDocument()
    expect(screen.getByText('7 件')).toBeInTheDocument()
  })
})
