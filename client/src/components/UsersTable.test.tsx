import { expect, test } from 'bun:test'
import { render, screen, within } from '@testing-library/react'
import { UsersTable, type UserListItem } from './UsersTable.tsx'

const users: UserListItem[] = [
  { id: 'u1', name: 'Ada Admin', email: 'ada@example.com', role: 'admin', createdAt: '2026-11-01T10:00:00.000Z' },
  { id: 'u2', name: 'Bob Agent', email: 'bob@example.com', role: 'agent', createdAt: '2026-11-02T10:00:00.000Z' },
]

const formatDate = (iso: string) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(iso))

const headers = (table: HTMLElement) => within(table).getAllByRole('columnheader').map((th) => th.textContent)

test('shows skeleton rows under the column headers while loading', () => {
  render(<UsersTable users={undefined} />)

  const table = screen.getByRole('table')
  expect(table).toHaveAttribute('aria-busy', 'true')
  expect(within(table).getByText('Loading users…')).toHaveClass('sr-only')
  expect(headers(table)).toEqual(['Name', 'Email', 'Role', 'Created'])
  expect(within(table).getAllByRole('row')).toHaveLength(1 + 5)
  // Every cell of the 5 placeholder rows holds a skeleton (shadcn's Skeleton renders data-slot="skeleton").
  expect(table.querySelectorAll("tbody [data-slot='skeleton']")).toHaveLength(5 * 4)
})

test('lists every user with name, email, role badge and created date, in the given order', () => {
  render(<UsersTable users={users} />)

  const table = screen.getByRole('table')
  expect(table).toHaveAttribute('aria-busy', 'false')
  expect(screen.queryByText('Loading users…')).not.toBeInTheDocument()
  expect(table.querySelector("[data-slot='skeleton']")).not.toBeInTheDocument()

  const [, ...rows] = within(table).getAllByRole('row')
  expect(rows.map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))).toEqual([
    ['Ada Admin', 'ada@example.com', 'Admin', formatDate(users[0]!.createdAt)],
    ['Bob Agent', 'bob@example.com', 'Agent', formatDate(users[1]!.createdAt)],
  ])
  expect(within(rows[0]!).getByText('Admin')).toHaveAttribute('data-slot', 'badge')
  expect(within(rows[1]!).getByText('Agent')).toHaveAttribute('data-slot', 'badge')
})

test('shows an empty state when there are no users', () => {
  render(<UsersTable users={[]} />)

  const table = screen.getByRole('table')
  expect(table).toHaveAttribute('aria-busy', 'false')
  expect(headers(table)).toEqual(['Name', 'Email', 'Role', 'Created'])
  expect(within(table).getByRole('cell', { name: 'No users yet.' })).toHaveAttribute('colspan', '4')
  expect(within(table).getAllByRole('row')).toHaveLength(2) // header + empty-state row
})
