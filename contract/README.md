# Contract suite

Proves how the API behaves. The suite sends HTTP requests to a running Rust server, and reads and resets its database file. It never imports app code, and a lint rule enforces that.

The golden files were first recorded on the Next.js version, and each route was ported to Rust against them before its TypeScript was deleted. The suite now starts the Rust server on an empty data folder, where it makes the database.

It stands in for GitHub and the AI services. The [live check](live/README.md) uses the real ones, by hand, before a release.

## Run it

```bash
npm run contract              # builds the UI and the Rust server, starts the server, then runs every case
npm run contract -- -t tags   # only the cases with "tags" in their name
npm run contract -- -u        # records the golden files
npm run contract:coverage     # lists the handlers live in Rust, and fails on one without every kind of case
```

`CONTRACT_SKIP_BUILD=1` reuses the last build. What the server printed is in `contract/rust-server.log`. Building the Rust server needs Cargo.

To test a server that is already running, set all three of these:

| Variable | Value |
|---|---|
| `CONTRACT_BASE_URL` | Its address, for example `http://127.0.0.1:7000` |
| `CONTRACT_DATABASE_URL` | Its database, for example `file:/tmp/contract.db`, with the tables already made. **Every case deletes all data in it.** The suite refuses a database with users it didn't create. |
| `CONTRACT_UPSTREAM_PORT` | The port on `127.0.0.1` where it expects the fake upstream server, which the suite starts |

Set `CONTRACT_HOME_DIR` to that server's home folder for the cases that put files there; every case empties it.

## What a case checks

A case is an entry in `cases/`. For each one, the suite:

1. Puts the rows of `harness/seed.ts` in the database, and nothing else.
2. Signs the user in with `harness/sign-in.ts`, the only file that knows how sessions are stored.
3. Sends the request and compares the status, the headers callers act on, the body and every changed database row with the golden file.
4. Fails if the server sent another service a request that the case doesn't expect.
5. After a `GET`, fails if a table outside `get-may-change.json` changed. GitHub's sign-in callback is the one `GET` that may change more, because it signs the user in.

An answer streamed as server-sent events, such as Scout's, is recorded as a list of `{ event, data }`, with each `data` read as JSON, so the IDs and times in it are masked too.

A case can add `headers` that replace the suite's own, such as another `cookie` or `origin`, or that leave one out with `null`, and `sql` to run after the seed.

The suite gives the server a home folder of its own, through `HOME` and `USERPROFILE`. A case can name files to put in it with `home`, as the local skills scan's cases do. The folder is emptied before every case, and recordings name it `<home>`.

A request that starts work in the background, such as a security scan or a sync, names that work in `settled`: SQL that returns rows while it is still going. The suite reads the database once it returns none, and still none half a second later, since one piece of work can start the next a moment after the first ends. Columns in `varies`, such as how long a scan took, show `<varies>`. A timestamp written while the suite waits counts as `<time:now>`.

Only the database is reset. The server keeps running, so what it holds in memory carries over to the next case.

Every handler needs the four kinds of case in `harness/kinds.mjs`. If a handler has no ID or input to get wrong, show that it ignores an attempt, as the list cases do.

Requests that are sent together are in `simultaneous.test.ts`, such as many requests to classify one repo's commits, which start one run. They have no golden files, because the answers depend on which one is handled first.

Two users who import the same GitHub repo, and then each give their own entry notes, tags and a collection, are in `two-users.test.ts`. It takes several requests by each user, so it has no golden file.

A commit graph of 10,000 commits is in `large-graph.test.ts`. It has no golden file, because the answer is too big for one. It checks that a stored layout is read as it is, and not computed again.

That a secret's value is sealed so that GitHub can open it is in `secrets.test.ts`, which opens what the server sent with libsodium and the private half of the repo's key.

What the handlers that ask GitHub do across requests is in `github.test.ts`: an answer cached for one user is never given to another, and a token that GitHub refuses with a `401` is forgotten.

The trending page keeps each user's answer for five minutes, until they refresh it. What a request gets depends on what earlier ones left in the server's memory, so `trending.test.ts` shows it without golden files, and every case in `cases/trending.ts` asks with `refresh=true`.

