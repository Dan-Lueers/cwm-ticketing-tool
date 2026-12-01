# Ticketing Tool

AI-powered support ticketing system: reads support emails, answers the ones the knowledge base covers automatically,
and leaves the rest for human agents. Demo/tutorial project, not used with real customers.

- What it does: [project-scope.md](project-scope.md)
- Stack and design decisions: [tech-stack.md](tech-stack.md)
- Phased task list: [implementation-plan.md](implementation-plan.md). Tick tasks off as they're completed.

## Documentation: always use Context7

Use the Context7 MCP to fetch current documentation before writing or changing code that uses a library, framework,
CLI or API, even well-known ones. Versions in this project are recent (Bun 1.4, Express 5, Vite 8, React 19,
TypeScript 7), so training data is often out of date.

1. Resolve the library ID with `resolve-library-id` (or use one from the table below).
2. Query with `query-docs`, one concept per query, passing `language: "TypeScript"`.
3. Prefer a version-specific ID matching the version in `package.json` when one exists.

| Library | Context7 ID |
|---|---|
| Bun (runtime, `bun test`, workspaces) | `/oven-sh/bun` |
| Express 5 | `/expressjs/express/v5.3.0` |
| Vite | `/vitejs/vite` |
| Prisma ORM 7 | `/prisma/orm/7.10.1` (guides: `/prisma/web`) |
| Better Auth 1.7 | `/better-auth/better-auth/v1.7.15` |
| React Router 8 (declarative mode) | `/remix-run/react-router` |
| Tailwind CSS 4 | `/tailwindlabs/tailwindcss.com` |
| React Hook Form 7 | `/react-hook-form/documentation` |
| Hook Form resolvers (`zodResolver`) | `/react-hook-form/resolvers` |
| Zod 4 | `/colinhacks/zod` |
| shadcn/ui (Base UI, `base-nova` style) | `/shadcn-ui/ui` |
| Playwright (`@playwright/test`) | `/microsoft/playwright` |
| Axios (client API calls) | `/axios/axios` |
| React Testing Library (component tests) | `/testing-library/react-testing-library` |
| jest-dom matchers (v8) | `/testing-library/jest-dom` |
| TanStack Query (`@tanstack/react-query` 5) | `/tanstack/query` |

Add libraries to this table as they're introduced (pg-boss, Anthropic SDK, ...).

**Prisma: stay on version 7.** npm's `latest` tag is Prisma 8 ("Prisma Next"), a rewrite with no `schema.prisma`,
`generate` or `migrate dev`. Many current Prisma docs describe 8; only follow docs for Prisma 7.

## Commands (run from the repo root)

