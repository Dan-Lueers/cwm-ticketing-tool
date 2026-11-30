import axios from 'axios'

/**
 * A readable message for a failed API request: the server's `{ error }` message when there is one (API errors
 * are JSON), otherwise axios's own message (e.g. "Network Error").
 */
export function apiErrorMessage(err: unknown): string {
  if (axios.isAxiosError<{ error?: string }>(err)) {
    return err.response?.data?.error ?? err.message
  }
  return err instanceof Error ? err.message : String(err)
}
