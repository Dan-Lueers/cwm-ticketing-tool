import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import axios from 'axios'
import { PencilIcon } from 'lucide-react'
import { Button } from '@/components/ui/button.tsx'
import { UserFormDialog, type UserFormDialogState } from '../components/UserFormDialog.tsx'
import { UsersTable, type UserListItem } from '../components/UsersTable.tsx'
import { apiErrorMessage } from '../lib/api.ts'

export function UsersPage() {
  const users = useQuery({
    queryKey: ['users'],
    queryFn: async ({ signal }) => {
      const { data } = await axios.get<{ users: UserListItem[] }>('/api/users', { signal })
      return data.users
    },
  })
  // One dialog for both "New user" (no user) and "Edit" (the row's user).
  const [userDialog, setUserDialog] = useState<UserFormDialogState>({ open: false })

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Users</h1>
        <Button onClick={() => setUserDialog({ open: true })}>New user</Button>
      </div>

      {users.isError ? (
        <p role="alert" className="text-sm text-destructive">
          Couldn't load users: {apiErrorMessage(users.error)}
        </p>
      ) : (
        <UsersTable
          users={users.data}
          actions={(user) => (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Edit ${user.name}`}
              title={`Edit ${user.name}`}
              onClick={() => setUserDialog({ open: true, user })}
            >
              <PencilIcon />
            </Button>
          )}
        />
      )}

      <UserFormDialog {...userDialog} onOpenChange={(open) => setUserDialog((current) => ({ ...current, open }))} />
    </div>
  )
}