A reader who closes Scout's streamed answer part-way is in `chat-stream.test.ts`: the server stops its request to the provider and keeps the question. What arrived by then depends on timing, so it has no golden file.

Finding a saved repo's thumbnail is in `thumbnail.test.ts`. It is a `GET` that keeps the image's address in `Repo.thumbnailUrl`, so that GitHub is asked once, and `get-may-change.json` can't allow that without allowing the whole table.

Signing in step by step, as a browser does, is in `sign-in.test.ts`. It follows one cookie from sign-in to a handler that needs the session, and on to sign-out. The sign-in cases in `cases/auth.ts` reach the callback with a state cookie that `harness/sign-in.ts` signs with the master key the suite gives the Rust server.

How the server answers every address that isn't a handler's is in `ui.test.ts`: the files of the built UI, its page, and a `404` below `/api`.

## Golden files

`golden/` holds one file per case. IDs and timestamps are masked:

- `<id:tag-rust>` is a seeded row, and `<id:new-1>` is the first ID the case created.
- An ID made of a repo's GitHub name, such as `github:acme/gadget`, stays visible, because it is the same on every run.
- The ID of a repo's content in AI search, such as `README.md` or an issue number, stays visible for the same reason.
- `<time:now>` falls within the request, and `<time:earlier>` before it. A server's clock can run a few milliseconds ahead of the suite's, so `<time:now>` also covers the second after the request. A timestamp in another format stays visible, so the case fails.
- In the database, a timestamp in the form that SQLite's `CURRENT_TIMESTAMP` default writes, such as `2026-01-01 09:00:00`, is `<sqlite-time:now>` or `<sqlite-time:earlier>`. A port that writes the other form fails.

IDs and timestamps inside a column that holds JSON are masked too.

The fake upstream server's address is written as the real address it stands for, such as `https://storage.test/...` for a signed download address that a handler passes on.

The rows of the GitHub response cache, `github_response_cache`, are left out. They hold whatever GitHub answered and when.

Tokens, cookie values, email addresses outside `example.com`, and the text of a `stack` field are removed before a file is written. A stack trace names folders on the machine that ran the server, so a golden file keeps only `<stack trace>`. So are the random state and PKCE challenge in an address that sends the browser to GitHub, and the server's own address, which changes on every run.

Golden files change only with `-u`. Read the diff before you commit it, because it's a change to the API. A case in `intended-differences.json` is recorded in `<case>.rust.json`, and every other case in `<case>.json`.

## Fake upstream server

`harness/upstream.ts` stands in for every service the backend calls: GitHub REST and GraphQL, raw and tarball downloads, Anthropic, and OpenAI-compatible APIs. A case lists the requests it expects in `upstream`, with their real URLs and their answers. A stub can also name headers the request must have, which the AI cases use to show whose API key a call used. A query parameter given as `<any>` matches any value, for a value the backend works out from the clock, such as the `since` of a repo's analytics. The fake keeps what each request sent, which a test can read with `takeRequests`. A request that changes something at GitHub names the JSON it must send in `body`, which must match exactly, in any key order; any other body makes the request unexpected. A stub with `times` answers that many requests and is then used up, so the next stub for the same request answers, as GitHub does once a rate limit ends. A stub with `stall` sends its answer and keeps it open, as a provider does while it writes, until the backend closes the request; `openAnswers` counts the ones still open.

The server for `https://api.github.com/user` is at `http://127.0.0.1:<port>/api.github.com/user`. The Rust server is sent there by `REPOVAULT_TEST_UPSTREAM_URL`, which only accepts an address on this computer.

## Checked-in lists

| File | Holds | Rule |
|---|---|---|
| `rust-handlers.json` | Every handler, as `GET /api/tags/{id}` | Each one must be on the Rust router, which a test in `crates/server/tests/router.rs` checks, and have every kind of case, which `coverage.mjs` checks. `coverage.mjs` also fails on any TypeScript route handler. |
| `intended-differences.json` | Where Rust behaves differently from the Next.js version, and why | Each case it names is recorded in `<case>.rust.json`. What Next.js answered is in the history. |
| `get-may-change.json` | Cache, derived-data, usage and session tables | The only tables a `GET` may change. |
