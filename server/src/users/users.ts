import { auth } from '../auth/auth.ts'
import { prisma } from '../db/prisma.ts'
import { Prisma } from '../generated/prisma/client.ts'
import { Role } from '../generated/prisma/enums.ts'
import type { CreateUserInput, UpdateUserInput } from 'core/users'
import { AdminDeletionError, EmailTakenError, UserNotFoundError } from './errors.ts'

/** What the user list shows. Only these fields leave the server (no sessions, accounts or password hashes). */
export type UserListItem = {
  id: string
  name: string
  email: string
  role: Role
  createdAt: Date
}

const listItemSelect = { id: true, name: true, email: true, role: true, createdAt: true } as const

/** All users except deleted ones, sorted by name. */
export async function listUsers(): Promise<UserListItem[]> {
  return prisma.user.findMany({
    where: { deletedAt: null },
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

/**
 * Changes a user's name and email, and their password when `input.password` is set (otherwise it stays as it is).
 * A new password also signs the user out everywhere, except the session in `keepSessionId` (the admin's own, when
 * they change their own password). Everything happens in one transaction: either all of it or nothing.
 * Throws `UserNotFoundError` for an unknown or deleted id and `EmailTakenError` if another user has the email.
 */
export async function updateUser(
  id: string,
  input: UpdateUserInput,
  { keepSessionId }: { keepSessionId?: string } = {},
): Promise<UserListItem> {
  // Hash before the transaction: it's slow on purpose and doesn't need the database.
  const passwordHash = input.password === undefined ? undefined : await (await auth.$context).password.hash(input.password)

  try {
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id, deletedAt: null },
        data: { name: input.name, email: input.email },
        select: listItemSelect,
      })

      if (passwordHash !== undefined) {
        const { count } = await tx.account.updateMany({
          where: { userId: id, providerId: 'credential' },
          data: { password: passwordHash },
        })
        // Users created by the seed or the users page always have a password account; link one if it's missing.
        if (count === 0) {
          await tx.account.create({
            data: { id: crypto.randomUUID(), userId: id, providerId: 'credential', accountId: id, password: passwordHash },
          })
        }
        await tx.session.deleteMany({
          where: { userId: id, ...(keepSessionId !== undefined && { id: { not: keepSessionId } }) },
        })
      }

      return user
    })
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === 'P2025') throw new UserNotFoundError() // no (active) user with this id
      if (err.code === 'P2002') throw new EmailTakenError() // unique index on user.email
    }
    throw err
  }
}

/**
 * Soft-deletes a user: sets `deletedAt` (hiding them from the list and blocking sign-in, see `databaseHooks` in
 * src/auth/auth.ts) and signs them out everywhere. Their row, tickets and history stay. Throws `UserNotFoundError`
 * for an unknown or already deleted id and `AdminDeletionError` for an admin.
 */
export async function deleteUser(id: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const user = await tx.user.findFirst({ where: { id, deletedAt: null }, select: { role: true } })
    if (!user) throw new UserNotFoundError()
    if (user.role === Role.admin) throw new AdminDeletionError()

    await tx.user.update({ where: { id }, data: { deletedAt: new Date() } })
    await tx.session.deleteMany({ where: { userId: id } })
  })
}
