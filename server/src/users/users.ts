import { prisma } from '../db/prisma.ts'
import type { Role } from '../generated/prisma/enums.ts'

/** What the user list shows. Only these fields leave the server (no sessions, accounts or password hashes). */
export type UserListItem = {
  id: string
  name: string
  email: string
  role: Role
  createdAt: Date
}

/** All users, sorted by name. */
export async function listUsers(): Promise<UserListItem[]> {
  return prisma.user.findMany({
    select: { id: true, name: true, email: true, role: true, createdAt: true },
    orderBy: [{ name: 'asc' }, { email: 'asc' }],
  })
}
