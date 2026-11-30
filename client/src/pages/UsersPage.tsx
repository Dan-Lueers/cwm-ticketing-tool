import { useQuery } from '@tanstack/react-query'
import axios from 'axios'
import { Badge } from '@/components/ui/badge.tsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table.tsx'
import { apiErrorMessage } from '../lib/api.ts'
import type { SessionUser } from '../lib/auth-client.ts'

/** One row of `GET /api/users` (server/src/users/users.ts → UserListItem; dates arrive as ISO strings). */
type UserListItem = Pick<SessionUser, 'id' | 'name' | 'email' | 'role'> & { createdAt: string }

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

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

      {users.isPending && <p className="text-sm text-muted-foreground">Loading users…</p>}

      {users.isError && (
        <p role="alert" className="text-sm text-destructive">
          Couldn't load users: {apiErrorMessage(users.error)}
        </p>
      )}

      {users.isSuccess && (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.data.length === 0 ? (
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
