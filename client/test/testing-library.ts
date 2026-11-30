// Adds jest-dom's matchers (toBeInTheDocument, toHaveAttribute, ...) to bun:test's expect and unmounts rendered
// components after each test. Preloaded via bunfig.toml, after happydom.ts.
import { afterEach, expect } from 'bun:test'
import { cleanup } from '@testing-library/react'
import * as matchers from '@testing-library/jest-dom/matchers'

expect.extend(matchers)

afterEach(() => {
  cleanup()
})
