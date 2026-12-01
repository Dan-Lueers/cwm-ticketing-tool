import { expect, test } from 'bun:test'
import { render, screen, within } from '@testing-library/react'
import { Role } from 'core/roles'
import { UsersTable, type UserListItem } from './UsersTable.tsx'

const users: UserListItem[] = [
  { id: 'u1', name: 'Ada Admin', email: 'ada@example.com', role: Role.admin, createdAt: '2026-11-01T10:00:00.000Z' },
  { id: 'u2', name: 'Bob Agent', email: 'bob@example.com', role: Role.agent, createdAt: '2026-11-02T10:00:00.000Z' },
]

const formatDate = (iso: string) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(iso))

const headers = (table: HTMLElement) => within(table).getAllByRole('columnheader').map((th) => th.textContent)

/** Stands in for the page's row actions (the edit dialog): one button per user, named after them. */
const actions = (user: UserListItem) => <button type="button">Act on {user.name}</button>

test('shows skeleton rows under the column headers while loading', () => {
  render(<UsersTable users={undefined} actions={actions} />)

  const table = screen.getByRole('table')
  expect(table).toHaveAttribute('aria-busy', 'true')
  expect(within(table).getByText('Loading users…')).toHaveClass('sr-only')
  expect(headers(table)).toEqual(['Name', 'Email', 'Role', 'Created', 'Actions'])
  expect(within(table).getAllByRole('row')).toHaveLength(1 + 5)
  // Every cell of the 5 placeholder rows holds a skeleton (shadcn's Skeleton renders data-slot="skeleton").
  expect(table.querySelectorAll("tbody [data-slot='skeleton']")).toHaveLength(5 * 5)
  expect(within(table).queryByRole('button')).not.toBeInTheDocument()
})

test('lists every user with name, email, role badge and created date, in the given order', () => {
  render(<UsersTable users={users} actions={actions} />)

  const table = screen.getByRole('table')
  expect(table).toHaveAttribute('aria-busy', 'false')
  expect(screen.queryByText('Loading users…')).not.toBeInTheDocument()
  expect(table.querySelector("[data-slot='skeleton']")).not.toBeInTheDocument()

  const [, ...rows] = within(table).getAllByRole('row')
  expect(rows.map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))).toEqual([
    ['Ada Admin', 'ada@example.com', 'Admin', formatDate(users[0]!.createdAt), 'Act on Ada Admin'],
    ['Bob Agent', 'bob@example.com', 'Agent', formatDate(users[1]!.createdAt), 'Act on Bob Agent'],
  ])
  // Each row's actions are for that row's user.
  expect(within(rows[0]!).getByRole('button')).toHaveAccessibleName('Act on Ada Admin')
  expect(within(rows[1]!).getByRole('button')).toHaveAccessibleName('Act on Bob Agent')
  expect(within(rows[0]!).getByText('Admin')).toHaveAttribute('data-slot', 'badge')
  expect(within(rows[1]!).getByText('Agent')).toHaveAttribute('data-slot', 'badge')
})

test('shows an empty state when there are no users', () => {
  render(<UsersTable users={[]} actions={actions} />)

  const table = screen.getByRole('table')
  expect(table).toHaveAttribute('aria-busy', 'false')
  expect(headers(table)).toEqual(['Name', 'Email', 'Role', 'Created', 'Actions'])
  expect(within(table).getByRole('cell', { name: 'No users yet.' })).toHaveAttribute('colspan', '5')
  expect(within(table).getAllByRole('row')).toHaveLength(2) // header + empty-state row
})
