import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import { useState } from 'react'
import { fireEvent, screen, waitFor, waitForElementToBeRemoved, within } from '@testing-library/react'
import axios, { AxiosError, AxiosHeaders, type AxiosResponse } from 'axios'
import { renderWithQueryClient } from '../../test/render.tsx'
import { Role } from 'core/roles'
import { UserFormDialog } from './UserFormDialog.tsx'
import type { UserListItem } from './UsersTable.tsx'

// The "New user" and edit buttons live on the page (UsersPage.test.tsx); these tests drive the dialog directly.

const created = { id: 'u3', name: 'Carol Agent', email: 'carol@example.com', role: Role.agent, createdAt: '2026-11-03T10:00:00.000Z' }
const bob: UserListItem = { id: 'u2', name: 'Bob Agent', email: 'bob@example.com', role: Role.agent, createdAt: '2026-11-02T10:00:00.000Z' }

/** Stands in for the server: every `axios.post` call runs `respond` instead of a request. */
function mockPost(respond: () => Promise<unknown>) {
  return spyOn(axios, 'post').mockImplementation(respond as typeof axios.post)
}

/** Stands in for the server: every `axios.patch` call runs `respond` instead of a request. */
function mockPatch(respond: () => Promise<unknown>) {
  return spyOn(axios, 'patch').mockImplementation(respond as typeof axios.patch)
}

const saved = () => Promise.resolve({ data: { user: bob }, status: 200 })

/** The error axios rejects with when the server answers with this status and JSON body. */
function httpError(status: number, data: unknown) {
  const response = { status, data, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } }
  return () =>
    Promise.reject(
      new AxiosError(`Request failed with status code ${status}`, 'ERR_BAD_REQUEST', undefined, {}, response as AxiosResponse),
    )
}

afterEach(() => {
  ;(axios.post as unknown as { mockRestore?: () => void }).mockRestore?.()
  ;(axios.patch as unknown as { mockRestore?: () => void }).mockRestore?.()
})

/** Stands in for the page: owns the dialog's state (open at first) and has a button to open it again. */
function Harness({ user }: { user?: UserListItem }) {
  const [open, setOpen] = useState(true)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Reopen
      </button>
      <UserFormDialog open={open} user={user} onOpenChange={setOpen} />
    </>
  )
}

/** Renders the dialog for a new user and returns it. */
async function openCreate() {
  const result = renderWithQueryClient(<Harness />)
  const dialog = await screen.findByRole('dialog', { name: 'New user' })
  return { ...result, dialog }
}

/** Renders the dialog for editing `user` and returns it. */
async function openEdit(user = bob) {
  const result = renderWithQueryClient(<Harness user={user} />)
  const dialog = await screen.findByRole('dialog', { name: 'Edit user' })
  return { ...result, dialog }
}

function fill(dialog: HTMLElement, values: { name?: string; email?: string; password?: string }) {
  if (values.name !== undefined) fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: values.name } })
  if (values.email !== undefined) fireEvent.change(within(dialog).getByLabelText('Email'), { target: { value: values.email } })
  if (values.password !== undefined) {
    const password = within(dialog).getByLabelText('Password')
    fireEvent.focus(password) // read-only until focused (keeps browsers from autofilling)
    fireEvent.change(password, { target: { value: values.password } })
  }
}

const submit = (dialog: HTMLElement) => fireEvent.click(within(dialog).getByRole('button', { name: 'Create user' }))
const save = (dialog: HTMLElement) => fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }))

