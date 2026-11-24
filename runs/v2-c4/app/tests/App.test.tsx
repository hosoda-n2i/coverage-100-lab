import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { task } from './helpers/data'
import { renderApp, titles } from './helpers/render'

describe('App', () => {
  it('見出し「タスク管理」を表示する', async () => {
    await renderApp({ tasks: [task({ id: 'a', title: '牛乳を買う' })] })
    expect(screen.getByRole('heading', { level: 1, name: 'タスク管理' })).toBeInTheDocument()
    expect(titles()).toEqual(['牛乳を買う'])
  })
})
