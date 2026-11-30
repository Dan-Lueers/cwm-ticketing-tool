// Shared render helper for component tests.
import { QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactElement, ReactNode } from 'react'
import { createQueryClient } from '../src/lib/query-client.ts'

/**
 * Renders `ui` inside a QueryClientProvider with a fresh query client that has the app's real defaults (e.g. the
 * retry rules), so tests never share cached data. Retries happen without waiting, to keep tests fast.
 * Returns Testing Library's render result plus the `queryClient`.
 */
export function renderWithQueryClient(ui: ReactElement) {
  const queryClient = createQueryClient()
  queryClient.setDefaultOptions({
    ...queryClient.getDefaultOptions(),
    queries: { ...queryClient.getDefaultOptions().queries, retryDelay: 0 },
  })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  return { ...render(ui, { wrapper }), queryClient }
}
