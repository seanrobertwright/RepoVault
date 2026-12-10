# Contract suite

Proves that the API behaves the same on any backend. The suite sends HTTP requests to a running server, and reads and resets that server's database file. It never imports app code, and a lint rule enforces that.

## Run it

```bash
npm run contract              # builds the UI and the Next.js app, starts it, then runs every case
npm run contract -- -t tags   # only the cases with "tags" in their name
npm run contract -- -u        # records the golden files
npm run contract:coverage     # lists the handlers without cases, and those live in both backends
```

`CONTRACT_SKIP_BUILD=1` reuses the last build. What the server printed is in `contract/server.log`.

To test a server that is already running, set all three of these:

| Variable | Value |
|---|---|
| `CONTRACT_BASE_URL` | Its address, for example `http://127.0.0.1:7000` |
| `CONTRACT_DATABASE_URL` | Its database, for example `file:/tmp/contract.db`, with the tables already made. **Every case deletes all data in it.** The suite refuses a database with users it didn't create. |
| `CONTRACT_UPSTREAM_PORT` | The port on `127.0.0.1` where it expects the fake upstream server, which the suite starts |

Set `CONTRACT_BACKEND=rust` as well when that server is the Rust one.

## What a case checks

A case is an entry in `cases/`. For each one, the suite:

1. Puts the rows of `harness/seed.ts` in the database, and nothing else.
2. Signs the user in with `harness/sign-in.ts`, the only file that knows how sessions are stored.
3. Sends the request and compares the status, the headers callers act on, the body and every changed database row with the golden file.
4. Fails if the server sent another service a request that the case doesn't expect.
5. After a `GET`, fails if a table outside `get-may-change.json` changed.

Only the database is reset. The server keeps running, so what it holds in memory carries over to the next case.

Every handler needs the four kinds of case in `harness/kinds.mjs`. If a handler has no ID or input to get wrong, show that it ignores an attempt, as the list cases do.

Requests that are sent together are in `simultaneous.test.ts`. They have no golden files, because the answers depend on which one is handled first.

How the server answers every address that isn't a handler's is in `ui.test.ts`: the files of the built UI, its page, and a `404` below `/api`.

## Golden files

`golden/` holds one file per case. IDs and timestamps are masked:

- `<id:tag-rust>` is a seeded row, and `<id:new-1>` is the first ID the case created.
- `<time:now>` falls within the request, and `<time:earlier>` before it. A timestamp in another format stays visible, so the case fails.

IDs and timestamps inside a column that holds JSON are masked too.

Tokens, cookie values, and email addresses outside `example.com` are removed before a file is written.

Golden files change only with `-u`. Read the diff before you commit it, because it's a change to the API.

## Fake upstream server

`harness/upstream.ts` stands in for every service the backend calls: GitHub REST and GraphQL, raw and tarball downloads, Anthropic, and OpenAI-compatible APIs. A case lists the requests it expects in `upstream`, with their real URLs and their answers.

The server for `https://api.github.com/user` is at `http://127.0.0.1:<port>/api.github.com/user`. Next.js is sent there by `harness/preload.mjs`, which covers `fetch` and Node's `http` and `https`. It doesn't cover programs that the server starts, such as `git`.

## Checked-in lists

| File | Holds | Rule |
|---|---|---|
| `not-covered.json` | Handlers without cases | Only shrinks. CI compares it with the commit before the change. |
| `rust-handlers.json` | Handlers live in Rust, as `GET /api/tags/{id}` | Must match the Rust router. Generate it from there once Rust has an API handler. |
| `intended-differences.json` | Where Rust behaves differently, and why | Each case it names also gets a `<case>.rust.json`, recorded with `-u` on Rust. Rust can't record any other case. |
| `get-may-change.json` | Cache, derived-data and usage tables | The only tables a `GET` may change. |
