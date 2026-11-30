import { expect, test } from 'bun:test'
import { createUserSchema } from './users.ts'

const valid = { name: 'Carol Agent', email: 'carol@example.com', password: 'secret-password' }

/** The first error message for this input, or undefined if it's valid. */
const firstError = (input: unknown) => createUserSchema.safeParse(input).error?.issues[0]?.message

test('accepts valid input, trimming the name and trimming and lowercasing the email', () => {
  expect(createUserSchema.parse({ ...valid, name: '  Carol Agent ', email: ' Carol@Example.COM ' })).toEqual(valid)
})

test('accepts the shortest allowed name and password', () => {
  expect(firstError({ ...valid, name: 'Bob', password: '12345678' })).toBeUndefined()
})

test.each([
  ['name', 'Al', 'Name must be at least 3 characters'],
  ['name', '   Al   ', 'Name must be at least 3 characters'],
  ['name', 'x'.repeat(101), 'Name must be at most 100 characters'],
  ['email', 'not-an-email', 'Enter a valid email address'],
  ['password', '1234567', 'Password must be at least 8 characters'],
  ['password', 'x'.repeat(129), 'Password must be at most 128 characters'],
])('rejects %s %p', (field, value, message) => {
  expect(firstError({ ...valid, [field]: value })).toBe(message)
})

test('drops fields that are not in the schema (e.g. role)', () => {
  expect(createUserSchema.parse({ ...valid, role: 'admin' })).toEqual(valid)
})
