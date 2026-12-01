// User management (/users, admin only): list, create, edit and delete users through the UI, and the effect on the
// affected user's sign-in and sessions. Happy paths only; access control is in authorization.spec.ts.
import { expect, test, type Page } from '@playwright/test'
import { admin, agent, appOrigin, signInWithApi, signInWithForm } from './helpers/auth.ts'
import { createUserWithApi, newAgentDetails, signInStatus, userRow } from './helpers/users.ts'

/** Signs the admin in and opens the user list. */
async function openUsersPage(page: Page) {
  await signInWithApi(page.request, admin)
  await page.goto('/users')
  await expect(page.getByRole('heading', { name: 'Users' })).toBeVisible()
}

/**
 * The password field is read-only until focused (an autofill workaround in UserFormFields.tsx), and Playwright's
 * fill() waits for an editable field, so click it first, like a user would.
 */
async function fillPassword(page: Page, password: string) {
  const field = page.getByRole('dialog').getByLabel('Password')
  await field.click()
  await field.fill(password)
}

test('an admin sees every user with name, email, role and the right actions', async ({ page }) => {
  await signInWithApi(page.request, admin)
  const createdUser = newAgentDetails()
  await createUserWithApi(page.request, createdUser)

  await page.goto('/')
  await page.getByRole('banner').getByRole('link', { name: 'Users' }).click()
  await expect(page).toHaveURL('/users')
  await expect(page.getByRole('heading', { name: 'Users' })).toBeVisible()

  // The cells in column order: name, email, role badge, created date, actions (icon buttons, no text). The admin's
  // name and role badge are both "Admin", so the row is checked as a whole rather than cell by cell.
  const adminRow = userRow(page, admin.email.toLowerCase())
  await expect(adminRow.getByRole('cell')).toHaveText([admin.name, admin.email.toLowerCase(), 'Admin', /\S/, ''])
  await expect(adminRow.getByRole('button', { name: `Edit ${admin.name}` })).toBeVisible()
  // Admins can't be deleted, so their row has no delete button.
  await expect(adminRow.getByRole('button', { name: /^Delete/ })).toHaveCount(0)

  // The user created just now shows today's date, formatted like the page does (browser locale and time zone).
  const today = await page.evaluate(() => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date()))
  for (const [user, created] of [
    [agent, /\S/],
    [createdUser, today],
  ] as const) {
    const row = userRow(page, user.email.toLowerCase())
    await expect(row.getByRole('cell')).toHaveText([user.name, user.email.toLowerCase(), 'Agent', created, ''])
    await expect(row.getByRole('button', { name: `Edit ${user.name}` })).toBeVisible()
    await expect(row.getByRole('button', { name: `Delete ${user.name}` })).toBeVisible()
  }
})

