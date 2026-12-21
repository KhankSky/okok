import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'
import { App } from './App'

it('renders the app entry point', () => {
  render(
    <MemoryRouter>
      <App />
    </MemoryRouter>,
  )
  expect(screen.getByRole('heading', { name: 'FocusFlow' })).toBeVisible()
})

it('allows returning from an unknown route', async () => {
  render(
    <MemoryRouter initialEntries={['/unknown']}>
      <App />
    </MemoryRouter>,
  )
  await userEvent.click(screen.getByRole('link', { name: 'Về Trang chủ' }))
  expect(screen.getByRole('heading', { name: 'FocusFlow' })).toBeVisible()
})
