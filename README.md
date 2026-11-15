# Hardly Working

A desktop time tracker for developers who bill by the hour, with no timer to
start or stop and no monitoring of which window is active.

You link each project to the places its work leaves traces: a working
directory, a git repository, and URL rules for the sites you use for it.
Hardly Working records three kinds of event:

- **File changes** in the linked directories
- **Commits** in the linked repositories
- **Website visits**, read from Chrome's own history database (no browser
  extension needed)

It then estimates time worked from the gaps between those events. A stretch of
activity ends after a quiet spell (15 minutes by default), and each stretch is
credited a short tail after its last event (2 minutes by default). Both are set
per project, as is an hourly rate for estimating what the time is worth.

Everything stays on your machine: the events and projects live in a local
SQLite database, and the app makes no network requests.

## Running it

Requires Node 24 (see `.nvmrc`).

```sh
npm install
npm run dev
```

`npm run package` builds an installer for the current platform (AppImage, DMG
or NSIS). `npm test` runs the test suite.

## Local diagnostics CLI

The app includes a Node-only diagnostics CLI that talks directly to the local
SQLite database. It does not launch Electron.

```sh
npm run hw -- db path
npm run hw -- db tables
npm run hw -- db counts
npm run hw -- db query "select id, name from projects"
npm run hw -- db project 1
npm run hw -- db events 1 --page-size 25
npm run hw -- db integrity
```

Output is JSON. Raw SQL runs with SQLite `query_only` enabled and rejects
non-read statements by default; use `--write` on `db query` only for intentional
local repair work.

The CLI is the human/script diagnostics surface for persisted local data. Its DB
logic lives in shared Node diagnostics helpers so other wrappers can return the
same results instead of rebuilding project snapshots, event queries, or
integrity checks.

## Dev diagnostics HTTP bridge

For local IPC/debug introspection, the Electron main process can expose a
loopback-only JSON API. It is disabled by default and only starts when explicitly
enabled:

```sh
HARDLY_WORKING_DIAGNOSTICS_HTTP=1 npm run dev
```

The server binds to `127.0.0.1` and logs its selected URL. Set
`HARDLY_WORKING_DIAGNOSTICS_HTTP_PORT=4017` to choose a fixed port.

IPC channels are invokable via `POST /ipc/<channel>` with a `{"args": [...]}`
body — each request goes through the exact handler the renderer would hit, so
responses cannot diverge from real IPC. `GET /ipc` lists the registered
channels. Example:

```sh
curl -s 127.0.0.1:4017/ipc/projects:list -d '{"args":[]}'
curl -s 127.0.0.1:4017/ipc/projects:get -d '{"args":[1]}'
```

Read-only DB introspection is available outside the IPC surface: `GET /health`,
`GET /debug/db-path`, `GET /debug/db/counts`, `GET /debug/db/schema`,
`GET /debug/db/integrity`, and `POST /debug/db/query`. Raw SQL defaults to
read-only; non-read statements require `"write": true`. Live watcher state is
available at `GET /debug/watcher/status`.

## MCP diagnostics server

Coding agents can use the thin stdio MCP wrapper:

```sh
npm run mcp
```

DB tools (`db_path`, `db_schema`, `db_counts`, `db_query`, `db_integrity`,
`project_snapshot`, `project_events`) call the same shared diagnostics helpers
used by the CLI and do not launch Electron. Raw SQL remains read-only and
rejects mutating first keywords by default.

Live tools (`live_health`, `live_projects_list`, `live_project_get`,
`live_events_query`, `live_activity_periods_resolve`,
`live_activity_periods_total_duration`, `live_watcher_status`) call the local
HTTP diagnostics API. Start Electron with diagnostics enabled, then point MCP at
the logged URL:

```sh
HARDLY_WORKING_DIAGNOSTICS_HTTP=1 npm run dev
HARDLY_WORKING_DIAGNOSTICS_URL=http://127.0.0.1:4017 npm run mcp
```

MCP intentionally does not re-implement DB, project, event, activity-period,
IPC, or watcher logic. It wraps the CLI/shared DB helpers for persisted data and
the HTTP diagnostics API for live main-process behavior.