| Command | What it does |
|---|---|
| `bun install` | Install dependencies for all workspaces |
| `bun run dev` | Start client (http://localhost:5173) and server (http://localhost:3000) with reload |
| `bun run test` | `core` tests, then server tests, then client component tests (`bun test` in each) |
| `bun run test:client` | Client component tests only (more options: "Component tests" below) |
| `bun run test:e2e` | End-to-end tests (Playwright) against the test database |
| `bun run typecheck` | Type-check `core`, the server and e2e, and build the client |
| `bun run lint` | Lint the client (oxlint) |
| `bun run build` | Build the client into `client/dist` |

Database commands (run from `server/`):

| Command | What it does |
|---|---|
| `bun run db:migrate --name <change>` | Create and apply a new migration in development |
| `bun run db:deploy` | Apply pending migrations (deploys, CI) |
| `bun run db:status` | Show migration status |
| `bun run db:seed` | Create the user from `ADMIN_EMAIL` / `ADMIN_PASSWORD` if missing (idempotent) |
| `bun run db:generate` | Regenerate the Prisma Client (after every schema change; `migrate dev` doesn't) |
| `bun run db:studio` | Open Prisma Studio |

## Layout

```
core/     Code shared by client and server: Zod schemas, the Role enum (TypeScript source, no build step)
client/   React + TypeScript (Vite)
server/   Express 5 + TypeScript, run directly by Bun (no build step)
e2e/      Playwright end-to-end tests (tests in e2e/tests/)
```

## End-to-end tests (Playwright)

Playwright tests live in `e2e/tests/`. How they're written, run and set up (separate `ticketing-tool-test`
database, own ports) is in `.claude/agents/e2e-test-writer.md`.

- **Delegate e2e test work to the `e2e-test-writer` subagent:** adding, extending or fixing tests in `e2e/`. Don't
  write Playwright tests in the main session.
- **When:** when asked, and after finishing a user-visible feature whose implementation-plan task or "Done when"
  describes a flow (log in, admin creates agent, ticket reply, ...). Ask before starting it if the user didn't.
- **What to tell it:** the flow or feature to cover, the routes, pages and API endpoints involved, which roles
  should and shouldn't have access, and anything not built yet that it should leave out. It starts cold: it
  doesn't see this conversation.
- **Afterwards:** relay its report. It only changes `e2e/`; app bugs come back as `test.fixme()` tests and missing
  pieces (endpoints, accessible names, mocks) as a list. Fix those in the app, then have it remove the `fixme` and
  rerun.

## Component tests (React Testing Library)

Client components are tested with React Testing Library under `bun test`, in a happy-dom browser environment,
without a server or database. Write these in the main session (unlike e2e tests). Reference example:
`client/src/pages/UsersPage.test.tsx`.

**When:** for every page or component that fetches data or has logic (states, conditional rendering, forms), in the
same change that adds or alters it. Pure layout wrappers don't need one. Cross-page flows, real sessions and role
redirects are e2e territory, not component tests.

**Running**

| Command | Where | What it does |
|---|---|---|
| `bun run test:client` | repo root | All component tests, once |
| `bun run test` | repo root | Server tests, then component tests |
| `bun run test` | `client/` | All component tests, once |
| `bun run test:watch` | `client/` | Reruns on every save (long-running; run it in the background or leave it to the user) |
| `bun test src/pages/UsersPage.test.tsx` | `client/` | One file; add `-t "<name part>"` for matching tests only |

Always run tests from `client/` (or via the scripts): `client/bunfig.toml` holds the preloads, and `bun test` from
anywhere else runs without a DOM. After changing tests, also run `bun run typecheck` (it type-checks the tests via
`client/tsconfig.test.json`) and `bun run lint`.

**Setup (already in place, don't duplicate)**
- `client/bunfig.toml` preloads `client/test/happydom.ts` (browser globals) and then
  `client/test/testing-library.ts` (jest-dom matchers like `toBeInTheDocument`, `cleanup()` after each test).
  happy-dom must stay first.
- `client/test/matchers.d.ts` types the jest-dom matchers for `bun:test`.
- `client/tsconfig.test.json` is the only client config with Bun's types; `tsconfig.app.json` excludes
  `*.test.ts(x)`, so test-only APIs can't leak into app code.
- Shared test helpers go in `client/test/` (not `src/`, which is the app build), e.g. `client/test/render.tsx`.

**Writing tests**
- File: `*.test.tsx` next to the component; imports from `bun:test` (`test`, `expect`, `spyOn`, `afterEach`), never
  Vitest or Jest.
- Render with `renderWithQueryClient(<Component />)` from `client/test/render.tsx`: a fresh query client per test
  with the app's real defaults (retry rules from `createQueryClient()`) and no delay between retries. It returns
  Testing Library's render result plus `queryClient`. Components that use routing also need a `MemoryRouter`
  around them; extend the helper rather than wrapping by hand in each file.
- Fake the server, never hit a real one: `spyOn(axios, 'get')` (or `post`/`patch`) with `mockImplementation`, and
  restore it in `afterEach`. Resolve with `{ data, status }`; reject with an `AxiosError` carrying a `response`
  (`status`, `data: { error }`) to mimic an API error, or `new AxiosError('Network Error', AxiosError.ERR_NETWORK)`
  for an unreachable server. A promise that never settles keeps a query loading.
- Assert the request too: URL, body, and that the `signal` is passed (`expect.any(AbortSignal)`).
- Query like a user: `getByRole` / `findByRole` (with `name`), `getByText`, `within(row)`. Use `findBy...` (async)
  for anything that appears after data loads, and `queryBy...` with `.not.toBeInTheDocument()` for absence.
  - Exception: skeletons have no role or text, so check them with
    `container.querySelectorAll("[data-slot='skeleton']")` (count them, and check none remain after loading).
- Cover every state the component renders: loading (skeleton, `aria-busy`, the `sr-only` label), success (actual
  values, in order), empty, and errors (server `{ error }` message in the `role="alert"`, network error). For data
  pages, also check the retry rules: a 4xx is requested once, a 5xx is retried.
- For user interaction use `fireEvent` from `@testing-library/react` (add `@testing-library/user-event` when forms
  arrive, and note it in the Context7 table).
- Dates and numbers: build the expected string with the same `Intl` formatter as the component, not a hard-coded
  locale string.

**Checking a test is real:** after writing one, break the behaviour it covers (e.g. remove the skeleton, change the
retry rule) and confirm it fails, then restore the code and confirm it passes. A test that can't fail proves
nothing.

## Shared Zod schemas (`core/`)

Validation rules for data the client sends to the API are defined **once**, as Zod schemas in the `core` workspace
package, and imported by both sides. Never copy a schema into the client or server. Example: `createUserSchema` in
`core/src/users.ts`, used by `POST /api/users` (`server/src/app.ts`) and `UserFormDialog.tsx`.

**Defining a schema**
- One file per resource in `core/src/` (`users.ts`, later `tickets.ts`, ...), imported as `core/<file>` without
  extension (`import { createUserSchema } from 'core/users'`); `core/package.json` maps `./*` to `./src/*.ts`.
- Name schemas after the request: `createUserSchema`, `updateUserSchema`. Export the type next to it with
  `z.infer` (`export type CreateUserInput = z.infer<typeof createUserSchema>`) and use that type on both sides
  instead of writing it again.
- Write the user-facing message on every rule (`.min(3, 'Name must be at least 3 characters')`). The form shows it
  under the field, and the API returns the same text as `{ error }`.
- Normalise in the schema (`.trim()`, `.toLowerCase()` for emails), so client and server store the same value.
- Build related schemas from the same field rules (`name`, `email`, `password` consts in `core/src/users.ts`), so
  create and update can't drift apart.
- A form field that may stay blank to mean "unchanged" (the edit form's password) is `''` in the form and parses
  to `undefined` (`.optional().transform(v => v === '' ? undefined : v).pipe(rule.optional())`). Export both types:
  `z.input` for the form values and `z.output` for what the server gets (`UpdateUserFormValues` / `UpdateUserInput`).
- `core` is plain TypeScript run by both Vite and Bun: only import `zod` (and other files in `core`). Nothing from
  Prisma, Express, Better Auth, React or the DOM, and no server secrets, since it ships in the client bundle.
- Test the rules in `core/src/<file>.test.ts` (`bun test`): accepted boundaries, each rejected value with its
  message, and the normalisation.

**Server**
- Validate the request body with `schema.safeParse(req.body)` in the route; on failure answer
  `400 { error: parsed.error.issues[0]?.message }` and don't call the handler's dependency. Pass `parsed.data` on
  (trimmed, normalised, unknown fields such as `role` dropped), never `req.body`.
- Rules that need the database (unique email, ...) stay on the server, not in the schema; answer them with their
  own status (409).

**Client**
- Forms use the same schema with React Hook Form: `useForm<CreateUserInput>({ resolver: zodResolver(createUserSchema) })`.
  When input and output types differ, pass both: `useForm<UpdateUserFormValues, unknown, UpdateUserInput>(...)`.
- Creating and editing share one dialog: `UserFormDialog` (`client/src/components/UserFormDialog.tsx`), with the
  fields in `UserFormFields`. Deleting asks for confirmation in `DeleteUserDialog` (an alert dialog: no closing on
  an outside click). `UsersPage` renders each dialog once and drives both with a single state,
  `{ open, action: 'create' | 'edit' | 'delete', user? }`; the "New user" and row buttons only set that state.
  Closing changes only `open`, so the content stays right while it animates out. Follow this for other pages: one
  dialog of each kind per page, not one per row, and one state for all of them.
  The submit handler gets the parsed (trimmed, normalised) values; send those to the API.
- Server-only errors (409, network) come back through the mutation and are shown with `apiErrorMessage`.

## Conventions

- **Bun, not npm/node.** Use `bun add`, `bun run`, `bun test`. One lockfile (`bun.lock`) at the root; add
  dependencies from inside the workspace folder (`cd server && bun add ...`). Workspaces: `core`, `client`,
  `server`, `e2e`; client and server depend on `core` with `"core": "workspace:*"`.
- **Tests use `bun test`** (`import { test, expect } from 'bun:test'`), not Vitest or Jest. Test files sit next to the
  code as `*.test.ts`.
- **Client component tests** use React Testing Library under `bun test`; see "Component tests" above.
- **Server structure:** `server/src/app.ts` builds the Express app (`createApp()`); `server/src/index.ts` only starts
  it. Tests start their own instance on a random port.
- **Express 5** forwards errors from async handlers to the error middleware automatically; no try/catch wrappers.
  API errors are JSON (`{ error: string }`).
- **Client data fetching: TanStack Query + axios**, never `fetch` or `useEffect` + `useState`. Details in
  "Client data fetching" below.
- **API paths are relative** (`/api/...`). Vite proxies them in development; in production Express serves the
  client, so it's the same origin. Don't add CORS (cookie sessions make permissive CORS unsafe).
- **Database:** local PostgreSQL, database `ticketing-tool`, URL in `server/.env` (`DATABASE_URL`). Versioned
  migrations from the first table (Prisma Migrate). Never `prisma db push`, never create tables at runtime, and never
  edit an applied migration. See tech-stack.md → Database.
- **Prisma setup:** config in `server/prisma.config.ts`, schema in `server/prisma/schema.prisma`, client generated to
  `server/src/generated/prisma` (gitignored). Import the shared client from `server/src/db/prisma.ts`; it uses the
  `@prisma/adapter-pg` driver adapter.
- **Running Prisma CLI:** always through the `db:*` scripts. Prisma 7 doesn't load `.env`, and Bun doesn't auto-load
  it for package binaries, so the scripts pass `--env-file=.env`.
- **Dependencies are injected into `createApp()`** (e.g. `checkDatabase`) so route tests can run without a database.
  Tests that need the real database (like `src/db/prisma.test.ts`) use `DATABASE_URL`.
- **UI components: shadcn/ui** (Base UI primitives, default Nova theme, config in `client/components.json`). Add
  components with `cd client && bunx --bun shadcn@latest add <name>`; they land in `client/src/components/ui/`.
  Client code can import via the `@/` alias (`@/components/ui/button.tsx`).
- **Styling: use the shadcn theme, not fixed colors.** Build UI from the components in `client/src/components/ui/`
  and the theme tokens (`bg-background`, `bg-muted`, `text-muted-foreground`, `text-destructive`, `border`, ...),
  never hard-coded palette classes like `bg-blue-600` or `text-gray-700`; those bypass the theme and dark mode. The
  theme's CSS variables live in `client/src/index.css`.
- TypeScript is strict on both sides. Imports use explicit `.ts`/`.tsx` extensions.

## Client data fetching

Every call to our own API goes through TanStack Query, and every HTTP request inside it is made with axios. The
exception is Better Auth (sign-in, sign-out, session): use `authClient`, not axios. Example: `client/src/pages/UsersPage.tsx`.

**TanStack Query** (`@tanstack/react-query` 5)
- Reads use `useQuery`; writes (create, update, delete) use `useMutation`. Never load server data with
  `useEffect` + `useState`.
- One shared client: `queryClient` from `client/src/lib/query-client.ts`, provided in `client/src/main.tsx`. Don't
  create another `QueryClient`.
- Query keys are arrays starting with the resource name, plus any parameters: `['users']`, `['tickets', { status }]`,
  `['tickets', id]`. Use the same key wherever the same data is read.
- After a mutation succeeds, invalidate the queries it changed (`queryClient.invalidateQueries({ queryKey: ['users'] })`)
  instead of updating state by hand.
- Render all three states from the query: `isPending` (a `Skeleton` from `@/components/ui/skeleton.tsx` shaped like
  the content, never a "Loading…" message; keep headings and table headers visible, mark the region `aria-busy`
  and add a `sr-only` loading label), `isError` (message from
  `apiErrorMessage(query.error)`, `role="alert"`, `text-destructive`), and `isSuccess`, including an empty state.
- Retries: the shared client retries network errors and 5xx at most twice and never retries 4xx (401/403/404 won't
  change). Don't override this per query without a reason.
- The cache is cleared on sign-out (`queryClient.clear()` in `NavBar.tsx`) so the next user on the browser can't see
  the previous user's data. Any other sign-out path must do the same.

**Axios**
- Call axios only inside a `queryFn` or `mutationFn`, not directly in components or effects.
- Use the default `axios` import with relative paths (`axios.get('/api/users')`); no `baseURL`, no
  `withCredentials` (same origin, cookies are sent anyway).
- Type the response (`axios.get<{ users: UserListItem[] }>(...)`) and return just the data the component needs.
- In a `queryFn`, pass TanStack Query's `signal` to axios (`({ signal }) => axios.get(url, { signal })`), so leaving
  the page cancels the request.
- Axios rejects non-2xx responses; only use `validateStatus` when a non-2xx status still carries an answer (the
  health check's 503).
- Show errors with `apiErrorMessage(err)` from `client/src/lib/api.ts`. It returns the server's `{ error }` message,
  or axios's own message (e.g. "Network Error").
- Response types are written in the client by hand from the server's types (e.g. `UserListItem` in
  `server/src/users/users.ts`); dates arrive as ISO strings, not `Date`.

## Authentication

Better Auth with email/password, sessions stored in PostgreSQL. Design and reasons: tech-stack.md → Authentication.

**Server**
- Config: `server/src/auth/auth.ts` (`auth`, `Session` type). Rate limiting is on only when
  `NODE_ENV=production`, so every deploy must set it. No `cookieCache` or `secondaryStorage`: every request
  checks the database, so signing out takes effect immediately. Keep it that way.
- Better Auth's handler serves everything under `/api/auth/*` and is mounted **before** `express.json()` (it reads the
  raw body). Our own endpoints never go under `/api/auth` (e.g. the current user is `GET /api/me`).
- Protect routes with `requireAuth(getSession)` from `server/src/auth/require-auth.ts`: 401 JSON without a session,
  otherwise sets `req.user` / `req.session` (types in `server/src/types/express.d.ts`, inferred from the auth config).
- `authHandler` and `getSession` are injected into `createApp()`, like `checkDatabase`; route tests can pass a fake
  `getSession`. `server/src/auth/auth.test.ts` signs in for real against the database.
- **No public sign-up** (`disableSignUp: true`). Users are created on the server with `ensureUser()` from
  `server/src/db/seed.ts` (the seed, tests, later user management), never via `auth.api.signUpEmail`.
- **Roles:** `admin` / `agent`, the Prisma enum `Role` in `user.role` (default `agent`). The field has
  `input: false`, so only server code can set it, never a request body.
- **Never write a role as a string** (`'admin'`, `'agent'`), in app code or tests, on either side. Compare and set
  roles with the `Role` enum (`user.role === Role.admin`, fixtures with `role: Role.agent`):
  - Server: `import { Role } from '../generated/prisma/enums.ts'` (generated from `enum Role` in `schema.prisma`,
    the source of truth).
  - Client: `import { Role } from 'core/roles'`. The client can't import Prisma's generated code, so `core/src/roles.ts`
    repeats the enum in the same shape (a const object plus a type of the same name). `server/src/roles.test.ts`
    fails if the two differ: when adding a role, add it to `schema.prisma` (plus a migration), `core/src/roles.ts`,
    and the `type` list in `client/src/lib/auth-client.ts`.
- **Auth tables are Prisma migrations too.** After changing the auth config (fields, plugins), run `bunx auth
  generate`, keep `role Role` (it writes `role String`), then `bun run db:migrate --name <change>`. Never
  `auth migrate`.
- CSRF origin checks stay on. In development `trustedOrigins` contains the Vite origin (`http://localhost:5173`); in
  production the client is same-origin.
- Env vars in `server/.env` (see `.env.example`): `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, and `ADMIN_EMAIL` /
  `ADMIN_PASSWORD` for the seed.

**Client**
- Use the shared `authClient` from `client/src/lib/auth-client.ts` (no `baseURL`: same origin, default base path
  `/api/auth`). `authClient.useSession()` for the session, `authClient.signIn.email()` / `authClient.signOut()`;
  `SessionUser` is the user type.
- Signed-in pages go inside the `<RequireAuth />` layout route in `client/src/App.tsx`, which redirects to `/login`
  without a session and renders the nav bar. `/login` redirects to `/` when already signed in.
- Admin-only pages go inside the `<RequireAdmin />` layout route (nested in `<RequireAuth />`), which sends
  non-admins to `/`. Admin-only nav links check `user.role === Role.admin` in `NavBar.tsx`.
- Hiding a page in the client is not security: admin-only API routes still need a server-side role check.

**Deleted users (soft delete)**
- Deleting a user sets `user.deletedAt` (`deleteUser` in `server/src/users/users.ts`) and removes their sessions;
  the row stays. Admins can't be deleted.
- Every query for "current" users must filter `deletedAt: null` (the list, editing, and anything new like ticket
  assignment). Treat a deleted user as not found (404).
- Sign-in is refused in `databaseHooks.session.create.before` in `auth.ts`, with the same 401 as a wrong password.
- A deleted user's email stays taken (unique index), so it can't be used for a new user.