test('an admin creates an agent who can then sign in', async ({ page, browser }) => {
  const user = newAgentDetails('New Agent')
  await openUsersPage(page)

  await page.getByRole('button', { name: 'New user' }).click()
  const dialog = page.getByRole('dialog', { name: 'New user' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Name').fill(user.name)
  await dialog.getByLabel('Email').fill(user.email)
  await fillPassword(page, user.password)
  await dialog.getByRole('button', { name: 'Create user' }).click()

  await expect(dialog).toBeHidden()
  const row = userRow(page, user.email)
  await expect(row.getByRole('cell', { name: user.name, exact: true })).toBeVisible()
  await expect(row.getByRole('cell', { name: 'Agent', exact: true })).toBeVisible()

  // The new agent signs in through the login form in a separate browser.
  const context = await browser.newContext()
  try {
    const userPage = await context.newPage()
    await signInWithForm(userPage, user)
    // An agent: no Users link.
    await expect(userPage.getByRole('link', { name: 'Users' })).toHaveCount(0)
  } finally {
    await context.close()
  }
})

test('an admin changes a user’s name and email; the password stays the same', async ({ page, playwright }) => {
  await signInWithApi(page.request, admin)
  const user = newAgentDetails('Before')
  await createUserWithApi(page.request, user)
  const changed = { ...user, name: newAgentDetails('After').name, email: newAgentDetails().email }
  await page.goto('/users')

  await userRow(page, user.email).getByRole('button', { name: `Edit ${user.name}` }).click()
  const dialog = page.getByRole('dialog', { name: 'Edit user' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('Name')).toHaveValue(user.name)
  await expect(dialog.getByLabel('Email')).toHaveValue(user.email)
  const password = dialog.getByLabel('Password')
  await expect(password).toHaveValue('')
  await expect(password).toHaveAccessibleDescription('Leave blank to keep the current password.')

  await dialog.getByLabel('Name').fill(changed.name)
  await dialog.getByLabel('Email').fill(changed.email)
  await dialog.getByRole('button', { name: 'Save changes' }).click()

  await expect(dialog).toBeHidden()
  const row = userRow(page, changed.email)
  await expect(row.getByRole('cell', { name: changed.name, exact: true })).toBeVisible()
  await expect(row.getByRole('cell', { name: 'Agent', exact: true })).toBeVisible()
  await expect(userRow(page, user.email)).toHaveCount(0)
  await expect(page.getByRole('cell', { name: user.name, exact: true })).toHaveCount(0)

  // The user signs in with the new email and the unchanged password; the old email no longer exists.
  const userRequest = await playwright.request.newContext({ baseURL: appOrigin })
  try {
    expect(await signInStatus(userRequest, user.email, user.password)).toBe(401)
    expect(await signInStatus(userRequest, changed.email, user.password)).toBe(200)
    const me = await (await userRequest.get('/api/me')).json()
    expect(me.user).toMatchObject({ name: changed.name, email: changed.email })
  } finally {
    await userRequest.dispose()
  }
})

test('an admin changes a user’s password; only the new one works and the user is signed out', async ({
  page,
  playwright,
}) => {
  await signInWithApi(page.request, admin)
  const user = newAgentDetails()
  await createUserWithApi(page.request, user)
  const newPassword = `changed-${crypto.randomUUID()}`
  // The user is signed in elsewhere before the change.
  const userSession = await playwright.request.newContext({ baseURL: appOrigin })
  const fresh = await playwright.request.newContext({ baseURL: appOrigin })
  try {
    expect(await signInStatus(userSession, user.email, user.password)).toBe(200)
    expect((await userSession.get('/api/me')).status()).toBe(200)

    await page.goto('/users')
    await userRow(page, user.email).getByRole('button', { name: `Edit ${user.name}` }).click()
    const dialog = page.getByRole('dialog', { name: 'Edit user' })
    await fillPassword(page, newPassword)
    await dialog.getByRole('button', { name: 'Save changes' }).click()

    await expect(dialog).toBeHidden()
    // Name and email are unchanged.
    await expect(userRow(page, user.email).getByRole('cell', { name: user.name, exact: true })).toBeVisible()

    // The user's existing session has ended; the admin's own session is untouched.
    expect((await userSession.get('/api/me')).status()).toBe(401)
    expect((await page.request.get('/api/me')).status()).toBe(200)

    expect(await signInStatus(fresh, user.email, user.password)).toBe(401)
    expect(await signInStatus(fresh, user.email, newPassword)).toBe(200)
  } finally {
    await userSession.dispose()
    await fresh.dispose()
  }
})

test('an admin deletes a user, who disappears from the list, is signed out and can no longer sign in', async ({
  page,
  playwright,
}) => {
  await signInWithApi(page.request, admin)
  const user = newAgentDetails('Doomed')
  await createUserWithApi(page.request, user)
  const userSession = await playwright.request.newContext({ baseURL: appOrigin })
  try {
    expect(await signInStatus(userSession, user.email, user.password)).toBe(200)

    await page.goto('/users')
    await userRow(page, user.email).getByRole('button', { name: `Delete ${user.name}` }).click()
    const dialog = page.getByRole('alertdialog', { name: `Delete ${user.name}?` })
    await expect(dialog).toBeVisible()
    await expect(dialog).toHaveAccessibleDescription(
      `${user.email} will be signed out, can no longer sign in and disappears from the user list.`,
    )
    await dialog.getByRole('button', { name: 'Delete user' }).click()

    await expect(dialog).toBeHidden()
    await expect(userRow(page, user.email)).toHaveCount(0)
    // Still gone after a reload (deleted on the server, not just hidden), while other users remain.
    await page.reload()
    await expect(userRow(page, admin.email.toLowerCase())).toBeVisible()
    await expect(userRow(page, user.email)).toHaveCount(0)

    // Their existing session has ended and signing in is refused like a wrong password.
    expect((await userSession.get('/api/me')).status()).toBe(401)
    expect(await signInStatus(userSession, user.email, user.password)).toBe(401)
  } finally {
    await userSession.dispose()
  }
})
