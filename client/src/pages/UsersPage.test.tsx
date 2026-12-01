import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import { fireEvent, screen, waitFor, waitForElementToBeRemoved, within } from '@testing-library/react'
import axios, { AxiosError, AxiosHeaders, type AxiosResponse } from 'axios'
import { renderWithQueryClient } from '../../test/render.tsx'
import { Role } from 'core/roles'
import { UsersPage } from './UsersPage.tsx'

const users = [
  { id: 'u1', name: 'Ada Admin', email: 'ada@example.com', role: Role.admin, createdAt: '2026-11-01T10:00:00.000Z' },
  { id: 'u2', name: 'Bob Agent', email: 'bob@example.com', role: Role.agent, createdAt: '2026-11-02T10:00:00.000Z' },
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

afterEach(() => {
  ;(axios.get as unknown as { mockRestore?: () => void }).mockRestore?.()
  ;(axios.post as unknown as { mockRestore?: () => void }).mockRestore?.()
  ;(axios.patch as unknown as { mockRestore?: () => void }).mockRestore?.()
  ;(axios.delete as unknown as { mockRestore?: () => void }).mockRestore?.()
})

// The table's own rendering (skeleton rows, cells, badges, empty state) is tested in UsersTable.test.tsx; these
// tests check that the page fetches the list and hands each query state to it.

test('shows the heading, the "New user" button and a loading table while the users load', () => {
  mockGet(() => new Promise(() => {})) // never answers

  renderPage()

  expect(screen.getByRole('heading', { name: 'Users' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'New user' })).toBeInTheDocument()
  const table = screen.getByRole('table')
  expect(table).toHaveAttribute('aria-busy', 'true')
  expect(within(table).getByText('Loading users…')).toBeInTheDocument()
})

test('requests GET /api/users and passes the cancel signal', async () => {
  const get = mockGet(ok({ users }))

  renderPage()

  await screen.findByText('Ada Admin')
  expect(get).toHaveBeenCalledTimes(1)
  expect(get).toHaveBeenCalledWith('/api/users', { signal: expect.any(AbortSignal) })
})

test('shows the loaded users in the table, in server order', async () => {
  mockGet(ok({ users }))

  renderPage()

  await screen.findByText('Ada Admin')
  const table = screen.getByRole('table')
  expect(table).toHaveAttribute('aria-busy', 'false')
  const [, ...rows] = within(table).getAllByRole('row')
  expect(rows.map((row) => within(row).getAllByRole('cell')[0]!.textContent)).toEqual(['Ada Admin', 'Bob Agent'])
})

test('shows the empty table when there are no users', async () => {
  mockGet(ok({ users: [] }))

  renderPage()

  expect(await screen.findByText('No users yet.')).toBeInTheDocument()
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

test('creating a user from the "New user" dialog reloads the list', async () => {
  const carol = { id: 'u3', name: 'Carol Agent', email: 'carol@example.com', role: Role.agent, createdAt: '2026-11-03T10:00:00.000Z' }
  let created = false
  const get = mockGet(() => ok({ users: created ? [...users, carol] : users })())
  const post = spyOn(axios, 'post').mockImplementation((async () => {
    created = true
    return { data: { user: carol }, status: 201 }
  }) as typeof axios.post)

  renderPage()
  await screen.findByText('Ada Admin')
  fireEvent.click(screen.getByRole('button', { name: 'New user' }))
  const dialog = await screen.findByRole('dialog', { name: 'New user' })
  fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Carol Agent' } })
  fireEvent.change(within(dialog).getByLabelText('Email'), { target: { value: 'carol@example.com' } })
  fireEvent.focus(within(dialog).getByLabelText('Password'))
  fireEvent.change(within(dialog).getByLabelText('Password'), { target: { value: 'secret-password' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Create user' }))

  await waitForElementToBeRemoved(() => screen.queryByRole('dialog'))
  expect(await screen.findByText('Carol Agent')).toBeInTheDocument()
  expect(post).toHaveBeenCalledTimes(1)
  expect(get).toHaveBeenCalledTimes(2)
})

describe('"New user" dialog', () => {
  /** Renders the page with an empty user list and opens the dialog with the "New user" button. */
  async function openDialog() {
    mockGet(ok({ users: [] }))
    renderPage()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'New user' }))
    return screen.findByRole('dialog', { name: 'New user' })
  }

  /** Everything a real mouse click fires, in order (Base UI closes on the click, not on pointer-down alone). */
  function clickLikeAUser(element: Element) {
    fireEvent.pointerDown(element, { button: 0, pointerType: 'mouse' })
    fireEvent.mouseDown(element, { button: 0 })
    fireEvent.pointerUp(element, { button: 0, pointerType: 'mouse' })
    fireEvent.mouseUp(element, { button: 0 })
    fireEvent.click(element, { button: 0 })
  }

  /** The dimmed backdrop around the dialog: what a click "outside" the dialog lands on. It has no role or text. */
  const backdrop = () => document.querySelector("[data-slot='dialog-overlay']")!

  test('clicking the button shows the dialog with the form, focused on its first field', async () => {
    const dialog = await openDialog()

    expect(within(dialog).getByLabelText('Name')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Email')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Password')).toBeInTheDocument()
    expect(dialog).toContainElement(document.activeElement as HTMLElement)
  })

  test('pressing Escape hides the dialog', async () => {
    await openDialog()

    // Keyboard events go to the focused element, which is inside the dialog.
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })

    await waitForElementToBeRemoved(() => screen.queryByRole('dialog'))
    expect(screen.getByRole('button', { name: 'New user' })).toBeInTheDocument()
  })

  test('clicking outside the dialog hides it', async () => {
    await openDialog()
    expect(backdrop()).toBeInTheDocument()

    clickLikeAUser(backdrop())

    await waitForElementToBeRemoved(() => screen.queryByRole('dialog'))
    expect(backdrop()).toBeNull()
  })

  test('clicking inside the dialog keeps it open', async () => {
    const dialog = await openDialog()

    clickLikeAUser(within(dialog).getByRole('heading', { name: 'New user' }))
    clickLikeAUser(within(dialog).getByLabelText('Name'))

    // Give a close (and its exit animation) time to happen before checking it didn't.
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(screen.getByRole('dialog', { name: 'New user' })).toBeInTheDocument()
  })
})

