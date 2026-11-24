import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { makeTask, setup } from './helpers'

describe('App', () => {
  it('見出し「タスク管理」と一覧を表示する', async () => {
    await setup({ tasks: [makeTask({ title: '牛乳を買う' })] })
    expect(screen.getByRole('heading', { level: 1, name: 'タスク管理' })).toBeInTheDocument()
    expect(screen.getByText('牛乳を買う')).toBeInTheDocument()
    expect(screen.getByText('1 件')).toBeInTheDocument()
  })
})
