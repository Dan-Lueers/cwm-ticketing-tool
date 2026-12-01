import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import axios from 'axios'
import { Role } from 'core/roles'
import { PencilIcon, Trash2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button.tsx'
import { DeleteUserDialog } from '../components/DeleteUserDialog.tsx'
import { UserFormDialog } from '../components/UserFormDialog.tsx'
import { UsersTable, type UserListItem } from '../components/UsersTable.tsx'
import { apiErrorMessage } from '../lib/api.ts'

/**
 * Which user dialog is showing, if `open`: the form for a new user, the form for editing `user`, or the confirmation
 * for deleting `user`. Closing changes only `open`, so the dialog's content stays right while it animates out.
 */
type UserDialog = { open: boolean } & ({ action: 'create' } | { action: 'edit' | 'delete'; user: UserListItem })

export function UsersPage() {
  const users = useQuery({
    queryKey: ['users'],
    queryFn: async ({ signal }) => {
      const { data } = await axios.get<{ users: UserListItem[] }>('/api/users', { signal })
      return data.users
    },
  })
  const [dialog, setDialog] = useState<UserDialog>({ open: false, action: 'create' })
  const setDialogOpen = (open: boolean) => setDialog((current) => ({ ...current, open }))

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Users</h1>
        <Button onClick={() => setDialog({ open: true, action: 'create' })}>New user</Button>
      </div>

      {users.isError ? (
        <p role="alert" className="text-sm text-destructive">
          Couldn't load users: {apiErrorMessage(users.error)}
        </p>
      ) : (
        <UsersTable
          users={users.data}
          actions={(user) => (
            <div className="flex justify-end gap-1">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Edit ${user.name}`}
                title={`Edit ${user.name}`}
                onClick={() => setDialog({ open: true, action: 'edit', user })}
              >
                <PencilIcon />
              </Button>
              {/* Admins can't be deleted (the server refuses too), so they get no delete button. */}
              {user.role !== Role.admin && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="text-destructive hover:text-destructive"
                  aria-label={`Delete ${user.name}`}
                  title={`Delete ${user.name}`}
                  onClick={() => setDialog({ open: true, action: 'delete', user })}
                >
                  <Trash2Icon />
                </Button>
              )}
            </div>
          )}
        />
      )}

      <UserFormDialog
        open={dialog.open && dialog.action !== 'delete'}
        user={dialog.action === 'edit' ? dialog.user : undefined}
        onOpenChange={setDialogOpen}
      />
      <DeleteUserDialog
        open={dialog.open && dialog.action === 'delete'}
        user={dialog.action === 'delete' ? dialog.user : undefined}
        onOpenChange={setDialogOpen}
      />
    </div>
  )
}
