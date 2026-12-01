import { useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router'
import { Role } from 'core/roles'
import { Button } from '@/components/ui/button.tsx'
import { authClient, type SessionUser } from '../lib/auth-client.ts'
import { queryClient } from '../lib/query-client.ts'

export function NavBar({ user }: { user: SessionUser }) {
  const navigate = useNavigate()
  const [signingOut, setSigningOut] = useState(false)

  async function handleSignOut() {
    setSigningOut(true)
    try {
      await authClient.signOut()
      // Drop cached API data (e.g. the user list) so the next person on this browser can't see it.
      queryClient.clear()
      navigate('/login', { replace: true })
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <header className="border-b bg-background">
      <nav className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
        <div className="flex items-center gap-6">
          <Link to="/" className="font-semibold hover:text-foreground/80">
            Ticketing Tool
          </Link>
          {/* Only a convenience: /users is guarded by <RequireAdmin />, and admin APIs check the role on the server. */}
          {user.role === Role.admin && (
            <NavLink
              to="/users"
              className={({ isActive }) =>
                isActive ? 'text-sm font-medium text-foreground' : 'text-sm text-muted-foreground hover:text-foreground'
              }
            >
              Users
            </NavLink>
          )}
        </div>
        <div className="flex items-center gap-4">
          <span className="text-sm text-muted-foreground">{user.name}</span>
          <Button type="button" variant="outline" size="sm" onClick={handleSignOut} disabled={signingOut}>
            {signingOut ? 'Signing out…' : 'Sign out'}
          </Button>
        </div>
      </nav>
    </header>
  )
}
