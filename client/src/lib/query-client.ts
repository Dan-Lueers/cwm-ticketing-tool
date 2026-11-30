import { QueryClient } from '@tanstack/react-query'
import axios from 'axios'

/** A QueryClient with the app's defaults. The app uses `queryClient` below; tests create a fresh one each. */
export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Retrying a 4xx (401, 403, 404, validation) gives the same answer; only retry network errors and 5xx.
        retry: (failureCount, error) => {
          const status = axios.isAxiosError(error) ? error.response?.status : undefined
          if (status !== undefined && status < 500) return false
          return failureCount < 2
        },
      },
    },
  })
}

/**
 * The app's TanStack Query client (client-only app, so one instance for the page is fine).
 * Cleared on sign-out (NavBar.tsx) so the next user on this browser never sees the previous user's data.
 */
export const queryClient = createQueryClient()
