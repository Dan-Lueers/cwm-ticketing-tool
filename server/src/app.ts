import express, { type ErrorRequestHandler, type RequestHandler } from 'express'
import { requireAdmin } from './auth/require-admin.ts'
import { requireAuth, type GetSession } from './auth/require-auth.ts'
import { createUserSchema, updateUserSchema, type CreateUserInput, type UpdateUserInput } from 'core/users'
import { AdminDeletionError, EmailTakenError, UserNotFoundError } from './users/errors.ts'
import type { UserListItem } from './users/users.ts'

export type AppDependencies = {
  /** Resolves if the database is reachable, rejects otherwise. */
  checkDatabase: () => Promise<void>
  /** Better Auth's request handler (`toNodeHandler(auth)`), serving everything under /api/auth. */
  authHandler: RequestHandler
  /** Looks up the session for the request headers (`auth.api.getSession`). */
  getSession: GetSession
  /** All users for the admin's user list (`listUsers` from src/users/users.ts). */
  listUsers: () => Promise<UserListItem[]>
  /** Creates an agent (`createUser` from src/users/users.ts); throws `EmailTakenError` for a used email. */
  createUser: (input: CreateUserInput) => Promise<UserListItem>
  /**
   * Changes a user (`updateUser` from src/users/users.ts); throws `UserNotFoundError` for an unknown id and
   * `EmailTakenError` for an email another user has.
   */
  updateUser: (id: string, input: UpdateUserInput, options: { keepSessionId?: string }) => Promise<UserListItem>
  /**
   * Soft-deletes a user (`deleteUser` from src/users/users.ts); throws `UserNotFoundError` for an unknown or deleted
   * id and `AdminDeletionError` for an admin.
   */
  deleteUser: (id: string) => Promise<void>
}

export function createApp({
  checkDatabase,
  authHandler,
  getSession,
  listUsers,
  createUser,
  updateUser,
  deleteUser,
}: AppDependencies) {
  const app = express()

  // Better Auth reads the raw request body, so it must be mounted before express.json().
  app.all('/api/auth/*splat', authHandler)

  app.use(express.json())

  app.get('/api/health', async (_req, res) => {
    try {
      await checkDatabase()
      res.json({ status: 'ok', database: 'ok' })
    } catch (err) {
      console.error('Database health check failed:', err)
      res.status(503).json({ status: 'error', database: 'unreachable' })
    }
  })

  // The signed-in user (401 without a session). Not under /api/auth: Better Auth answers everything there.
  app.get('/api/me', requireAuth(getSession), (req, res) => {
    res.json({ user: req.user })
  })

  // Admin only: 401 without a session, 403 for agents.
  app.get('/api/users', requireAuth(getSession), requireAdmin, async (_req, res) => {
    res.json({ users: await listUsers() })
  })

  // Admin only: creates an agent. 400 for invalid input, 409 if the email is taken.
  app.post('/api/users', requireAuth(getSession), requireAdmin, async (req, res) => {
    const parsed = createUserSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' })
      return
    }
    try {
      res.status(201).json({ user: await createUser(parsed.data) })
    } catch (err) {
      if (!(err instanceof EmailTakenError)) throw err
      res.status(409).json({ error: err.message })
    }
  })

  // Admin only: changes a user's name, email and (if given) password. 400 for invalid input, 404 for an unknown id,
  // 409 if another user has the email.
  app.patch('/api/users/:id', requireAuth(getSession), requireAdmin, async (req, res) => {
    // A named route parameter is always one string; Express 5's types widen it once middleware runs first.
    const id = req.params.id as string
    const parsed = updateUserSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' })
      return
    }
    try {
      res.json({ user: await updateUser(id, parsed.data, { keepSessionId: req.session?.id }) })
    } catch (err) {
      if (err instanceof UserNotFoundError) {
        res.status(404).json({ error: err.message })
        return
      }
      if (!(err instanceof EmailTakenError)) throw err
      res.status(409).json({ error: err.message })
    }
  })

  // Admin only: soft-deletes a user (see deleteUser). 204 when done, 404 for an unknown or already deleted id, 403
  // for an admin (admins can't be deleted).
  app.delete('/api/users/:id', requireAuth(getSession), requireAdmin, async (req, res) => {
    try {
      await deleteUser(req.params.id as string) // a named route parameter is always one string
      res.status(204).end()
    } catch (err) {
      if (err instanceof UserNotFoundError) {
        res.status(404).json({ error: err.message })
        return
      }
      if (!(err instanceof AdminDeletionError)) throw err
      res.status(403).json({ error: err.message })
    }
  })

  // Unknown API routes return JSON instead of Express's default HTML page.
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found' })
  })

  // Express 5 forwards errors from async handlers here automatically.
  const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    console.error(err)
    res.status(500).json({ error: 'Internal server error' })
  }
  app.use(errorHandler)

  return app
}
