import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import axios from 'axios'
import { useForm } from 'react-hook-form'
import { createUserSchema, type CreateUserInput } from 'core/users'
import { Button } from '@/components/ui/button.tsx'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog.tsx'
import { Input } from '@/components/ui/input.tsx'
import { Label } from '@/components/ui/label.tsx'
import { apiErrorMessage } from '../lib/api.ts'

const emptyValues: CreateUserInput = { name: '', email: '', password: '' }

/** "New user" button plus the dialog that creates an agent with `POST /api/users`. */
export function CreateUserDialog() {
  const [open, setOpen] = useState(false)
  // Firefox treats any form with a password field as a login form and fills in the saved sign-in (the admin's own
  // email and password), ignoring autocomplete="off". It skips forms whose password field is read-only, so the field
  // stays read-only until the user focuses it (click or Tab); after that it's an ordinary input.
  const [passwordEditable, setPasswordEditable] = useState(false)
  const queryClient = useQueryClient()
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateUserInput>({ resolver: zodResolver(createUserSchema), defaultValues: emptyValues })

  const createUser = useMutation({
    mutationFn: async (values: CreateUserInput) => {
      await axios.post('/api/users', values)
    },
    onSuccess: async () => {
      setOpen(false)
      await queryClient.invalidateQueries({ queryKey: ['users'] })
    },
  })

  // Awaiting the request keeps `isSubmitting` true until it's done, so the submit button stays disabled and a double
  // click can't send the user twice (handleSubmit doesn't block a second submit on its own). The error is shown from
  // `createUser.error`; it's caught here only because handleSubmit rethrows whatever this function throws.
  async function onSubmit(values: CreateUserInput) {
    await createUser.mutateAsync(values).catch(() => {})
  }

  // Every opening starts with an empty form and no error from last time.
  function handleOpenChange(next: boolean) {
    if (next) {
      reset(emptyValues)
      createUser.reset()
      setPasswordEditable(false)
    }
    setOpen(next)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={<Button />}>New user</DialogTrigger>
      <DialogContent>
        <form noValidate onSubmit={handleSubmit(onSubmit)} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>New user</DialogTitle>
            <DialogDescription>Creates an agent who can sign in with this email and password.</DialogDescription>
          </DialogHeader>

          {createUser.isError && (
            <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
              Couldn't create user: {apiErrorMessage(createUser.error)}
            </p>
          )}

          <div className="space-y-2">
            <Label htmlFor="new-user-name">Name</Label>
            <Input
              id="new-user-name"
              autoComplete="off"
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? 'new-user-name-error' : undefined}
              {...register('name')}
            />
            {errors.name && (
              <p id="new-user-name-error" className="text-sm text-destructive">
                {errors.name.message}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="new-user-email">Email</Label>
            <Input
              id="new-user-email"
              type="email"
              autoComplete="off"
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? 'new-user-email-error' : undefined}
              {...register('email')}
            />
            {errors.email && (
              <p id="new-user-email-error" className="text-sm text-destructive">
                {errors.email.message}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="new-user-password">Password</Label>
            <Input
              id="new-user-password"
              type="password"
              autoComplete="new-password"
              readOnly={!passwordEditable}
              onFocus={() => setPasswordEditable(true)}
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? 'new-user-password-error' : undefined}
              {...register('password')}
            />
            {errors.password && (
              <p id="new-user-password-error" className="text-sm text-destructive">
                {errors.password.message}
              </p>
            )}
          </div>

          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Creating…' : 'Create user'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
