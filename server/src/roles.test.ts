import { expect, test } from 'bun:test'
import { Role as CoreRole } from 'core/roles'
import { Role as PrismaRole } from './generated/prisma/enums.ts'

test("core's Role (used by the client) matches the Prisma enum", () => {
  expect(CoreRole).toEqual(PrismaRole)
})
