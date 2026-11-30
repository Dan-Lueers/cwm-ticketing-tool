import { useQuery } from '@tanstack/react-query'
import axios from 'axios'
import { CreateUserDialog } from '../components/CreateUserDialog.tsx'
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

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Users</h1>
        <CreateUserDialog />
      </div>

      {users.isError ? (
        <p role="alert" className="text-sm text-destructive">
          Couldn't load users: {apiErrorMessage(users.error)}
        </p>
      ) : (
        <UsersTable users={users.data} />
      )}
    </div>
  )
}
