// Integration test against the real database (DATABASE_URL), through the real Express app and real sessions.
import { afterAll, beforeAll, expect, test } from 'bun:test'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { toNodeHandler } from 'better-auth/node'
import { createApp } from '../app.ts'
import { auth } from '../auth/auth.ts'
import { checkDatabase, prisma } from '../db/prisma.ts'
import { ensureUser } from '../db/seed.ts'
import { Role } from '../generated/prisma/enums.ts'
import { EmailTakenError } from './errors.ts'
import { createUser, listUsers } from './users.ts'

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
  })
  server = app.listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`
})

afterAll(async () => {
  server.close()
  await prisma.user.deleteMany({ where: { email: { in: [adminEmail, agentEmail, newEmail, postedEmail] } } })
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
