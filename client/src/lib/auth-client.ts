import { createAuthClient } from 'better-auth/react'
import { inferAdditionalFields } from 'better-auth/client/plugins'
import { Role } from 'core/roles'

// No baseURL: the API is on the same origin (Vite proxies /api in development, Express serves the client in
// production), and Better Auth's default basePath is /api/auth, matching the server.
export const authClient = createAuthClient({
  // Types the server's additional user fields (server/src/auth/auth.ts) so `session.user.role` is known here.
  plugins: [inferAdditionalFields({ user: { role: { type: [Role.admin, Role.agent] as const, input: false } } })],
})

export type SessionUser = typeof authClient.$Infer.Session.user
