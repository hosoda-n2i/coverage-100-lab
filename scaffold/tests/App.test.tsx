import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from '../src/App'

describe('App', () => {
  it('見出し「タスク管理」を表示する', () => {
    render(<App />)
    expect(screen.getByRole('heading', { level: 1, name: 'タスク管理' })).toBeInTheDocument()
  })
})
