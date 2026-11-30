import { afterEach, expect, spyOn, test } from 'bun:test'
import { screen, within } from '@testing-library/react'
import axios, { AxiosError, AxiosHeaders, type AxiosResponse } from 'axios'
import { renderWithQueryClient } from '../../test/render.tsx'
import { UsersPage } from './UsersPage.tsx'

const users = [
  { id: 'u1', name: 'Ada Admin', email: 'ada@example.com', role: 'admin', createdAt: '2026-11-01T10:00:00.000Z' },
  { id: 'u2', name: 'Bob Agent', email: 'bob@example.com', role: 'agent', createdAt: '2026-11-02T10:00:00.000Z' },
]

/** Stands in for the server: every `axios.get` call runs `respond` instead of a request. */
function mockGet(respond: () => Promise<unknown>) {
  return spyOn(axios, 'get').mockImplementation(respond as typeof axios.get)
}

const ok = (data: unknown) => () => Promise.resolve({ data, status: 200 })

/** The error axios rejects with when the server answers with this status and JSON body. */
function httpError(status: number, data: unknown) {
  const response = { status, data, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } }
  return () =>
    Promise.reject(
      new AxiosError(`Request failed with status code ${status}`, 'ERR_BAD_RESPONSE', undefined, {}, response as AxiosResponse),
    )
}

const renderPage = () => renderWithQueryClient(<UsersPage />)

const formatDate = (iso: string) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(iso))

afterEach(() => {
  ;(axios.get as unknown as { mockRestore?: () => void }).mockRestore?.()
})

test('shows a skeleton table while the users load', () => {
  mockGet(() => new Promise(() => {})) // never answers

  renderPage()

  expect(screen.getByRole('heading', { name: 'Users' })).toBeInTheDocument()
  const table = screen.getByRole('table')
  expect(table).toHaveAttribute('aria-busy', 'true')
  expect(within(table).getByText('Loading users…')).toBeInTheDocument()
  // Column headers stay visible; the body holds placeholder rows, no user data.
  expect(within(table).getAllByRole('columnheader').map((th) => th.textContent)).toEqual([
    'Name',
    'Email',
    'Role',
    'Created',
  ])
  expect(within(table).getAllByRole('row')).toHaveLength(1 + 5)
  // Every cell of the 5 placeholder rows holds a skeleton (shadcn's Skeleton renders data-slot="skeleton").
  expect(table.querySelector("[data-slot='skeleton']")).toBeInTheDocument()
  expect(table.querySelectorAll("tbody [data-slot='skeleton']")).toHaveLength(5 * 4)
  expect(screen.queryByText('ada@example.com')).not.toBeInTheDocument()
})

test('requests GET /api/users and passes the cancel signal', async () => {
  const get = mockGet(ok({ users }))

  renderPage()

  await screen.findByText('Ada Admin')
  expect(get).toHaveBeenCalledTimes(1)
  expect(get).toHaveBeenCalledWith('/api/users', { signal: expect.any(AbortSignal) })
})

test('lists every user with name, email, role badge and created date, in server order', async () => {
  mockGet(ok({ users }))

  renderPage()

  await screen.findByText('Ada Admin')
  const table = screen.getByRole('table')
  expect(table).toHaveAttribute('aria-busy', 'false')
  expect(screen.queryByText('Loading users…')).not.toBeInTheDocument()
  expect(document.querySelector("[data-slot='skeleton']")).not.toBeInTheDocument()

  const [, ...rows] = within(table).getAllByRole('row')
  expect(rows.map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))).toEqual([
    ['Ada Admin', 'ada@example.com', 'Admin', formatDate(users[0]!.createdAt)],
    ['Bob Agent', 'bob@example.com', 'Agent', formatDate(users[1]!.createdAt)],
  ])
  expect(within(rows[0]!).getByText('Admin')).toHaveAttribute('data-slot', 'badge')
  expect(within(rows[1]!).getByText('Agent')).toHaveAttribute('data-slot', 'badge')
})

test('shows an empty state when there are no users', async () => {
  mockGet(ok({ users: [] }))

  renderPage()

  expect(await screen.findByText('No users yet.')).toBeInTheDocument()
  expect(screen.getAllByRole('row')).toHaveLength(2) // header + empty-state row
})

test("shows the server's error message and doesn't retry a 403", async () => {
  const get = mockGet(httpError(403, { error: 'Forbidden' }))

  renderPage()

  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load users: Forbidden")
  expect(screen.queryByRole('table')).not.toBeInTheDocument()
  expect(get).toHaveBeenCalledTimes(1)
})

test("shows axios's message when the server is unreachable", async () => {
  mockGet(() => Promise.reject(new AxiosError('Network Error', AxiosError.ERR_NETWORK)))

  renderPage()

  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load users: Network Error")
})

test('retries a server error and shows the list once it succeeds', async () => {
  let calls = 0
  const get = mockGet(() => (++calls === 1 ? httpError(500, { error: 'Internal server error' })() : ok({ users })()))

  renderPage()

  expect(await screen.findByText('Bob Agent')).toBeInTheDocument()
  expect(get).toHaveBeenCalledTimes(2)
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})
