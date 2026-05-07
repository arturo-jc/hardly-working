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
