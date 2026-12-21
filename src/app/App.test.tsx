import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'
import { App } from './App'

it('renders the app entry point and five navigation destinations', () => {
  render(
    <MemoryRouter>
      <App />
    </MemoryRouter>,
  )
  expect(screen.getByRole('heading', { name: 'FocusFlow' })).toBeVisible()
  const navigation = within(screen.getByRole('navigation', { name: 'Điều hướng chính' }))
  expect(navigation.getAllByRole('link')).toHaveLength(5)
  expect(navigation.getByRole('link', { name: 'Trang chủ' })).toHaveAttribute(
    'aria-current',
    'page',
  )
})

it('navigates and identifies the current primary route', async () => {
  render(
    <MemoryRouter>
      <App />
    </MemoryRouter>,
  )
  const user = userEvent.setup()
  const navigation = within(screen.getByRole('navigation', { name: 'Điều hướng chính' }))
  for (const name of ['Công việc', 'Tập trung', 'Thống kê', 'Cài đặt']) {
    const link = navigation.getByRole('link', { name })
    await user.click(link)
    expect(await screen.findByRole('heading', { level: 1, name })).toBeVisible()
    expect(link).toHaveAttribute('aria-current', 'page')
  }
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
