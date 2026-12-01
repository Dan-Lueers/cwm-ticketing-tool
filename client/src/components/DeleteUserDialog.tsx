import { useRef } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import { Button } from '@/components/ui/button.tsx'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog.tsx'
import { apiErrorMessage } from '../lib/api.ts'
import type { UserListItem } from './UsersTable.tsx'

/**
 * Asks for confirmation, then deletes `user` with `DELETE /api/users/:id` (a soft delete: they're signed out, can't
 * sign in any more and leave the list). The page owns the state like for UserFormDialog; closing changes only
 * `open`, so the content stays right while it animates out. Unlike a normal dialog it doesn't close on an outside
 * click (Base UI's alert dialog), only with Cancel or Escape.
 */
export function DeleteUserDialog({
  open,
  user,
  onOpenChange,
}: {
  open: boolean
  user?: UserListItem
  onOpenChange: (open: boolean) => void
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        {/* Mounted on every opening (and per user), so each one starts without the error from last time. */}
        {user && <DeleteUserConfirmation key={user.id} user={user} onDeleted={() => onOpenChange(false)} />}
      </AlertDialogContent>
    </AlertDialog>
  )
}

function DeleteUserConfirmation({ user, onDeleted }: { user: UserListItem; onDeleted: () => void }) {
  const queryClient = useQueryClient()
  // TanStack Query tells React about `isPending` a moment after mutate() (it batches updates), so a quick second
  // click would still find the button enabled and delete twice. The ref blocks it right away.
  const inFlight = useRef(false)
  const deleteUser = useMutation({
    mutationFn: async () => {
      await axios.delete(`/api/users/${encodeURIComponent(user.id)}`)
    },
    onSuccess: async () => {
      onDeleted()
      await queryClient.invalidateQueries({ queryKey: ['users'] })
    },
    onSettled: () => {
      inFlight.current = false
    },
  })

  function confirmDelete() {
    if (inFlight.current) return
    inFlight.current = true
    deleteUser.mutate()
  }

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>Delete {user.name}?</AlertDialogTitle>
        <AlertDialogDescription>
          {user.email} will be signed out, can no longer sign in and disappears from the user list.
        </AlertDialogDescription>
      </AlertDialogHeader>

      {deleteUser.isError && (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          Couldn't delete user: {apiErrorMessage(deleteUser.error)}
        </p>
      )}

      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <Button variant="destructive" disabled={deleteUser.isPending} onClick={confirmDelete}>
          {deleteUser.isPending ? 'Deleting…' : 'Delete user'}
        </Button>
      </AlertDialogFooter>
    </>
  )
}
