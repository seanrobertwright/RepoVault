# Moving a route area to Rust

How to move a group of API routes from Next.js to the Rust server. It follows the move of collections and tags (#52), the first area moved. Each route keeps exactly one live implementation: a TypeScript handler goes in the same commit as its Rust port.

## 1. Find the area

- List the handlers under `src/app/api/` that belong together, including the page endpoints under `src/app/api/pages/` that read the same data. Collections and tags were the `collections`, `tags`, `repos/[id]/collections` and `repos/[id]/tags` handlers, and the two collection pages.
- Find their callers in the UI. A handler that nothing calls is deleted, not ported.
- Find the tests that import those handlers, such as `src/__tests__/owner-checks/*.test.ts` and `src/app/api/**/__tests__/*.test.ts`. They go when the handlers go.

## 2. Make the contract cases complete, on Next.js

- Every handler needs the four kinds of case in `contract/harness/kinds.mjs`. `npm run contract:coverage` says which are missing.
- Read each test that will be deleted, and check that a contract case shows what it shows. Where none does, add one. A case can add rows with `sql`, for example another user's tag on a repo.
- A handler that changes something at GitHub names, in each of its cases' `upstream` requests, the JSON `body` that GitHub must get, as `contract/cases/manage.ts` does.
- A `GET` that keeps derived data in a table of the user's own, as the thumbnail handler keeps `Repo.thumbnailUrl`, can't have a golden case for that step, because `get-may-change.json` allows whole tables. Show it in a test file of its own, as `contract/thumbnail.test.ts` does.
- Record the new cases on Next.js with `npm run contract -- -t "<part of their names>" -u`. Vitest cuts a long case name short, so match its start.
- Commit the cases and their golden files on their own, before any Rust.

## 3. Write the Rust

- `crates/core`: a module for the area, with methods on `Database` that take the user's ID. Every query on user-owned data names the user in its `WHERE` clause, so another user's item is treated as missing. A rule such as "names are unique" is the database's: insert, and turn a unique-index error into the answer for a used name, rather than looking first.
- The request and response types live next to that code, deriving `serde` and `specta::Type`. Times are `date::Timestamp`, except a time passed on from GitHub unchanged, such as a notification's `updated_at`. That stays GitHub's text, because `Timestamp` writes milliseconds and the Next.js answer didn't. Numbers are `i32`, because the generated TypeScript has no 64-bit integers. A number that can pass 32 bits but stays below 2^53, such as a GitHub ID or a time in seconds since 1970, is an `i64` marked `#[specta(type = i32)]`: its TypeScript type is `number`, which holds it whole, and it is sent whole.
- A handler that asks GitHub gets the user's client from `GitHub::as_user` in `crates/core/src/github`, which has the time limit, the rate-limit waits, the redirect rule and the per-user cache. `None` means the user has no token, and the answer is `github_reauth_required`. It reads with `get`, `get_all_pages`, `get_all_pages_of` and `get_cached`, sends a change with `send_json` (which reads GitHub's JSON answer) or `change` (which doesn't), and asks GitHub's GraphQL API with `graphql`. `crates/server/src/github_handler.rs` has what these handlers share: `as_user`, which answers `github_reauth_required` for that `None`, `failed` for GitHub's refusals, `answer`, which sends GitHub's result as JSON, and checks such as `number` and `is_name`. A change, such as a `POST`, is sent again to a renamed repo's new address only when GitHub answers `307` or `308`. Where GitHub answers with a redirect to a signed address on another site, as for a repo's tarball or a job's log, `AsUser::redirect` gives that address, and `GitHub::download` (to a file) or `GitHub::download_bytes` fetches it without the token. The code browsing handlers in `crates/server/src/code.rs` show the rest, the issue and pull request handlers in `crates/server/src/issues.rs` and `crates/server/src/pulls.rs` show a change, and the GitHub Actions handlers in `crates/server/src/actions.rs` show a redirect.
- Add each `GET` route that asks GitHub to `ROUTES` in `contract/github.test.ts`, with the GitHub addresses it asks first.
- `crates/server`: a module with thin handlers. `vault::User` gives the signed-in user, or a `401`. `vault::Body` reads a JSON body whatever its `Content-Type`, and answers `400` when it doesn't fit. Add the routes in `router()` in `crates/server/src/lib.rs`.
- Register each request and response type in `crates/server/examples/generate-types.rs`, and run `npm run generate:types`.

## 4. Move the routes

- `backends.json`: add the area's prefixes for `rust`, above `/api/`. A prefix matches whole parts of an address, and `*` stands for one part, as in `/api/repos/*/tags`.
- `contract/rust-handlers.json`: add each handler, as `GET /api/tags/{id}`.
- `src/shell/__tests__/dev-server.test.ts`: add an address of the area, and a neighbour that stays in Next.js.
- If `contract/sign-in.test.ts` used one of the moved routes as `NEXT_ROUTE`, choose another.

## 5. Compare with the golden files

- Build the Rust server (`cargo build -p repovault-server`) and run `CONTRACT_SKIP_BUILD=1 npm run contract -- -t <area>`.
- Fix every failure that isn't meant. The tags port found that Rust wrote the Content Security Policy's rules in another order this way.
- For a difference that is meant, add the case to `contract/intended-differences.json` under its reason. Then `-u` records its `<case>.rust.json`. Rust never rewrites a file that Next.js recorded.
- Check `git status contract/golden`: only new `.rust.json` files.

## 6. Delete the TypeScript

- Delete the handlers, the tests from step 1, and code that only they used. `npm run contract:coverage` fails while a handler is live in both backends.
- Change the UI's calls to the generated types in `src/generated/api-types.ts`: type the request body with `satisfies`, and the parsed answer with the response type. A page's props are its endpoint's response type.
- A rule of "at most one" or "only one" gets a test in `contract/simultaneous.test.ts` that sends many requests at once.

## 7. Check and commit

Run these:

- `npm run type-check`, `npm run lint` and `npm test`
- `npm run contract` (it builds everything) and `npm run contract:coverage -- --base HEAD`
- `cargo fmt --all --check`, `cargo clippy --workspace --exclude repovault-desktop --all-targets --locked -- -D warnings` and `cargo test --workspace --exclude repovault-desktop --locked`

Then commit the port: the Rust, `backends.json`, `contract/rust-handlers.json`, the `.rust.json` files, the generated types, the UI's calls and the deletions together. The commit message names each deleted test and the cases that now cover it.
