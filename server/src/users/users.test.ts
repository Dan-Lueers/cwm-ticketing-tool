// Integration test against the real database (DATABASE_URL), through the real Express app and real sessions.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { toNodeHandler } from 'better-auth/node'
import { createApp } from '../app.ts'
import { auth } from '../auth/auth.ts'
import { checkDatabase, prisma } from '../db/prisma.ts'
import { ensureUser } from '../db/seed.ts'
import { Role } from '../generated/prisma/enums.ts'
import { AdminDeletionError, EmailTakenError, UserNotFoundError } from './errors.ts'
import { createUser, deleteUser, listUsers, updateUser } from './users.ts'

const id = crypto.randomUUID()
const adminEmail = `users-admin-${id}@example.com`
const agentEmail = `users-agent-${id}@example.com`
const newEmail = `users-new-${id}@example.com`
const postedEmail = `users-posted-${id}@example.com`
const password = 'correct horse battery staple'

let server: Server
let baseUrl: string

beforeAll(async () => {
  await ensureUser({ email: adminEmail, password, name: 'Users Test Admin', role: Role.admin })
  await ensureUser({ email: agentEmail, password, name: 'Users Test Agent', role: Role.agent })

  const app = createApp({
    checkDatabase,
    authHandler: toNodeHandler(auth),
    getSession: (headers) => auth.api.getSession({ headers }),
    listUsers,
    createUser,
    updateUser,
    deleteUser,
  })
  server = app.listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`
})

afterAll(async () => {
  server.close()
  // Every user this file creates has an email ending in -<id>@example.com.
  await prisma.user.deleteMany({ where: { email: { endsWith: `-${id}@example.com` } } })
})

async function signInCookie(email: string, userPassword = password) {
  const res = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: userPassword }),
  })
  expect(res.status).toBe(200)
  return res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ')
}

test('listUsers returns only the list fields, sorted by name', async () => {
  const users = await listUsers()
  const ours = users.filter((u) => u.email === adminEmail || u.email === agentEmail)
  expect(ours.map((u) => u.email)).toEqual([adminEmail, agentEmail])
  for (const user of ours) {
    expect(Object.keys(user).sort()).toEqual(['createdAt', 'email', 'id', 'name', 'role'])
  }
  const names = users.map((u) => u.name)
  expect(names).toEqual([...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)))
})

test('an agent gets 403 from GET /api/users', async () => {
  const cookie = await signInCookie(agentEmail)
  const res = await fetch(`${baseUrl}/api/users`, { headers: { cookie } })
  expect(res.status).toBe(403)
  expect(await res.json()).toEqual({ error: 'Forbidden' })
})

test('an admin gets the user list from GET /api/users', async () => {
  const cookie = await signInCookie(adminEmail)
  const res = await fetch(`${baseUrl}/api/users`, { headers: { cookie } })
  expect(res.status).toBe(200)
  const { users } = (await res.json()) as { users: Record<string, unknown>[] }
  expect(users).toContainEqual(expect.objectContaining({ email: agentEmail, name: 'Users Test Agent', role: Role.agent }))
  expect(users).toContainEqual(expect.objectContaining({ email: adminEmail, role: Role.admin }))
})

test('createUser creates an agent who can sign in with the password', async () => {
  const user = await createUser({ name: 'New Agent', email: newEmail, password: 'new-agent-password' })
  expect(user).toEqual({ id: expect.any(String), name: 'New Agent', email: newEmail, role: Role.agent, createdAt: expect.any(Date) })

  const cookie = await signInCookie(newEmail, 'new-agent-password')
  const res = await fetch(`${baseUrl}/api/me`, { headers: { cookie } })
  expect(await res.json()).toEqual({ user: expect.objectContaining({ email: newEmail, role: Role.agent }) })
})

test('createUser refuses an email that is already in use', async () => {
  await expect(createUser({ name: 'Duplicate', email: agentEmail, password: 'whatever-password' })).rejects.toBeInstanceOf(
    EmailTakenError,
  )
  expect(await prisma.user.count({ where: { email: agentEmail } })).toBe(1)
})

test('an admin creates an agent with POST /api/users; a duplicate gets 409', async () => {
  const cookie = await signInCookie(adminEmail)
  const post = () =>
    fetch(`${baseUrl}/api/users`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Posted Agent', email: postedEmail.toUpperCase(), password: 'posted-password' }),
    })

  const res = await post()
  expect(res.status).toBe(201)
  expect(await res.json()).toEqual({ user: expect.objectContaining({ email: postedEmail, role: Role.agent }) })
  await signInCookie(postedEmail, 'posted-password')

  const again = await post()
  expect(again.status).toBe(409)
  expect(await again.json()).toEqual({ error: 'A user with this email already exists' })
})

test('an agent gets 403 from POST /api/users', async () => {
  const cookie = await signInCookie(agentEmail)
  const res = await fetch(`${baseUrl}/api/users`, {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Sneaky', email: `sneaky-${id}@example.com`, password: 'sneaky-password' }),
  })
  expect(res.status).toBe(403)
})

/** Status of a sign-in attempt (200 = signed in, 401 = wrong email or password). */
async function signInStatus(email: string, userPassword: string) {
  const res = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: userPassword }),
  })
  return res.status
}

/** Status of GET /api/me with this cookie (200 while the session is valid, 401 once it's gone). */
async function meStatus(cookie: string) {
  return (await fetch(`${baseUrl}/api/me`, { headers: { cookie } })).status
}

describe('updateUser', () => {
  let n = 0
  /** A fresh agent for one test, with a unique email that afterAll cleans up. */
  async function freshAgent(userPassword = 'old-password') {
    const email = `users-edit${++n}-${id}@example.com`
    const user = await createUser({ name: `Edit Agent ${n}`, email, password: userPassword })
    return { ...user, password: userPassword }
  }

  test('without a password: changes name and email and keeps the password and sessions', async () => {
    const agent = await freshAgent()
    const cookie = await signInCookie(agent.email, agent.password)
    const newAgentEmail = `users-renamed${n}-${id}@example.com`

    const updated = await updateUser(agent.id, { name: 'Renamed Agent', email: newAgentEmail, password: undefined })

    expect(updated).toEqual({ id: agent.id, name: 'Renamed Agent', email: newAgentEmail, role: Role.agent, createdAt: agent.createdAt })
    expect(await signInStatus(newAgentEmail, agent.password)).toBe(200)
    expect(await meStatus(cookie)).toBe(200)
  })

  test('with a password: the new one signs in, the old one no longer does, and sessions are signed out', async () => {
    const agent = await freshAgent()
    const cookie = await signInCookie(agent.email, agent.password)

    await updateUser(agent.id, { name: agent.name, email: agent.email, password: 'brand-new-password' })

    expect(await signInStatus(agent.email, 'old-password')).toBe(401)
    expect(await signInStatus(agent.email, 'brand-new-password')).toBe(200)
    expect(await meStatus(cookie)).toBe(401)
  })

  test('keeps the session in keepSessionId when the password changes', async () => {
    const agent = await freshAgent()
    const kept = await signInCookie(agent.email, agent.password)
    const other = await signInCookie(agent.email, agent.password)
    const keptToken = decodeURIComponent(kept.split('=')[1]!).split('.')[0]!
    const keptSession = await prisma.session.findUniqueOrThrow({ where: { token: keptToken } })

    await updateUser(agent.id, { name: agent.name, email: agent.email, password: 'brand-new-password' }, { keepSessionId: keptSession.id })

    expect(await meStatus(kept)).toBe(200)
    expect(await meStatus(other)).toBe(401)
  })

  test('refuses an email another user has, and changes nothing', async () => {
    const agent = await freshAgent()

    await expect(updateUser(agent.id, { name: 'Should Not Stick', email: adminEmail, password: 'brand-new-password' })).rejects.toBeInstanceOf(
      EmailTakenError,
    )

    expect(await prisma.user.findUniqueOrThrow({ where: { id: agent.id }, select: { name: true, email: true } })).toEqual({
      name: agent.name,
      email: agent.email,
    })
    expect(await signInStatus(agent.email, agent.password)).toBe(200)
  })

  test('throws UserNotFoundError for an unknown id', async () => {
    await expect(
      updateUser('does-not-exist', { name: 'Nobody', email: `users-nobody-${id}@example.com`, password: undefined }),
    ).rejects.toBeInstanceOf(UserNotFoundError)
  })

  test("an admin edits an agent's password with PATCH /api/users/:id; changing their own keeps them signed in", async () => {
    const agent = await freshAgent()
    const agentCookie = await signInCookie(agent.email, agent.password)
    const adminCookie = await signInCookie(adminEmail)
    const patch = (userId: string, body: unknown) =>
      fetch(`${baseUrl}/api/users/${userId}`, {
        method: 'PATCH',
        headers: { cookie: adminCookie, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })

    const res = await patch(agent.id, { name: agent.name, email: agent.email, password: 'set-by-admin' })
    expect(res.status).toBe(200)
    expect(await meStatus(agentCookie)).toBe(401)
    expect(await signInStatus(agent.email, 'set-by-admin')).toBe(200)

    const admin = await prisma.user.findUniqueOrThrow({ where: { email: adminEmail } })
    expect((await patch(admin.id, { name: admin.name, email: adminEmail, password: password })).status).toBe(200)
    expect(await meStatus(adminCookie)).toBe(200)
  })

  test('an agent gets 403 from PATCH /api/users/:id', async () => {
    const agent = await freshAgent()
    const cookie = await signInCookie(agentEmail)
    const res = await fetch(`${baseUrl}/api/users/${agent.id}`, {
      method: 'PATCH',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Hacked', email: agent.email }),
    })
    expect(res.status).toBe(403)
    expect((await prisma.user.findUniqueOrThrow({ where: { id: agent.id } })).name).toBe(agent.name)
  })
})

describe('deleteUser (soft delete)', () => {
  let n = 0
  /** A fresh agent for one test, signed in once, with a unique email that afterAll cleans up. */
  async function signedInAgent() {
    const email = `users-delete${++n}-${id}@example.com`
    const agent = await createUser({ name: `Delete Agent ${n}`, email, password: 'agent-password' })
    const cookie = await signInCookie(email, 'agent-password')
    return { ...agent, cookie }
  }

  test('marks the user deleted and hides them from the list; the row stays', async () => {
    const agent = await signedInAgent()

    await deleteUser(agent.id)

    const row = await prisma.user.findUniqueOrThrow({ where: { id: agent.id } })
    expect(row.deletedAt).toBeInstanceOf(Date)
    expect((await listUsers()).map((u) => u.id)).not.toContain(agent.id)
  })

  test("signs the user out and stops them signing in, even with the right password", async () => {
    const agent = await signedInAgent()

    await deleteUser(agent.id)

    expect(await meStatus(agent.cookie)).toBe(401)
    const res = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: agent.email, password: 'agent-password' }),
    })
    // Same answer as a wrong password, so it doesn't reveal that the account exists.
    expect(res.status).toBe(401)
    expect(await res.json()).toMatchObject({ code: 'INVALID_EMAIL_OR_PASSWORD', message: 'Invalid email or password' })
    expect(await prisma.session.count({ where: { userId: agent.id } })).toBe(0)
  })

  test("refuses to delete an admin and changes nothing", async () => {
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: adminEmail } })
    const cookie = await signInCookie(adminEmail)

    await expect(deleteUser(admin.id)).rejects.toBeInstanceOf(AdminDeletionError)

    expect((await prisma.user.findUniqueOrThrow({ where: { id: admin.id } })).deletedAt).toBeNull()
    expect(await meStatus(cookie)).toBe(200)
  })

  test('an unknown or already deleted user is "not found", for deleting and editing alike', async () => {
    const agent = await signedInAgent()
    await deleteUser(agent.id)
    const deletedAt = (await prisma.user.findUniqueOrThrow({ where: { id: agent.id } })).deletedAt

    await expect(deleteUser(agent.id)).rejects.toBeInstanceOf(UserNotFoundError)
    await expect(deleteUser('does-not-exist')).rejects.toBeInstanceOf(UserNotFoundError)
    await expect(
      updateUser(agent.id, { name: 'Back From The Dead', email: agent.email, password: 'new-password' }),
    ).rejects.toBeInstanceOf(UserNotFoundError)
    // Deleting again didn't move the deletion date, and the failed edit changed nothing.
    expect(await prisma.user.findUniqueOrThrow({ where: { id: agent.id } })).toMatchObject({ deletedAt, name: agent.name })
  })

  test("a deleted user's email stays taken", async () => {
    const agent = await signedInAgent()
    await deleteUser(agent.id)

    await expect(createUser({ name: 'Same Email', email: agent.email, password: 'whatever-password' })).rejects.toBeInstanceOf(
      EmailTakenError,
    )
  })

  test('an admin deletes an agent with DELETE /api/users/:id; an agent gets 403', async () => {
    const agent = await signedInAgent()
    const other = await signedInAgent()
    const remove = (userId: string, cookie: string) =>
      fetch(`${baseUrl}/api/users/${userId}`, { method: 'DELETE', headers: { cookie } })

    expect((await remove(agent.id, await signInCookie(agentEmail))).status).toBe(403)
    expect((await prisma.user.findUniqueOrThrow({ where: { id: agent.id } })).deletedAt).toBeNull()

    const adminCookie = await signInCookie(adminEmail)
    expect((await remove(agent.id, adminCookie)).status).toBe(204)
    expect((await remove(agent.id, adminCookie)).status).toBe(404)
    expect(await meStatus(agent.cookie)).toBe(401)
    expect(await meStatus(other.cookie)).toBe(200) // only the deleted user is signed out

    const admin = await prisma.user.findUniqueOrThrow({ where: { email: adminEmail } })
    const res = await remove(admin.id, adminCookie)
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: "Admins can't be deleted" })
  })
})
