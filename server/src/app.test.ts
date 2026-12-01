import { afterEach, describe, expect, test } from 'bun:test'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createApp, type AppDependencies } from './app.ts'
import type { Session } from './auth/auth.ts'
import { Role } from './generated/prisma/enums.ts'
import { AdminDeletionError, EmailTakenError, UserNotFoundError } from './users/errors.ts'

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
    createUser: async () => {
      throw new Error('createUser not stubbed')
    },
    updateUser: async () => {
      throw new Error('updateUser not stubbed')
    },
    deleteUser: async () => {
      throw new Error('deleteUser not stubbed')
    },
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

const validInput = { name: 'Carol Agent', email: 'carol@example.com', password: 'secret-password' }

/** POSTs `body` as JSON to /api/users. */
function postUser(baseUrl: string, body: unknown) {
  return fetch(`${baseUrl}/api/users`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

/** A fake `createUser` that records its input and returns the new user. */
function recordingCreateUser() {
  const calls: unknown[] = []
  const createUser: AppDependencies['createUser'] = async (input) => {
    calls.push(input)
    return { id: 'u3', name: input.name, email: input.email, role: Role.agent, createdAt: new Date('2026-11-03T10:00:00Z') }
  }
  return { calls, createUser }
}

test('POST /api/users returns 401 without a session', async () => {
  const { calls, createUser } = recordingCreateUser()
  const baseUrl = await start({ createUser })
  const res = await postUser(baseUrl, validInput)
  expect(res.status).toBe(401)
  expect(calls).toHaveLength(0)
})

test('POST /api/users returns 403 for agents', async () => {
  const { calls, createUser } = recordingCreateUser()
  const baseUrl = await start({ getSession: signedInAs(Role.agent), createUser })
  const res = await postUser(baseUrl, validInput)
  expect(res.status).toBe(403)
  expect(await res.json()).toEqual({ error: 'Forbidden' })
  expect(calls).toHaveLength(0)
})

test('POST /api/users creates the user for admins (trimmed name, lowercased email) and returns 201', async () => {
  const { calls, createUser } = recordingCreateUser()
  const baseUrl = await start({ getSession: signedInAs(Role.admin), createUser })
  const res = await postUser(baseUrl, { ...validInput, name: '  Carol Agent ', email: ' Carol@Example.com ' })
  expect(res.status).toBe(201)
  expect(await res.json()).toEqual({
    user: { id: 'u3', name: 'Carol Agent', email: 'carol@example.com', role: 'agent', createdAt: '2026-11-03T10:00:00.000Z' },
  })
  expect(calls).toEqual([validInput])
})

test('POST /api/users ignores a role in the body', async () => {
  const { calls, createUser } = recordingCreateUser()
  const baseUrl = await start({ getSession: signedInAs(Role.admin), createUser })
  const res = await postUser(baseUrl, { ...validInput, role: 'admin' })
  expect(res.status).toBe(201)
  expect(calls).toEqual([validInput])
})

for (const [field, value, message] of [
  ['name', 'Al', 'Name must be at least 3 characters'],
  ['name', '   Al   ', 'Name must be at least 3 characters'],
  ['email', 'not-an-email', 'Enter a valid email address'],
  ['password', '1234567', 'Password must be at least 8 characters'],
  ['password', 'x'.repeat(129), 'Password must be at most 128 characters'],
  ['password', ' '.repeat(8), "Password can't start or end with a space"],
] as const) {
  test(`POST /api/users returns 400 for ${field} ${JSON.stringify(value.slice(0, 20))}`, async () => {
    const { calls, createUser } = recordingCreateUser()
    const baseUrl = await start({ getSession: signedInAs(Role.admin), createUser })
    const res = await postUser(baseUrl, { ...validInput, [field]: value })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: message })
    expect(calls).toHaveLength(0)
  })
}

