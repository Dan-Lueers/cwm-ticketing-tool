// Helpers for tests that create users through the user-management API (POST /api/users, admin only).
import { expect, type APIRequestContext, type Page } from '@playwright/test'
import { sameOrigin, type TestUser } from './auth.ts'

/** Details for a new agent, unique per call so tests don't collide in the shared database. */
export function newAgentDetails(label = 'Agent'): TestUser {
  const id = crypto.randomUUID()
  return {
    // Unique names too: row buttons are named after the user ("Edit {name}", "Delete {name}").
    name: `${label} ${id.slice(0, 8)}`,
    email: `agent-${id}@example.com`,
    password: `password-${id}`,
    role: 'agent',
  }
}

/**
 * Creates an agent through `POST /api/users`. `request` must be signed in as an admin (e.g. `page.request` after
 * `signInWithApi(page.request, admin)`). Returns the new user's id.
 */
export async function createUserWithApi(request: APIRequestContext, user: TestUser): Promise<string> {
  const response = await request.post('/api/users', {
    headers: sameOrigin,
    data: { name: user.name, email: user.email, password: user.password },
  })
  expect(response.status(), await response.text()).toBe(201)
  const body: { user: { id: string } } = await response.json()
  return body.user.id
}

/** Status of a sign-in attempt through the API (200 on success, 401 for wrong or refused credentials). */
export async function signInStatus(request: APIRequestContext, email: string, password: string): Promise<number> {
  const response = await request.post('/api/auth/sign-in/email', { headers: sameOrigin, data: { email, password } })
  return response.status()
}

/** The users table's row for `email` on the /users page. */
export function userRow(page: Page, email: string) {
  return page.getByRole('row').filter({ has: page.getByRole('cell', { name: email, exact: true }) })
}