describe('new user', () => {
  test('starts with an empty form titled "New user"', async () => {
    const { dialog } = await openCreate()

    expect(within(dialog).getByText('Creates an agent who can sign in with this email and password.')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Name')).toHaveValue('')
    expect(within(dialog).getByLabelText('Email')).toHaveAttribute('type', 'email')
    expect(within(dialog).getByLabelText('Password')).toHaveAttribute('type', 'password')
    expect(within(dialog).getByLabelText('Password')).not.toHaveAccessibleDescription()
    expect(within(dialog).getByRole('button', { name: 'Create user' })).toBeInTheDocument()
  })

  test("the password field is read-only until focused, so the browser doesn't fill in a saved login", async () => {
    const { dialog } = await openCreate()
    const password = within(dialog).getByLabelText('Password')
    expect(password).toHaveAttribute('readonly')

    fireEvent.focus(password)
    expect(password).not.toHaveAttribute('readonly')

    // Closing and reopening makes it read-only again.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitForElementToBeRemoved(() => screen.queryByRole('dialog'))
    fireEvent.click(screen.getByRole('button', { name: 'Reopen' }))
    const reopened = await screen.findByRole('dialog', { name: 'New user' })
    expect(within(reopened).getByLabelText('Password')).toHaveAttribute('readonly')
  })

  test('shows a message per invalid field and sends nothing', async () => {
    const post = mockPost(() => Promise.resolve({ data: { user: created }, status: 201 }))
    const { dialog } = await openCreate()

    fill(dialog, { name: '  Al  ', email: 'not-an-email', password: '1234567' })
    submit(dialog)

    expect(await within(dialog).findByText('Name must be at least 3 characters')).toBeInTheDocument()
    expect(within(dialog).getByText('Enter a valid email address')).toBeInTheDocument()
    expect(within(dialog).getByText('Password must be at least 8 characters')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Name')).toHaveAttribute('aria-invalid', 'true')
    expect(within(dialog).getByLabelText('Name')).toHaveAccessibleDescription('Name must be at least 3 characters')
    expect(post).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  test('refuses a password of only spaces', async () => {
    const post = mockPost(() => Promise.resolve({ data: { user: created }, status: 201 }))
    const { dialog } = await openCreate()

    fill(dialog, { name: 'Carol Agent', email: 'carol@example.com', password: ' '.repeat(8) })
    submit(dialog)

    expect(await within(dialog).findByText("Password can't start or end with a space")).toBeInTheDocument()
    expect(post).not.toHaveBeenCalled()
  })

  test('accepts a 3-character name and an 8-character password', async () => {
    const post = mockPost(() => Promise.resolve({ data: { user: created }, status: 201 }))
    const { dialog } = await openCreate()

    fill(dialog, { name: 'Bob', email: 'bob@example.com', password: '12345678' })
    submit(dialog)

    await waitFor(() => expect(post).toHaveBeenCalledTimes(1))
    expect(post).toHaveBeenCalledWith('/api/users', { name: 'Bob', email: 'bob@example.com', password: '12345678' })
  })

  test('creates the user, closes the dialog and refreshes the user list', async () => {
    const post = mockPost(() => Promise.resolve({ data: { user: created }, status: 201 }))
    const { dialog, queryClient } = await openCreate()
    const invalidate = spyOn(queryClient, 'invalidateQueries')

    fill(dialog, { name: ' Carol Agent ', email: 'carol@example.com', password: 'secret-password' })
    submit(dialog)

    await waitForElementToBeRemoved(() => screen.queryByRole('dialog'))
    expect(post).toHaveBeenCalledWith('/api/users', {
      name: 'Carol Agent',
      email: 'carol@example.com',
      password: 'secret-password',
    })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['users'] })
  })

  test("keeps the dialog open and shows the server's error", async () => {
    mockPost(httpError(409, { error: 'A user with this email already exists' }))
    const { dialog } = await openCreate()

    fill(dialog, { name: 'Carol Agent', email: 'carol@example.com', password: 'secret-password' })
    submit(dialog)

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      "Couldn't create user: A user with this email already exists",
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Email')).toHaveValue('carol@example.com')
  })

  test("shows axios's message when the server is unreachable", async () => {
    mockPost(() => Promise.reject(new AxiosError('Network Error', AxiosError.ERR_NETWORK)))
    const { dialog } = await openCreate()

    fill(dialog, { name: 'Carol Agent', email: 'carol@example.com', password: 'secret-password' })
    submit(dialog)

    expect(await within(dialog).findByRole('alert')).toHaveTextContent("Couldn't create user: Network Error")
  })

  test('disables the submit button while the user is being created', async () => {
    mockPost(() => new Promise(() => {})) // never answers
    const { dialog } = await openCreate()

    fill(dialog, { name: 'Carol Agent', email: 'carol@example.com', password: 'secret-password' })
    submit(dialog)

    expect(await within(dialog).findByRole('button', { name: 'Creating…' })).toBeDisabled()
  })

  test('cancel closes the dialog, and reopening starts with an empty form and no error', async () => {
    mockPost(httpError(409, { error: 'A user with this email already exists' }))
    const { dialog } = await openCreate()
    fill(dialog, { name: 'Carol Agent', email: 'carol@example.com', password: 'secret-password' })
    submit(dialog)
    await within(dialog).findByRole('alert')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitForElementToBeRemoved(() => screen.queryByRole('dialog'))

    fireEvent.click(screen.getByRole('button', { name: 'Reopen' }))
    const reopened = await screen.findByRole('dialog', { name: 'New user' })
    expect(within(reopened).getByLabelText('Name')).toHaveValue('')
    expect(within(reopened).getByLabelText('Email')).toHaveValue('')
    expect(within(reopened).getByLabelText('Password')).toHaveValue('')
    expect(within(reopened).queryByRole('alert')).not.toBeInTheDocument()
  })

  describe('form validation', () => {
    /** Each field with the message shown under it, or null when the field has no message. */
    function fieldErrors(dialog: HTMLElement) {
      return Object.fromEntries(
        (['Name', 'Email', 'Password'] as const).map((label) => {
          const input = within(dialog).getByLabelText(label)
          const messageId = input.getAttribute('aria-describedby')
          return [label, messageId ? document.getElementById(messageId)?.textContent : null]
        }),
      )
    }

    test('an empty form shows a message for every field and sends nothing', async () => {
      const post = mockPost(() => Promise.resolve({ data: { user: created }, status: 201 }))
      const { dialog } = await openCreate()

      submit(dialog)

      await within(dialog).findByText('Name must be at least 3 characters')
      expect(fieldErrors(dialog)).toEqual({
        Name: 'Name must be at least 3 characters',
        Email: 'Enter a valid email address',
        Password: 'Password must be at least 8 characters',
      })
      expect(post).not.toHaveBeenCalled()
    })

    test('marks only the invalid fields as invalid and links each to its message', async () => {
      mockPost(() => Promise.resolve({ data: { user: created }, status: 201 }))
      const { dialog } = await openCreate()

      fill(dialog, { name: 'Carol Agent', email: 'not-an-email', password: 'secret-password' })
      submit(dialog)

      expect(await within(dialog).findByLabelText('Email')).toHaveAccessibleDescription('Enter a valid email address')
      expect(within(dialog).getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
      for (const label of ['Name', 'Password']) {
        expect(within(dialog).getByLabelText(label)).toHaveAttribute('aria-invalid', 'false')
        expect(within(dialog).getByLabelText(label)).not.toHaveAttribute('aria-describedby')
      }
    })

    test('rejects a name over 100 and a password over 128 characters', async () => {
      const post = mockPost(() => Promise.resolve({ data: { user: created }, status: 201 }))
      const { dialog } = await openCreate()

      fill(dialog, { name: 'x'.repeat(101), email: 'carol@example.com', password: 'x'.repeat(129) })
      submit(dialog)

      await within(dialog).findByText('Name must be at most 100 characters')
      expect(fieldErrors(dialog)).toEqual({
        Name: 'Name must be at most 100 characters',
        Email: null,
        Password: 'Password must be at most 128 characters',
      })
      expect(post).not.toHaveBeenCalled()
    })

    test('rejects a password with a leading or trailing space', async () => {
      const post = mockPost(() => Promise.resolve({ data: { user: created }, status: 201 }))
      const { dialog } = await openCreate()

      fill(dialog, { name: 'Carol Agent', email: 'carol@example.com', password: ' secret-password' })
      submit(dialog)
      expect(await within(dialog).findByText("Password can't start or end with a space")).toBeInTheDocument()

      fill(dialog, { password: 'secret-password ' })
      submit(dialog)
      expect(await within(dialog).findByText("Password can't start or end with a space")).toBeInTheDocument()
      expect(post).not.toHaveBeenCalled()
    })

    test('a message disappears as soon as the field is corrected', async () => {
      mockPost(() => new Promise(() => {}))
      const { dialog } = await openCreate()
      fill(dialog, { name: 'Al', email: 'carol@example.com', password: 'secret-password' })
      submit(dialog)
      await within(dialog).findByText('Name must be at least 3 characters')

      fill(dialog, { name: 'Ali' })

      await waitForElementToBeRemoved(() => within(dialog).queryByText('Name must be at least 3 characters'))
      expect(within(dialog).getByLabelText('Name')).toHaveAttribute('aria-invalid', 'false')
    })
  })

  describe('submitting', () => {
    const ok = () => Promise.resolve({ data: { user: created }, status: 201 })

    test('sends the email trimmed and lowercased, and the password exactly as typed', async () => {
      const post = mockPost(ok)
      const { dialog } = await openCreate()

      fill(dialog, { name: 'Carol Agent', email: '  Carol@Example.COM ', password: 'correct horse battery' })
      submit(dialog)

      await waitFor(() => expect(post).toHaveBeenCalledTimes(1))
      expect(post).toHaveBeenCalledWith('/api/users', {
        name: 'Carol Agent',
        email: 'carol@example.com',
        password: 'correct horse battery',
      })
    })

    test('pressing Enter in a field submits the form', async () => {
      const post = mockPost(ok)
      const { dialog } = await openCreate()

      fill(dialog, { name: 'Carol Agent', email: 'carol@example.com', password: 'secret-password' })
      // Enter in a text field submits its form (implicit submission); happy-dom doesn't do that for us.
      fireEvent.submit(within(dialog).getByLabelText('Password').closest('form')!)

      await waitForElementToBeRemoved(() => screen.queryByRole('dialog'))
      expect(post).toHaveBeenCalledTimes(1)
    })

    test('a double click sends one request', async () => {
      const post = mockPost(() => new Promise(() => {})) // never answers
      const { dialog } = await openCreate()

      fill(dialog, { name: 'Carol Agent', email: 'carol@example.com', password: 'secret-password' })
      submit(dialog)
      fireEvent.click(within(dialog).getByRole('button', { name: /Create user|Creating…/ }))

      await within(dialog).findByRole('button', { name: 'Creating…' })
      expect(post).toHaveBeenCalledTimes(1)
    })

    test('after a server error, fixing the input and submitting again creates the user', async () => {
      let calls = 0
      const post = mockPost(() =>
        ++calls === 1 ? httpError(409, { error: 'A user with this email already exists' })() : ok(),
      )
      const { dialog } = await openCreate()
      fill(dialog, { name: 'Carol Agent', email: 'carol@example.com', password: 'secret-password' })
      submit(dialog)
      await within(dialog).findByRole('alert')

      fill(dialog, { email: 'carol2@example.com' })
      submit(dialog)

      await waitForElementToBeRemoved(() => screen.queryByRole('dialog'))
      expect(post).toHaveBeenCalledTimes(2)
      expect(post).toHaveBeenLastCalledWith('/api/users', {
        name: 'Carol Agent',
        email: 'carol2@example.com',
        password: 'secret-password',
      })
    })
  })
})

describe('edit user', () => {
  test("shows the form filled in with the user's name and email, and a blank password", async () => {
    const { dialog } = await openEdit()

    expect(within(dialog).getByText("Change Bob Agent's name, email or password.")).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Name')).toHaveValue('Bob Agent')
    expect(within(dialog).getByLabelText('Email')).toHaveValue('bob@example.com')
    const password = within(dialog).getByLabelText('Password')
    expect(password).toHaveValue('')
    expect(password).toHaveAccessibleDescription('Leave blank to keep the current password.')
    expect(password).toHaveAttribute('readonly') // until focused, so the browser doesn't fill in a saved login
  })

  test('without a new password: sends name and email only, closes the dialog and refreshes the list', async () => {
    const patch = mockPatch(saved)
    const { dialog, queryClient } = await openEdit()
    const invalidate = spyOn(queryClient, 'invalidateQueries')

    fill(dialog, { name: ' Bobby Agent ', email: ' Bobby@Example.com ' })
    save(dialog)

    await waitForElementToBeRemoved(() => screen.queryByRole('dialog'))
    expect(patch).toHaveBeenCalledTimes(1)
    expect(patch.mock.calls[0]![0]).toBe('/api/users/u2')
    // No password key at all once sent as JSON: the server keeps the current password.
    expect(JSON.parse(JSON.stringify(patch.mock.calls[0]![1]))).toEqual({ name: 'Bobby Agent', email: 'bobby@example.com' })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['users'] })
  })

  test('with a new password: sends it exactly as typed', async () => {
    const patch = mockPatch(saved)
    const { dialog } = await openEdit()

    fill(dialog, { password: 'a new passphrase' })
    save(dialog)

    await waitForElementToBeRemoved(() => screen.queryByRole('dialog'))
    expect(patch).toHaveBeenCalledWith('/api/users/u2', {
      name: 'Bob Agent',
      email: 'bob@example.com',
      password: 'a new passphrase',
    })
  })

  test('validates like the "New user" form, with a blank password allowed', async () => {
    const patch = mockPatch(saved)
    const { dialog } = await openEdit()

    fill(dialog, { name: 'Al', email: 'not-an-email', password: '1234567' })
    save(dialog)

    expect(await within(dialog).findByText('Name must be at least 3 characters')).toBeInTheDocument()
    expect(within(dialog).getByText('Enter a valid email address')).toBeInTheDocument()
    const password = within(dialog).getByLabelText('Password')
    expect(password).toHaveAttribute('aria-invalid', 'true')
    expect(password).toHaveAccessibleDescription(
      'Leave blank to keep the current password. Password must be at least 8 characters',
    )

    fill(dialog, { password: ' '.repeat(8) })
    save(dialog)
    expect(await within(dialog).findByText("Password can't start or end with a space")).toBeInTheDocument()
    expect(patch).not.toHaveBeenCalled()
  })

  test("keeps the dialog open and shows the server's error", async () => {
    mockPatch(httpError(409, { error: 'A user with this email already exists' }))
    const { dialog } = await openEdit()

    fill(dialog, { email: 'ada@example.com' })
    save(dialog)

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      "Couldn't save changes: A user with this email already exists",
    )
    expect(within(dialog).getByLabelText('Email')).toHaveValue('ada@example.com')
  })

  test('shows "User not found" when the user was deleted meanwhile', async () => {
    mockPatch(httpError(404, { error: 'User not found' }))
    const { dialog } = await openEdit()

    save(dialog)

    expect(await within(dialog).findByRole('alert')).toHaveTextContent("Couldn't save changes: User not found")
  })

  test("shows axios's message when the server is unreachable", async () => {
    mockPatch(() => Promise.reject(new AxiosError('Network Error', AxiosError.ERR_NETWORK)))
    const { dialog } = await openEdit()

    save(dialog)

    expect(await within(dialog).findByRole('alert')).toHaveTextContent("Couldn't save changes: Network Error")
  })

  test('disables the save button while saving, so a double click sends one request', async () => {
    const patch = mockPatch(() => new Promise(() => {})) // never answers
    const { dialog } = await openEdit()

    save(dialog)
    fireEvent.click(within(dialog).getByRole('button', { name: /Save changes|Saving…/ }))

    expect(await within(dialog).findByRole('button', { name: 'Saving…' })).toBeDisabled()
    expect(patch).toHaveBeenCalledTimes(1)
  })

  test("cancelling discards the changes: reopening shows the user's data again, with no error", async () => {
    mockPatch(httpError(409, { error: 'A user with this email already exists' }))
    const { dialog } = await openEdit()
    fill(dialog, { name: 'Changed Name', email: 'ada@example.com', password: 'typed-password' })
    save(dialog)
    await within(dialog).findByRole('alert')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitForElementToBeRemoved(() => screen.queryByRole('dialog'))
    fireEvent.click(screen.getByRole('button', { name: 'Reopen' }))

    const reopened = await screen.findByRole('dialog', { name: 'Edit user' })
    expect(within(reopened).getByLabelText('Name')).toHaveValue('Bob Agent')
    expect(within(reopened).getByLabelText('Email')).toHaveValue('bob@example.com')
    expect(within(reopened).getByLabelText('Password')).toHaveValue('')
    expect(within(reopened).getByLabelText('Password')).toHaveAttribute('readonly')
    expect(within(reopened).queryByRole('alert')).not.toBeInTheDocument()
  })

  test("reopening after the list changed shows the user's new data", async () => {
    const { dialog, rerender } = await openEdit()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitForElementToBeRemoved(() => screen.queryByRole('dialog'))

    rerender(<Harness user={{ ...bob, name: 'Robert Agent', email: 'robert@example.com' }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Reopen' }))

    const reopened = await screen.findByRole('dialog', { name: 'Edit user' })
    await waitFor(() => expect(within(reopened).getByLabelText('Name')).toHaveValue('Robert Agent'))
    expect(within(reopened).getByLabelText('Email')).toHaveValue('robert@example.com')
  })
})
