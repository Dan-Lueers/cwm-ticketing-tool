import { Badge } from '@/components/ui/badge.tsx'
import { Skeleton } from '@/components/ui/skeleton.tsx'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table.tsx'
import type { ReactNode } from 'react'
import { Role } from 'core/roles'
import type { SessionUser } from '../lib/auth-client.ts'

/** One row of `GET /api/users` (server/src/users/users.ts → UserListItem; dates arrive as ISO strings). */
export type UserListItem = Pick<SessionUser, 'id' | 'name' | 'email' | 'role'> & { createdAt: string }

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

/** Placeholder rows while the list loads; varied name widths so it reads as a list, not a block. */
const skeletonRows = ['w-32', 'w-24', 'w-40', 'w-28', 'w-36']

/**
 * The user list as a table, in the order given. `users` is `undefined` while the list loads: the table then shows
 * skeleton rows under the real column headers and is marked busy. Fetching and errors are up to the caller.
 * `actions` renders the buttons at the end of each user's row (e.g. the edit button).
 */
export function UsersTable({
  users,
  actions,
}: {
  users: UserListItem[] | undefined
  actions: (user: UserListItem) => ReactNode
}) {
  const isLoading = users === undefined

  return (
    <div className="rounded-md border">
      <Table aria-busy={isLoading}>
        {isLoading && <TableCaption className="sr-only">Loading users…</TableCaption>}
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Created</TableHead>
            <TableHead className="w-0">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {isLoading ? (
            skeletonRows.map((width, i) => (
              <TableRow key={i}>
                <TableCell>
                  <Skeleton className={`h-4 ${width}`} />
                </TableCell>
                <TableCell>
                  <Skeleton className="h-4 w-48" />
                </TableCell>
                <TableCell>
                  <Skeleton className="h-5 w-14 rounded-4xl" />
                </TableCell>
                <TableCell>
                  <Skeleton className="h-4 w-24" />
                </TableCell>
                <TableCell>
                  <Skeleton className="size-7 rounded-md" />
                </TableCell>
              </TableRow>
            ))
          ) : users.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                No users yet.
              </TableCell>
            </TableRow>
          ) : (
            users.map((user) => (
              <TableRow key={user.id}>
                <TableCell className="font-medium">{user.name}</TableCell>
                <TableCell>{user.email}</TableCell>
                <TableCell>
                  <Badge variant={user.role === Role.admin ? 'default' : 'secondary'}>
                    {user.role === Role.admin ? 'Admin' : 'Agent'}
                  </Badge>
                </TableCell>
                <TableCell className="text-muted-foreground">{dateFormat.format(new Date(user.createdAt))}</TableCell>
                <TableCell className="text-right">{actions(user)}</TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  )
}