test('POST /api/users returns 400 for a missing body', async () => {
  const { calls, createUser } = recordingCreateUser()
  const baseUrl = await start({ getSession: signedInAs(Role.admin), createUser })
  const res = await fetch(`${baseUrl}/api/users`, { method: 'POST' })
  expect(res.status).toBe(400)
  expect(calls).toHaveLength(0)
})

test('POST /api/users returns 409 when the email is taken', async () => {
  const baseUrl = await start({
    getSession: signedInAs(Role.admin),
    createUser: async () => {
      throw new EmailTakenError()
    },
  })
  const res = await postUser(baseUrl, validInput)
  expect(res.status).toBe(409)
  expect(await res.json()).toEqual({ error: 'A user with this email already exists' })
})

describe('PATCH /api/users/:id', () => {
  const edit = { name: 'Carol Agent', email: 'carol@example.com' }

  /** PATCHes `body` as JSON to /api/users/:id. */
  function patchUser(baseUrl: string, id: string, body: unknown) {
    return fetch(`${baseUrl}/api/users/${id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  }

  /** A fake `updateUser` that records its arguments and returns the changed user. */
  function recordingUpdateUser() {
    const calls: unknown[][] = []
    const updateUser: AppDependencies['updateUser'] = async (id, input, options) => {
      calls.push([id, input, options])
      return { id, name: input.name, email: input.email, role: Role.agent, createdAt: new Date('2026-11-03T10:00:00Z') }
    }
    return { calls, updateUser }
  }

  /** Signs every request in as an admin whose session id is `s-admin`. */
  const signedInAdmin: AppDependencies['getSession'] = async () =>
    ({ user: { id: 'u1', name: 'Admin', email: 'a@example.com', role: Role.admin }, session: { id: 's-admin' } }) as Session

  test('returns 401 without a session', async () => {
    const { calls, updateUser } = recordingUpdateUser()
    const baseUrl = await start({ updateUser })
    const res = await patchUser(baseUrl, 'u2', edit)
    expect(res.status).toBe(401)
    expect(calls).toHaveLength(0)
  })

  test('returns 403 for agents', async () => {
    const { calls, updateUser } = recordingUpdateUser()
    const baseUrl = await start({ getSession: signedInAs(Role.agent), updateUser })
    const res = await patchUser(baseUrl, 'u2', edit)
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'Forbidden' })
    expect(calls).toHaveLength(0)
  })

  test('without a password: updates name and email only, and returns the user', async () => {
    const { calls, updateUser } = recordingUpdateUser()
    const baseUrl = await start({ getSession: signedInAdmin, updateUser })
    const res = await patchUser(baseUrl, 'u2', { name: ' Carol Agent ', email: ' Carol@Example.com ', password: '' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      user: { id: 'u2', name: 'Carol Agent', email: 'carol@example.com', role: 'agent', createdAt: '2026-11-03T10:00:00.000Z' },
    })
    expect(calls).toEqual([['u2', { ...edit, password: undefined }, { keepSessionId: 's-admin' }]])
  })

  test("with a password: passes it on, with the admin's session to keep", async () => {
    const { calls, updateUser } = recordingUpdateUser()
    const baseUrl = await start({ getSession: signedInAdmin, updateUser })
    const res = await patchUser(baseUrl, 'u2', { ...edit, password: 'new-password' })
    expect(res.status).toBe(200)
    expect(calls).toEqual([['u2', { ...edit, password: 'new-password' }, { keepSessionId: 's-admin' }]])
  })

  test('ignores a role in the body', async () => {
    const { calls, updateUser } = recordingUpdateUser()
    const baseUrl = await start({ getSession: signedInAdmin, updateUser })
    await patchUser(baseUrl, 'u2', { ...edit, role: 'admin' })
    expect(calls[0]?.[1]).toEqual({ ...edit, password: undefined })
  })

  for (const [field, value, message] of [
    ['name', 'Al', 'Name must be at least 3 characters'],
    ['email', 'not-an-email', 'Enter a valid email address'],
    ['password', '1234567', 'Password must be at least 8 characters'],
    ['password', ' '.repeat(8), "Password can't start or end with a space"],
  ] as const) {
    test(`returns 400 for ${field} ${JSON.stringify(value)}`, async () => {
      const { calls, updateUser } = recordingUpdateUser()
      const baseUrl = await start({ getSession: signedInAdmin, updateUser })
      const res = await patchUser(baseUrl, 'u2', { ...edit, [field]: value })
      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ error: message })
      expect(calls).toHaveLength(0)
    })
  }

  test('returns 404 for an unknown user', async () => {
    const baseUrl = await start({
      getSession: signedInAdmin,
      updateUser: async () => {
        throw new UserNotFoundError()
      },
    })
    const res = await patchUser(baseUrl, 'nope', edit)
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'User not found' })
  })

  test('returns 409 when another user has the email', async () => {
    const baseUrl = await start({
      getSession: signedInAdmin,
      updateUser: async () => {
        throw new EmailTakenError()
      },
    })
    const res = await patchUser(baseUrl, 'u2', edit)
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'A user with this email already exists' })
  })

  test('returns JSON 500 when updating fails', async () => {
    const baseUrl = await start({
      getSession: signedInAdmin,
      updateUser: async () => {
        throw new Error('database down')
      },
    })
    const res = await patchUser(baseUrl, 'u2', edit)
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'Internal server error' })
  })
})

describe('DELETE /api/users/:id', () => {
  /** A fake `deleteUser` that records the ids it was called with. */
  function recordingDeleteUser() {
    const ids: string[] = []
    const deleteUser: AppDependencies['deleteUser'] = async (id) => {
      ids.push(id)
    }
    return { ids, deleteUser }
  }

  const deleteRequest = (baseUrl: string, id: string) => fetch(`${baseUrl}/api/users/${id}`, { method: 'DELETE' })

  test('returns 401 without a session', async () => {
    const { ids, deleteUser } = recordingDeleteUser()
    const baseUrl = await start({ deleteUser })
    expect((await deleteRequest(baseUrl, 'u2')).status).toBe(401)
    expect(ids).toEqual([])
  })

  test('returns 403 for agents', async () => {
    const { ids, deleteUser } = recordingDeleteUser()
    const baseUrl = await start({ getSession: signedInAs(Role.agent), deleteUser })
    const res = await deleteRequest(baseUrl, 'u2')
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'Forbidden' })
    expect(ids).toEqual([])
  })

  test('deletes the user for admins and returns 204 with no body', async () => {
    const { ids, deleteUser } = recordingDeleteUser()
    const baseUrl = await start({ getSession: signedInAs(Role.admin), deleteUser })
    const res = await deleteRequest(baseUrl, 'u2')
    expect(res.status).toBe(204)
    expect(await res.text()).toBe('')
    expect(ids).toEqual(['u2'])
  })

  test('returns 403 when the user is an admin', async () => {
    const baseUrl = await start({
      getSession: signedInAs(Role.admin),
      deleteUser: async () => {
        throw new AdminDeletionError()
      },
    })
    const res = await deleteRequest(baseUrl, 'u1')
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: "Admins can't be deleted" })
  })

  test('returns 404 for an unknown or already deleted user', async () => {
    const baseUrl = await start({
      getSession: signedInAs(Role.admin),
      deleteUser: async () => {
        throw new UserNotFoundError()
      },
    })
    const res = await deleteRequest(baseUrl, 'gone')
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'User not found' })
  })

  test('returns JSON 500 when deleting fails', async () => {
    const baseUrl = await start({
      getSession: signedInAs(Role.admin),
      deleteUser: async () => {
        throw new Error('database down')
      },
    })
    const res = await deleteRequest(baseUrl, 'u2')
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'Internal server error' })
  })
})
