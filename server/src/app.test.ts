import { afterEach, expect, test } from 'bun:test'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createApp, type AppDependencies } from './app.ts'
import type { Session } from './auth/auth.ts'
import { Role } from './generated/prisma/enums.ts'

let server: Server | undefined

/** A fake `getSession` that signs every request in as a user with this role. */
function signedInAs(role: Role): AppDependencies['getSession'] {
  return async () => ({ user: { id: 'u1', name: 'Test', email: 't@example.com', role }, session: {} }) as Session
}

const sampleUsers = [
  { id: 'u1', name: 'Ada Admin', email: 'ada@example.com', role: Role.admin, createdAt: new Date('2026-11-01T10:00:00Z') },
  { id: 'u2', name: 'Bob Agent', email: 'bob@example.com', role: Role.agent, createdAt: new Date('2026-11-02T10:00:00Z') },
]

async function start(deps: Partial<AppDependencies> = {}) {
  const app = createApp({
    checkDatabase: async () => {},
    authHandler: (_req, res) => {
      res.json({ stub: 'auth' })
    },
    getSession: async () => null,
    listUsers: async () => sampleUsers,
    ...deps,
  })
  server = app.listen(0)
  await new Promise<void>((resolve) => server!.once('listening', resolve))
  const { port } = server.address() as AddressInfo
  return `http://localhost:${port}`
}

afterEach(() => {
  server?.close()
  server = undefined
})

test('GET /api/health returns ok when the database is reachable', async () => {
  const baseUrl = await start()
  const res = await fetch(`${baseUrl}/api/health`)
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({ status: 'ok', database: 'ok' })
})

test('GET /api/health returns 503 when the database is unreachable', async () => {
  const baseUrl = await start({
    checkDatabase: async () => {
      throw new Error('connection refused')
    },
  })
  const res = await fetch(`${baseUrl}/api/health`)
  expect(res.status).toBe(503)
  expect(await res.json()).toEqual({ status: 'error', database: 'unreachable' })
})

test('unknown API route returns JSON 404', async () => {
  const baseUrl = await start()
  const res = await fetch(`${baseUrl}/api/does-not-exist`)
  expect(res.status).toBe(404)
  expect(await res.json()).toEqual({ error: 'Not found' })
})

test('requests under /api/auth go to the auth handler', async () => {
  const baseUrl = await start()
  const res = await fetch(`${baseUrl}/api/auth/sign-in/email`, { method: 'POST' })
  expect(await res.json()).toEqual({ stub: 'auth' })
})

test('GET /api/me returns 401 without a session', async () => {
  const baseUrl = await start()
  const res = await fetch(`${baseUrl}/api/me`)
  expect(res.status).toBe(401)
  expect(await res.json()).toEqual({ error: 'Unauthorized' })
})

test('GET /api/users returns 401 without a session', async () => {
  let listed = false
  const baseUrl = await start({
    listUsers: async () => {
      listed = true
      return sampleUsers
    },
  })
  const res = await fetch(`${baseUrl}/api/users`)
  expect(res.status).toBe(401)
  expect(await res.json()).toEqual({ error: 'Unauthorized' })
  expect(listed).toBe(false)
})

test('GET /api/users returns 403 for agents', async () => {
  let listed = false
  const baseUrl = await start({
    getSession: signedInAs(Role.agent),
    listUsers: async () => {
      listed = true
      return sampleUsers
    },
  })
  const res = await fetch(`${baseUrl}/api/users`)
  expect(res.status).toBe(403)
  expect(await res.json()).toEqual({ error: 'Forbidden' })
  expect(listed).toBe(false)
})

test('GET /api/users returns the users for admins', async () => {
  const baseUrl = await start({ getSession: signedInAs(Role.admin) })
  const res = await fetch(`${baseUrl}/api/users`)
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({
    users: sampleUsers.map((u) => ({ ...u, createdAt: u.createdAt.toISOString() })),
  })
})

test('GET /api/users returns JSON 500 when listing fails', async () => {
  const baseUrl = await start({
    getSession: signedInAs(Role.admin),
    listUsers: async () => {
      throw new Error('database down')
    },
  })
  const res = await fetch(`${baseUrl}/api/users`)
  expect(res.status).toBe(500)
  expect(await res.json()).toEqual({ error: 'Internal server error' })
})
