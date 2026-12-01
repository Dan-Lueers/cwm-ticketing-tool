/**
 * User roles, for code that can't import Prisma's generated enum (the client). Same shape as `Role` in
 * `server/src/generated/prisma/enums.ts`, the source of truth (`enum Role` in `schema.prisma`);
 * `server/src/roles.test.ts` fails if the two differ. Use `Role.admin`, never the string `'admin'`.
 */
export const Role = {
  admin: 'admin',
  agent: 'agent',
} as const

export type Role = (typeof Role)[keyof typeof Role]
