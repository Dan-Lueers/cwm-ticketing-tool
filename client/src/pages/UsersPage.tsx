import { useQuery } from '@tanstack/react-query'
import axios from 'axios'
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
import { apiErrorMessage } from '../lib/api.ts'
import type { SessionUser } from '../lib/auth-client.ts'

/** One row of `GET /api/users` (server/src/users/users.ts → UserListItem; dates arrive as ISO strings). */
type UserListItem = Pick<SessionUser, 'id' | 'name' | 'email' | 'role'> & { createdAt: string }

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

/** Placeholder rows while the list loads; varied name widths so it reads as a list, not a block. */
const skeletonRows = ['w-32', 'w-24', 'w-40', 'w-28', 'w-36']

export function UsersPage() {
  const users = useQuery({
    queryKey: ['users'],
    queryFn: async ({ signal }) => {
      const { data } = await axios.get<{ users: UserListItem[] }>('/api/users', { signal })
      return data.users
    },
  })

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Users</h1>

      {users.isError && (
        <p role="alert" className="text-sm text-destructive">
          Couldn't load users: {apiErrorMessage(users.error)}
        </p>
      )}

      {!users.isError && (
        <div className="rounded-md border">
          <Table aria-busy={users.isPending}>
            {users.isPending && <TableCaption className="sr-only">Loading users…</TableCaption>}
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.isPending ? (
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
              ) : users.data.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="h-24 text-center text-muted-foreground">
                    No users yet.
                  </TableCell>
                </TableRow>
              ) : (
                users.data.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell className="font-medium">{user.name}</TableCell>
                    <TableCell>{user.email}</TableCell>
                    <TableCell>
                      <Badge variant={user.role === 'admin' ? 'default' : 'secondary'}>
                        {user.role === 'admin' ? 'Admin' : 'Agent'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {dateFormat.format(new Date(user.createdAt))}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}
