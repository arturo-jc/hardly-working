# hardly-working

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
`GET /debug/db-path`, `GET /debug/db/counts`, and `POST /debug/db/query`. Raw
SQL defaults to read-only; non-read statements require `"write": true`.
