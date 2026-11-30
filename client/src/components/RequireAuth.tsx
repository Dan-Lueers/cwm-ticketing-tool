import { Navigate, Outlet } from 'react-router'
import { Skeleton } from '@/components/ui/skeleton.tsx'
import { authClient } from '../lib/auth-client.ts'
import { NavBar } from './NavBar.tsx'

/** Layout route for signed-in pages: redirects to /login without a session, otherwise renders the nav bar. */
export function RequireAuth() {
  const { data: session, isPending } = authClient.useSession()

  if (isPending) {
    // Same layout as below (nav bar + page) so nothing jumps when the session arrives.
    return (
      <div className="min-h-screen bg-muted" aria-busy="true">
        <span className="sr-only">Loading…</span>
        <header className="border-b bg-background">
          <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-7 w-20" />
          </div>
        </header>
        <main className="mx-auto max-w-5xl space-y-4 px-4 py-8">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-40" />
        </main>
      </div>
    )
  }
  if (!session) {
    return <Navigate to="/login" replace />
  }

  return (
    <div className="min-h-screen bg-muted">
      <NavBar user={session.user} />
      <main className="mx-auto max-w-5xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  )
}