test("every row has an edit button that opens the form with that row's user, and saving reloads the list", async () => {
  let renamed = false
  const get = mockGet(() =>
    ok({ users: renamed ? [users[0], { ...users[1], name: 'Robert Agent' }] : users })(),
  )
  const patch = spyOn(axios, 'patch').mockImplementation((async () => {
    renamed = true
    return { data: { user: { ...users[1], name: 'Robert Agent' } }, status: 200 }
  }) as typeof axios.patch)

  renderPage()
  await screen.findByText('Ada Admin')
  expect(screen.getByRole('button', { name: 'Edit Ada Admin' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Edit Bob Agent' }))

  const dialog = await screen.findByRole('dialog', { name: 'Edit user' })
  expect(within(dialog).getByLabelText('Name')).toHaveValue('Bob Agent')
  expect(within(dialog).getByLabelText('Email')).toHaveValue('bob@example.com')
  fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Robert Agent' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }))

  await waitForElementToBeRemoved(() => screen.queryByRole('dialog'))
  expect(await screen.findByText('Robert Agent')).toBeInTheDocument()
  expect(screen.queryByText('Bob Agent')).not.toBeInTheDocument()
  expect(patch).toHaveBeenCalledWith('/api/users/u2', { name: 'Robert Agent', email: 'bob@example.com', password: undefined })
  expect(get).toHaveBeenCalledTimes(2)
})

describe('one dialog for creating and editing', () => {
  test('each row has an icon edit button named after its user', async () => {
    mockGet(ok({ users }))
    renderPage()
    await screen.findByText('Ada Admin')

    for (const user of users) {
      const button = screen.getByRole('button', { name: `Edit ${user.name}` })
      expect(button).toHaveAttribute('title', `Edit ${user.name}`)
      expect(button.querySelector('svg')).toBeInTheDocument()
    }
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  test('switches between editing a user and creating a new one, with fresh values each time', async () => {
    mockGet(ok({ users }))
    renderPage()
    await screen.findByText('Ada Admin')

    const open = async (buttonName: string, title: string) => {
      fireEvent.click(screen.getByRole('button', { name: buttonName }))
      return screen.findByRole('dialog', { name: title })
    }
    const close = async (dialog: HTMLElement) => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
      await waitForElementToBeRemoved(() => screen.queryByRole('dialog'))
    }

    const editBob = await open('Edit Bob Agent', 'Edit user')
    expect(within(editBob).getByLabelText('Name')).toHaveValue('Bob Agent')
    fireEvent.change(within(editBob).getByLabelText('Name'), { target: { value: 'Typed but cancelled' } })
    await close(editBob)

    const create = await open('New user', 'New user')
    expect(within(create).getByLabelText('Name')).toHaveValue('')
    expect(within(create).getByLabelText('Email')).toHaveValue('')
    await close(create)

    const editAda = await open('Edit Ada Admin', 'Edit user')
    expect(within(editAda).getByLabelText('Name')).toHaveValue('Ada Admin')
    expect(within(editAda).getByLabelText('Email')).toHaveValue('ada@example.com')
    await close(editAda)

    const editBobAgain = await open('Edit Bob Agent', 'Edit user')
    expect(within(editBobAgain).getByLabelText('Name')).toHaveValue('Bob Agent')
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
  })

  test('closing returns focus to the button that opened the dialog', async () => {
    mockGet(ok({ users }))
    renderPage()
    await screen.findByText('Ada Admin')
    const editBob = screen.getByRole('button', { name: 'Edit Bob Agent' })
    editBob.focus()

    fireEvent.click(editBob)
    await screen.findByRole('dialog', { name: 'Edit user' })
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })

    await waitForElementToBeRemoved(() => screen.queryByRole('dialog'))
    await waitFor(() => expect(document.activeElement).toBe(editBob))
  })
})

describe('deleting', () => {
  test('agents have a delete button; admins have none', async () => {
    mockGet(ok({ users }))
    renderPage()
    await screen.findByText('Ada Admin')

    const button = screen.getByRole('button', { name: 'Delete Bob Agent' })
    expect(button).toHaveAttribute('title', 'Delete Bob Agent')
    expect(button.querySelector('svg')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete Ada Admin' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit Ada Admin' })).toBeInTheDocument()
  })

  test('confirming removes the user from the list', async () => {
    let deleted = false
    const get = mockGet(() => ok({ users: deleted ? [users[0]] : users })())
    const remove = spyOn(axios, 'delete').mockImplementation((async () => {
      deleted = true
      return { data: '', status: 204 }
    }) as typeof axios.delete)

    renderPage()
    await screen.findByText('Bob Agent')
    fireEvent.click(screen.getByRole('button', { name: 'Delete Bob Agent' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete Bob Agent?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete user' }))

    await waitForElementToBeRemoved(() => screen.queryByRole('alertdialog'))
    // The list may already have reloaded; a plain throw keeps waitFor cheap (no DOM printed on each retry).
    await waitFor(() => {
      if (screen.queryByText('Bob Agent')) throw new Error('Bob Agent is still listed')
    })
    expect(screen.getByText('Ada Admin')).toBeInTheDocument()
    expect(remove).toHaveBeenCalledWith('/api/users/u2')
    expect(get).toHaveBeenCalledTimes(2)
  })

  test('the page shows one dialog at a time, switching between delete and edit', async () => {
    mockGet(ok({ users }))
    renderPage()
    await screen.findByText('Bob Agent')

    fireEvent.click(screen.getByRole('button', { name: 'Delete Bob Agent' }))
    const confirmation = await screen.findByRole('alertdialog', { name: 'Delete Bob Agent?' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Cancel' }))
    await waitForElementToBeRemoved(() => screen.queryByRole('alertdialog'))

    fireEvent.click(screen.getByRole('button', { name: 'Edit Bob Agent' }))
    const form = await screen.findByRole('dialog', { name: 'Edit user' })
    expect(within(form).getByLabelText('Name')).toHaveValue('Bob Agent')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })
})
