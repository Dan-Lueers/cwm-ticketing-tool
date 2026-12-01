import { afterEach, expect, spyOn, test } from 'bun:test'
import { useState } from 'react'
import { fireEvent, screen, waitFor, waitForElementToBeRemoved, within } from '@testing-library/react'
import axios, { AxiosError, AxiosHeaders, type AxiosResponse } from 'axios'
import { renderWithQueryClient } from '../../test/render.tsx'
import { Role } from 'core/roles'
import { DeleteUserDialog } from './DeleteUserDialog.tsx'
import type { UserListItem } from './UsersTable.tsx'

// The delete buttons live on the page (UsersPage.test.tsx); these tests drive the dialog directly.

const bob: UserListItem = { id: 'u2', name: 'Bob Agent', email: 'bob@example.com', role: Role.agent, createdAt: '2026-11-02T10:00:00.000Z' }

/** Stands in for the server: every `axios.delete` call runs `respond` instead of a request. */
function mockDelete(respond: () => Promise<unknown>) {
  return spyOn(axios, 'delete').mockImplementation(respond as typeof axios.delete)
}

const deleted = () => Promise.resolve({ data: '', status: 204 })

/** The error axios rejects with when the server answers with this status and JSON body. */
function httpError(status: number, data: unknown) {
  const response = { status, data, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } }
  return () =>
    Promise.reject(
      new AxiosError(`Request failed with status code ${status}`, 'ERR_BAD_REQUEST', undefined, {}, response as AxiosResponse),
    )
}

afterEach(() => {
  ;(axios.delete as unknown as { mockRestore?: () => void }).mockRestore?.()
})

/** Stands in for the page: owns the dialog's state (open at first) and has a button to open it again. */
function Harness({ user }: { user: UserListItem }) {
  const [open, setOpen] = useState(true)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Reopen
      </button>
      <DeleteUserDialog open={open} user={user} onOpenChange={setOpen} />
    </>
  )
}

/** Renders the confirmation for `user` and returns it. */
async function openDialog(user = bob) {
  const result = renderWithQueryClient(<Harness user={user} />)
  const dialog = await screen.findByRole('alertdialog', { name: `Delete ${user.name}?` })
  return { ...result, dialog }
}

const confirm = (dialog: HTMLElement) => fireEvent.click(within(dialog).getByRole('button', { name: 'Delete user' }))

/** Everything a real mouse click fires, in order. */
function clickLikeAUser(element: Element) {
  fireEvent.pointerDown(element, { button: 0, pointerType: 'mouse' })
  fireEvent.mouseDown(element, { button: 0 })
  fireEvent.pointerUp(element, { button: 0, pointerType: 'mouse' })
  fireEvent.mouseUp(element, { button: 0 })
  fireEvent.click(element, { button: 0 })
}

test('asks for confirmation, naming the user and what deleting does, and sends nothing yet', async () => {
  const remove = mockDelete(deleted)
  const { dialog } = await openDialog()

  expect(dialog).toHaveAccessibleDescription(
    'bob@example.com will be signed out, can no longer sign in and disappears from the user list.',
  )
  expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
  expect(within(dialog).getByRole('button', { name: 'Delete user' })).toBeEnabled()
  expect(remove).not.toHaveBeenCalled()
})

test('Cancel closes it without deleting', async () => {
  const remove = mockDelete(deleted)
  const { dialog } = await openDialog()

  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))

  await waitForElementToBeRemoved(() => screen.queryByRole('alertdialog'))
  expect(remove).not.toHaveBeenCalled()
})

test('Escape closes it without deleting', async () => {
  const remove = mockDelete(deleted)
  await openDialog()

  fireEvent.keyDown(document.activeElement!, { key: 'Escape' })

  await waitForElementToBeRemoved(() => screen.queryByRole('alertdialog'))
  expect(remove).not.toHaveBeenCalled()
})

test("a click outside doesn't close it (a destructive choice needs Cancel or Delete)", async () => {
  mockDelete(deleted)
  await openDialog()
  const backdrop = document.querySelector("[data-slot='alert-dialog-overlay']")!
  expect(backdrop).toBeInTheDocument()

  clickLikeAUser(backdrop)

  await new Promise((resolve) => setTimeout(resolve, 100)) // time for a close, so the check below means something
  expect(screen.getByRole('alertdialog')).toBeInTheDocument()
})

test('confirming deletes the user, closes the dialog and refreshes the user list', async () => {
  const remove = mockDelete(deleted)
  const { dialog, queryClient } = await openDialog()
  const invalidate = spyOn(queryClient, 'invalidateQueries')

  confirm(dialog)

  await waitForElementToBeRemoved(() => screen.queryByRole('alertdialog'))
  expect(remove).toHaveBeenCalledTimes(1)
  expect(remove).toHaveBeenCalledWith('/api/users/u2')
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['users'] })
})

test('encodes the id in the URL', async () => {
  const remove = mockDelete(deleted)
  const { dialog } = await openDialog({ ...bob, id: 'a/b?c' })

  confirm(dialog)

  await waitFor(() => expect(remove).toHaveBeenCalledWith('/api/users/a%2Fb%3Fc'))
})

test('disables the button while deleting, so a double click sends one request', async () => {
  const remove = mockDelete(() => new Promise(() => {})) // never answers
  const { dialog } = await openDialog()

  confirm(dialog)
  fireEvent.click(within(dialog).getByRole('button', { name: /Delete user|Deleting…/ }))

  expect(await within(dialog).findByRole('button', { name: 'Deleting…' })).toBeDisabled()
  expect(remove).toHaveBeenCalledTimes(1)
})

test("keeps the dialog open and shows the server's error (e.g. an admin)", async () => {
  mockDelete(httpError(403, { error: "Admins can't be deleted" }))
  const { dialog } = await openDialog()

  confirm(dialog)

  expect(await within(dialog).findByRole('alert')).toHaveTextContent("Couldn't delete user: Admins can't be deleted")
  expect(within(dialog).getByRole('button', { name: 'Delete user' })).toBeEnabled()
})

test("shows axios's message when the server is unreachable", async () => {
  mockDelete(() => Promise.reject(new AxiosError('Network Error', AxiosError.ERR_NETWORK)))
  const { dialog } = await openDialog()

  confirm(dialog)

  expect(await within(dialog).findByRole('alert')).toHaveTextContent("Couldn't delete user: Network Error")
})

test('reopening after an error starts without the error', async () => {
  mockDelete(httpError(404, { error: 'User not found' }))
  const { dialog } = await openDialog()
  confirm(dialog)
  await within(dialog).findByRole('alert')

  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
  await waitForElementToBeRemoved(() => screen.queryByRole('alertdialog'))
  fireEvent.click(screen.getByRole('button', { name: 'Reopen' }))

  const reopened = await screen.findByRole('alertdialog', { name: 'Delete Bob Agent?' })
  expect(within(reopened).queryByRole('alert')).not.toBeInTheDocument()
})
