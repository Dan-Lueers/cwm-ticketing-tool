import type { RequestHandler } from 'express'
import { Role } from '../generated/prisma/enums.ts'

/**
 * Rejects requests from non-admins with 403. Use after `requireAuth`, which sets `req.user`; without it every
 * request is rejected (fails closed).
 */
export const requireAdmin: RequestHandler = (req, res, next) => {
  if (req.user?.role !== Role.admin) {
    res.status(403).json({ error: 'Forbidden' })
    return
  }
  next()
}
