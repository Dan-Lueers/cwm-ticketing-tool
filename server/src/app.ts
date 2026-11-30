import express, { type ErrorRequestHandler, type RequestHandler } from 'express'
import { requireAdmin } from './auth/require-admin.ts'
import { requireAuth, type GetSession } from './auth/require-auth.ts'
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
}

export function createApp({ checkDatabase, authHandler, getSession, listUsers }: AppDependencies) {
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
