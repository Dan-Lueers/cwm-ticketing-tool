import { useId, useState } from 'react'
import { useFormContext } from 'react-hook-form'
import { Input } from '@/components/ui/input.tsx'
import { Label } from '@/components/ui/label.tsx'

/** The values both user forms hold (create: core's CreateUserInput; edit: UpdateUserFormValues, password may be ''). */
type UserFormValues = { name: string; email: string; password?: string }

/**
 * Name, email and password fields of the user forms ("New user" and "Edit user"). Must be inside a react-hook-form
 * `FormProvider`; validation comes from the form's resolver. `passwordHint` is shown under the password field (e.g.
 * "Leave blank to keep the current password").
 */
export function UserFormFields({ passwordHint }: { passwordHint?: string }) {
  const {
    register,
    formState: { errors },
  } = useFormContext<UserFormValues>()
  const id = useId()
  // Firefox and Chrome treat any form with a password field as a login form and fill in the saved sign-in (the
  // admin's own email and password), ignoring autocomplete="off". They skip forms whose password field is read-only,
  // so it stays read-only until the user focuses it (click or Tab). The fields mount each time the dialog opens, so
  // this starts over as read-only every time.
  const [passwordEditable, setPasswordEditable] = useState(false)

  /** aria-describedby for a field: its hint and/or error message, or undefined when it has neither. */
  const describedBy = (...ids: (string | false | undefined)[]) => ids.filter(Boolean).join(' ') || undefined

  return (
    <>
      <div className="space-y-2">
        <Label htmlFor={`${id}-name`}>Name</Label>
        <Input
          id={`${id}-name`}
          autoComplete="off"
          aria-invalid={!!errors.name}
          aria-describedby={describedBy(errors.name && `${id}-name-error`)}
          {...register('name')}
        />
        {errors.name && (
          <p id={`${id}-name-error`} className="text-sm text-destructive">
            {errors.name.message}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${id}-email`}>Email</Label>
        <Input
          id={`${id}-email`}
          type="email"
          autoComplete="off"
          aria-invalid={!!errors.email}
          aria-describedby={describedBy(errors.email && `${id}-email-error`)}
          {...register('email')}
        />
        {errors.email && (
          <p id={`${id}-email-error`} className="text-sm text-destructive">
            {errors.email.message}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${id}-password`}>Password</Label>
        <Input
          id={`${id}-password`}
          type="password"
          autoComplete="new-password"
          readOnly={!passwordEditable}
          onFocus={() => setPasswordEditable(true)}
          aria-invalid={!!errors.password}
          aria-describedby={describedBy(passwordHint && `${id}-password-hint`, errors.password && `${id}-password-error`)}
          {...register('password')}
        />
        {passwordHint && (
          <p id={`${id}-password-hint`} className="text-sm text-muted-foreground">
            {passwordHint}
          </p>
        )}
        {errors.password && (
          <p id={`${id}-password-error`} className="text-sm text-destructive">
            {errors.password.message}
          </p>
        )}
      </div>
    </>
  )
}
