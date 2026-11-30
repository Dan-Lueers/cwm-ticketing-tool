import { useMutation, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import axios from 'axios'
import { FormProvider, useForm } from 'react-hook-form'
import { createUserSchema, updateUserSchema, type UpdateUserFormValues, type UpdateUserInput } from 'core/users'
import { Button } from '@/components/ui/button.tsx'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog.tsx'
import { apiErrorMessage } from '../lib/api.ts'
import { UserFormFields } from './UserFormFields.tsx'
import type { UserListItem } from './UsersTable.tsx'

/** Which dialog to show: open or not, and the user to edit (none = create a new user). */
export type UserFormDialogState = { open: boolean; user?: UserListItem }

/**
 * The one dialog for creating (`POST /api/users`) and editing (`PATCH /api/users/:id`) users. The page owns the
 * state; closing keeps `user` (only `open` changes), so the content stays right during the closing animation.
 */
export function UserFormDialog({
  open,
  user,
  onOpenChange,
}: UserFormDialogState & { onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* The dialog mounts its content on every opening, so each one starts with the current values, no error
            from last time and a read-only password field. The key starts over when switching users mid-animation. */}
        <UserForm key={user?.id ?? 'new'} user={user} onSaved={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function UserForm({ user, onSaved }: { user?: UserListItem; onSaved: () => void }) {
  const queryClient = useQueryClient()
  const form = useForm<UpdateUserFormValues, unknown, UpdateUserInput>({
    // Creating needs a password; editing allows it blank (= keep the current one). Both parse to the same shape.
    resolver: zodResolver(user ? updateUserSchema : createUserSchema),
    defaultValues: { name: user?.name ?? '', email: user?.email ?? '', password: '' },
  })
  const { isSubmitting } = form.formState

  const save = useMutation({
    mutationFn: async (values: UpdateUserInput) => {
      if (user) await axios.patch(`/api/users/${encodeURIComponent(user.id)}`, values)
      else await axios.post('/api/users', values)
    },
    onSuccess: async () => {
      onSaved()
      await queryClient.invalidateQueries({ queryKey: ['users'] })
    },
  })

  // Awaiting the request keeps `isSubmitting` true until it's done, so the submit button stays disabled and a double
  // click can't send twice (handleSubmit doesn't block a second submit on its own). The error is shown from
  // `save.error`; it's caught here only because handleSubmit rethrows whatever this function throws.
  async function onSubmit(values: UpdateUserInput) {
    await save.mutateAsync(values).catch(() => {})
  }

  return (
    <FormProvider {...form}>
      <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4">
        <DialogHeader>
          <DialogTitle>{user ? 'Edit user' : 'New user'}</DialogTitle>
          <DialogDescription>
            {user
              ? `Change ${user.name}'s name, email or password.`
              : 'Creates an agent who can sign in with this email and password.'}
          </DialogDescription>
        </DialogHeader>

        {save.isError && (
          <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {user ? "Couldn't save changes" : "Couldn't create user"}: {apiErrorMessage(save.error)}
          </p>
        )}

        <UserFormFields passwordHint={user ? 'Leave blank to keep the current password.' : undefined} />

        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
          <Button type="submit" disabled={isSubmitting}>
            {user ? (isSubmitting ? 'Saving…' : 'Save changes') : isSubmitting ? 'Creating…' : 'Create user'}
          </Button>
        </DialogFooter>
      </form>
    </FormProvider>
  )
}
