import { useQuery } from '@tanstack/react-query'
import axios from 'axios'
import { Skeleton } from '@/components/ui/skeleton.tsx'
import { apiErrorMessage } from '../lib/api.ts'
import { authClient } from '../lib/auth-client.ts'

type Health = { status: string; database: string }

export function HomePage() {
  const { data: session } = authClient.useSession()
  const health = useQuery({
    queryKey: ['health'],
    queryFn: async ({ signal }) => {
      // A 503 still carries a JSON body describing what's down, so it counts as an answer, not an error.
      const { data } = await axios.get<Health>('/api/health', {
        signal,
        validateStatus: (status) => status < 300 || status === 503,
      })
      return data
    },
  })

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Welcome, {session?.user.name}</h1>
      <div className="text-sm text-muted-foreground">
        {health.isError ? (
          <p>API: unreachable ({apiErrorMessage(health.error)})</p>
        ) : health.data ? (
          <>
            <p>API: {health.data.status}</p>
            <p>Database: {health.data.database}</p>
          </>
        ) : (
          <div aria-busy="true" className="space-y-2 py-0.5">
            <span className="sr-only">Checking the API…</span>
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 w-28" />
          </div>
        )}
      </div>
    </div>
  )
}
