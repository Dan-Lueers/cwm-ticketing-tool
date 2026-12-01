// Errors from user management. Kept apart from users.ts so the routes (and their tests) don't load the auth config.

/** Thrown by `createUser` when a user with that email already exists. */
export class EmailTakenError extends Error {
  constructor() {
    super('A user with this email already exists')
  }
}

/** Thrown by `updateUser` when there's no user with that id. */
export class UserNotFoundError extends Error {
  constructor() {
    super('User not found')
  }
}

/** Thrown by `deleteUser` for an admin: admins can't be deleted. */
export class AdminDeletionError extends Error {
  constructor() {
    super("Admins can't be deleted")
  }
}
