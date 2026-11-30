// Zod schemas for users, shared by the server (validates requests) and the client (validates forms).
import { z } from 'zod'

/**
 * Body of `POST /api/users` and the client's "New user" form. The password limits match Better Auth's defaults
 * (8-128, `emailAndPassword` in server/src/auth/auth.ts).
 */
export const createUserSchema = z.object({
  name: z.string().trim().min(3, 'Name must be at least 3 characters').max(100, 'Name must be at most 100 characters'),
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address')),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be at most 128 characters'),
})

export type CreateUserInput = z.infer<typeof createUserSchema>
