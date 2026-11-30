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
import type { SessionUser } from '../lib/auth-client.ts'

/** One row of `GET /api/users` (server/src/users/users.ts → UserListItem; dates arrive as ISO strings). */
export type UserListItem = Pick<SessionUser, 'id' | 'name' | 'email' | 'role'> & { createdAt: string }

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

/** Placeholder rows while the list loads; varied name widths so it reads as a list, not a block. */
const skeletonRows = ['w-32', 'w-24', 'w-40', 'w-28', 'w-36']

/**
 * The user list as a table, in the order given. `users` is `undefined` while the list loads: the table then shows
 * skeleton rows under the real column headers and is marked busy. Fetching and errors are up to the caller.
 */
export function UsersTable({ users }: { users: UserListItem[] | undefined }) {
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
              </TableRow>
            ))
          ) : users.length === 0 ? (
            <TableRow>
              <TableCell colSpan={4} className="h-24 text-center text-muted-foreground">
                No users yet.
              </TableCell>
            </TableRow>
          ) : (
            users.map((user) => (
              <TableRow key={user.id}>
                <TableCell className="font-medium">{user.name}</TableCell>
                <TableCell>{user.email}</TableCell>
                <TableCell>
                  <Badge variant={user.role === 'admin' ? 'default' : 'secondary'}>
                    {user.role === 'admin' ? 'Admin' : 'Agent'}
                  </Badge>
                </TableCell>
                <TableCell className="text-muted-foreground">{dateFormat.format(new Date(user.createdAt))}</TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  )
}
