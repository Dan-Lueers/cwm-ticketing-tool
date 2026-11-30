// Zod schemas for users, shared by the server (validates requests) and the client (validates forms).
import { z } from 'zod'

// Field rules, shared by the create and update schemas so the two can't drift apart.

const name = z.string().trim().min(3, 'Name must be at least 3 characters').max(100, 'Name must be at most 100 characters')

const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address'))

// Not trimmed: sign-in compares the password exactly as typed. Leading or trailing whitespace (including a password
// of only spaces) is refused instead; spaces inside a passphrase are fine. The limits match Better Auth's defaults
// (8-128, `emailAndPassword` in server/src/auth/auth.ts).
const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .refine((value) => value.trim() === value, "Password can't start or end with a space")

/** Body of `POST /api/users` and the client's "New user" form. */
export const createUserSchema = z.object({ name, email, password })

export type CreateUserInput = z.infer<typeof createUserSchema>

/**
 * Body of `PATCH /api/users/:id` and the client's "Edit user" form. The password is optional: left out or blank (the
 * form's empty field) means "keep the current password", and both parse to `undefined`.
 */
export const updateUserSchema = z.object({
  name,
  email,
  password: z
    .string()
    .optional()
    .transform((value) => (value === '' ? undefined : value))
    .pipe(password.optional()),
})

/** What the form holds (password may be `''`). */
export type UpdateUserFormValues = z.input<typeof updateUserSchema>
/** What the server receives after parsing (password `undefined` when unchanged). */
export type UpdateUserInput = z.output<typeof updateUserSchema>
