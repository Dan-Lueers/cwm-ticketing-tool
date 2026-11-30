import { auth } from '../auth/auth.ts'
import { prisma } from '../db/prisma.ts'
import { Role } from '../generated/prisma/enums.ts'
import type { CreateUserInput } from 'core/users'
import { EmailTakenError } from './errors.ts'

/** What the user list shows. Only these fields leave the server (no sessions, accounts or password hashes). */
export type UserListItem = {
  id: string
  name: string
  email: string
  role: Role
  createdAt: Date
}

const listItemSelect = { id: true, name: true, email: true, role: true, createdAt: true } as const

/** All users, sorted by name. */
export async function listUsers(): Promise<UserListItem[]> {
  return prisma.user.findMany({
    select: listItemSelect,
    orderBy: [{ name: 'asc' }, { email: 'asc' }],
  })
}

/**
 * Creates an agent with an email/password account. Public sign-up is disabled, so this goes through Better Auth's
 * internal adapter, like `ensureUser` in src/db/seed.ts. Throws `EmailTakenError` if the email is in use.
 */
export async function createUser(input: CreateUserInput): Promise<UserListItem> {
  const ctx = await auth.$context
  if (await ctx.internalAdapter.findUserByEmail(input.email)) throw new EmailTakenError()

  let user
  try {
    user = await ctx.internalAdapter.createUser(
      { email: input.email, name: input.name, emailVerified: false, role: Role.agent },
      { method: 'admin' },
    )
  } catch (err) {
    // Another request created the same email between the check above and here (unique index on user.email).
    if (await ctx.internalAdapter.findUserByEmail(input.email)) throw new EmailTakenError()
    throw err
  }

  try {
    await ctx.internalAdapter.linkAccount({
      userId: user.id,
      providerId: 'credential',
      accountId: user.id,
      password: await ctx.password.hash(input.password),
    })
  } catch (err) {
    // Don't leave a user behind that can never sign in (and blocks its email).
    await prisma.user.delete({ where: { id: user.id } })
    throw err
  }

  return prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: listItemSelect })
}
