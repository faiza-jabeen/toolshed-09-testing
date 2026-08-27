# Toolshed â€” testing across the stack

Task 09 of the Neurofive Solutions Full Stack Web Development internship:
*Testing across the stack.*

The task 06 application, put under test at three levels.

| Layer | Tool | Count | Runs in |
|---|---|---|---|
| **Backend** | `node:test` + supertest | **26** | ~1.5s |
| **Frontend** | Vitest + React Testing Library | **23** | ~5s |
| **End to end** | Playwright | **2 journeys** | ~15s |

The brief asked for 5 + 5 + 1. There are 49 assertions-level tests and 2 real
browser journeys.

---

## The tests found three real bugs

This is the part worth reading. All three were in code that **built cleanly and
looked fine**:

**1. `createdAt` was silently dropped.** The column existed, the API selected it,
and the row mapper left it out â€” so every tool came back without a creation date.
Caught by `assert.ok(res.body.data.createdAt)` in the create test.

**2. Infinite render loop.** Zustand v5 compares selector output with `Object.is`.
`selectVisibleTools` built a **new array on every call**, so it looked "changed"
on every read â†’ re-render â†’ read â†’ *Maximum update depth exceeded*. Invisible
until something actually rendered the component, which no build step does. Fixed
with `useShallow`.

**3. The API envelope was unwrapped twice.** `api()` already returns
`payload.data`, but the store then did `const { data } = await api('/tools')` â€”
destructuring `.data` off an array, which is `undefined`. The catalogue would
have been permanently empty in the browser.

A fourth issue was hardened along the way: `adopt()` would flip the session to
`authenticated` with a malformed payload, leaving every consumer reading
`user.name` off `undefined`. It now refuses and clears instead.

**All three fixes were applied back to task 06 as well**, since that is where the
code originated.

## Backend â€” `server/test/`

```bash
cd server && npm test
```

Node's built-in runner, no Jest. Supertest calls `createApp()` in-process, so
there is no port to bind and no server to start â€” which is why the whole suite
runs in about a second.

Each file gets **its own throwaway SQLite database** in `os.tmpdir()` and its own
freshly generated token secrets. Those are set *before* `src/index.js` is
imported, because `db.js` and `tokens.js` read `process.env` at module load â€”
hence the dynamic `import()` in `helpers.js`.

Happy paths and failure cases, roughly half and half:

| | |
|---|---|
| **Tools** | public read Â· category filter Â· asset-tag search Â· keeper create 201 Â· tag upper-cased Â· anonymous write 401 Â· member write 403 Â· **all five invalid fields reported at once** Â· duplicate tag 409 not 400 Â· deposit ceiling Â· partial patch leaves other fields alone Â· empty patch 400 Â· patch missing id 404 Â· delete then 404 |
| **Auth** | signup 201 with an **HttpOnly** cookie Â· new accounts are never keepers Â· **no password or bcrypt hash anywhere in the response** Â· weak password 400 Â· duplicate email 409 case-insensitively Â· login 200 Â· **wrong password and unknown email give an identical message** Â· refresh rotates so a **replayed token 401s** Â· logout revokes server-side Â· tampered token 401 Â· missing header 401 Â· malformed header 401 not 500 Â· **forged token 401** |

## Frontend â€” `client/src/**/__tests__/`

```bash
cd client && npm test          # or npm run coverage
```

Tests query by **role and label**, never by class name or test id. If
`getByRole('button', { name: /retire/i })` finds it, so will a screen reader â€”
the test and the accessibility check are the same assertion.

Zustand stores are module singletons, so `src/test/setup.js` snapshots and
restores all three before every test. Without that, tests pass alone and fail in
a suite â€” the classic shared-state trap.

- **`ToolRow`** (10) â€” rendering, the notes fallback, **status shown in words not
  only colour**, three permission levels, the store called with the right
  arguments, the button label naming its *destination* rather than the current
  state, both buttons disabled while busy, and **one busy row not disabling
  another**.
- **`AddToolForm`** (7) â€” hidden from members and visitors, values trimmed,
  upper-cased and coerced to a number before sending, form cleared on success,
  and **the user's input preserved when the server rejects it** (losing what
  someone typed is the cardinal sin of forms).
- **`Catalogue`** (6) â€” full-page integration with only `fetch` stubbed:
  skeleton â†’ data, empty catalogue vs. **filtered-to-nothing getting a
  different message**, clearing filters, failure â†’ retry â†’ recovery, and the
  stats agreeing with the grid.

The `fetch` mock returns a real **401** for an anonymous `/auth/refresh`, because
that is what production does. A mock kinder than production hides bugs â€” which
is how bug 4 above was found.

**Coverage: 86% of statements.** The gaps are deliberate: `main.jsx` is a
three-line bootstrap, and `SessionBar`'s sign-in path is covered by the E2E test
against the real API rather than mocked twice.

## End to end â€” `client/e2e/`

```bash
cd client && npx playwright install chromium   # once
npm run e2e
```

Playwright boots the **real API and the real Vite server** â€” `webServer` in the
config starts both â€” and drives Chromium. No mocks at any level.

**Journey 1, the keeper's Saturday:** load â†’ confirm the actions are absent when
signed out â†’ sign in â†’ add a tool â†’ see the toast â†’ lend it â†’ search for it â†’
search for nothing and get the empty state â†’ clear â†’ retire it â†’ **assert the
stats counter dropped by exactly one** â†’ sign out â†’ confirm the actions are gone.

**Journey 2, permissions for real:** a member signs in and the add form and row
actions are genuinely absent, not merely hidden by CSS.

## Test data

`src/test/factories.js`. A test writes `aTool({ status: 'out' })` and says only
what it cares about; everything else is a sensible default. Literal objects in
every test mean a schema change breaks forty files.

## Running everything

```bash
cd server && npm test        # 26
cd ../client && npm test     # 23
npm run e2e                  # 2 journeys
npm run coverage             # HTML report in coverage/
```

CI order: backend â†’ frontend â†’ E2E. Fastest and most specific first, so a
failure points at the smallest possible surface.

