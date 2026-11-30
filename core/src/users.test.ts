import { describe, expect, test } from 'bun:test'
import { createUserSchema, updateUserSchema } from './users.ts'

const valid = { name: 'Carol Agent', email: 'carol@example.com', password: 'secret-password' }

/** The first error message for this input, or undefined if it's valid. */
const firstError = (input: unknown) => createUserSchema.safeParse(input).error?.issues[0]?.message

test('accepts valid input, trimming the name and trimming and lowercasing the email', () => {
  expect(createUserSchema.parse({ ...valid, name: '  Carol Agent ', email: ' Carol@Example.COM ' })).toEqual(valid)
})

test('accepts the shortest allowed name and password', () => {
  expect(firstError({ ...valid, name: 'Bob', password: '12345678' })).toBeUndefined()
})

test('keeps the password exactly as typed, spaces inside included', () => {
  expect(createUserSchema.parse({ ...valid, password: 'correct horse battery' }).password).toBe('correct horse battery')
})

test.each([
  ['name', 'Al', 'Name must be at least 3 characters'],
  ['name', '   Al   ', 'Name must be at least 3 characters'],
  ['name', 'x'.repeat(101), 'Name must be at most 100 characters'],
  ['email', 'not-an-email', 'Enter a valid email address'],
  ['password', '1234567', 'Password must be at least 8 characters'],
  ['password', 'x'.repeat(129), 'Password must be at most 128 characters'],
  ['password', ' '.repeat(8), "Password can't start or end with a space"],
  ['password', '\t'.repeat(8), "Password can't start or end with a space"],
  ['password', ' secret-password', "Password can't start or end with a space"],
  ['password', 'secret-password ', "Password can't start or end with a space"],
])('rejects %s %p', (field, value, message) => {
  expect(firstError({ ...valid, [field]: value })).toBe(message)
})

test('drops fields that are not in the schema (e.g. role)', () => {
  expect(createUserSchema.parse({ ...valid, role: 'admin' })).toEqual(valid)
})

describe('updateUserSchema', () => {
  const firstUpdateError = (input: unknown) => updateUserSchema.safeParse(input).error?.issues[0]?.message

  test('a blank or missing password means "keep the current one" (undefined)', () => {
    expect(updateUserSchema.parse({ name: 'Carol Agent', email: 'carol@example.com', password: '' })).toEqual({
      name: 'Carol Agent',
      email: 'carol@example.com',
      password: undefined,
    })
    expect(updateUserSchema.parse({ name: 'Carol Agent', email: 'carol@example.com' }).password).toBeUndefined()
  })

  test('keeps a new password exactly as typed, and normalises name and email like createUserSchema', () => {
    expect(updateUserSchema.parse({ name: ' Carol ', email: ' Carol@Example.com ', password: 'new password' })).toEqual({
      name: 'Carol',
      email: 'carol@example.com',
      password: 'new password',
    })
  })

  test.each([
    ['name', 'Al', 'Name must be at least 3 characters'],
    ['email', 'not-an-email', 'Enter a valid email address'],
    ['password', '1234567', 'Password must be at least 8 characters'],
    ['password', 'x'.repeat(129), 'Password must be at most 128 characters'],
    ['password', ' '.repeat(8), "Password can't start or end with a space"],
  ])('rejects %s %p with the same message as createUserSchema', (field, value, message) => {
    expect(firstUpdateError({ ...valid, [field]: value })).toBe(message)
    expect(firstError({ ...valid, [field]: value })).toBe(message)
  })

  test('drops fields that are not in the schema (e.g. role)', () => {
    expect(updateUserSchema.parse({ ...valid, role: 'admin' })).toEqual(valid)
  })
})
