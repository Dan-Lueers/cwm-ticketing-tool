// Types for the jest-dom matchers added in testing-library.ts.
import type { TestingLibraryMatchers } from '@testing-library/jest-dom/matchers'
import type { expect } from 'bun:test'

declare module 'bun:test' {
  interface Matchers<T> extends TestingLibraryMatchers<ReturnType<typeof expect.stringContaining>, T> {}
  interface AsymmetricMatchers extends TestingLibraryMatchers<unknown, unknown> {}
}
