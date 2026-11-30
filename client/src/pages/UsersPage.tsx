import { useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge.tsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table.tsx'
import type { SessionUser } from '../lib/auth-client.ts'

/** One row of `GET /api/users` (server/src/users/users.ts → UserListItem; dates arrive as ISO strings). */
type UserListItem = Pick<SessionUser, 'id' | 'name' | 'email' | 'role'> & { createdAt: string }

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'loaded'; users: UserListItem[] }

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

export function UsersPage() {
  const [state, setState] = useState<State>({ status: 'loading' })

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/users', { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null
          throw new Error(body?.error ?? `HTTP ${res.status}`)
        }
        const { users } = (await res.json()) as { users: UserListItem[] }
        setState({ status: 'loaded', users })
      })
      .catch((err: Error) => {
        if (err.name !== 'AbortError') setState({ status: 'error', message: err.message })
      })
    return () => controller.abort()
  }, [])

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Users</h1>

      {state.status === 'loading' && <p className="text-sm text-muted-foreground">Loading users…</p>}

      {state.status === 'error' && (
        <p role="alert" className="text-sm text-destructive">
          Couldn't load users: {state.message}
        </p>
      )}

      {state.status === 'loaded' && (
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
              {state.users.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="h-24 text-center text-muted-foreground">
                    No users yet.
                  </TableCell>
                </TableRow>
              ) : (
                state.users.map((user) => (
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
