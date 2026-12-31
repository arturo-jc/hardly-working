# hardly-working

Electron desktop app that estimates how long a contractor developer spent on each project by
passively observing three event streams. There is no start/stop timer — durations are derived
from the event log.

## The three event streams

1. **File changes** in watched directories (chokidar → rows written directly)
2. **Commits** in watched repos (walked from git history)
3. **Website visits** in watched browser profiles (read from the browser's own history DB)

## Virtual timer / activity periods

"Activity period" = a continuous stretch of inferred work, derived on-demand from
`(events, params)`. Periods are never materialised. Two per-project parameters govern the
derivation (stored in seconds, surfaced in minutes):

- `idle_timeout_seconds` — gap > this closes a period (default 900 / 15 min)
- `trailing_duration_seconds` — credited after the last event in a period (default 120 / 2 min)
- Constraint: `trailing ≤ idle`. This is what keeps periods non-overlapping and makes
  durations sum additively across time windows.

Resolver lives in `src/core/events/activity-periods.ts`. The fetch window is
`[W_start − idle_timeout, W_end + idle_timeout]` — the margin on *both* edges is what makes
truncation exact (the right margin decides whether the last period runs through the boundary),
so summed durations over any tiling of windows equal the true total. The non-payload
("light") path coalesces events into per-minute buckets in SQL (first/last time + count per
kind), which is lossless for period derivation because `idle_timeout ≥ 60s` is enforced
(`projects_idle_timeout_check`); cost scales with active minutes, not event count.

Lifetime totals (`resolveTotalDuration` with `start = null`) are checkpointed: the
`activity_checkpoints` table caches per-project totals for closed LOCAL calendar days
(IANA timezone stored per row; rows under a different zone are purged on read), and
lifetime = Σ closed-day checkpoints + live folds of partial edge/current-day windows.
Missing days are resolved in bounded contiguous local-month batches, split at local-day
boundaries, and stored including zero-second rows. The table is a
derived cache — deleting rows is always safe; they recompute lazily on the next read.
Invalidation lives in `src/core/events/checkpoints.ts` and is called from every site that
changes attributed events or derivation params: `updateProject` (param value changes,
source link/unlink, URL-rule edits — detected by rule-set fingerprint, deliberately
*without* restarting the browser watcher), `deleteEventAttributions`, git/browser sync
for retroactive imports into closed days (git uses `RETURNING project_id` on the
attribution insert), and the file watcher. Per-day invalidation widens by the *maximum*
idle timeout on both sides: because the resolver reads an idle margin past both window
edges, an event within idle of midnight changes the *adjacent* day's total too.
That margin is also why the file watcher hooks in despite stamping `time = now` — right
after a day rollover, a fresh event can extend a period out of the just-closed day.
Away from boundaries the invalidator no-ops in memory. The light-events query pins the
event tables as the outer loop (`CROSS JOIN`) so cost is O(events in window) via the time
indexes, not O(lifetime attributions) — the stats-less planner otherwise tends to start
from the junction table, which defeats checkpointing.

## Ingest vs. attribution (important)

**These are separate processes. Do not couple them.**

- **Ingest** writes canonical event rows (`file_changes`, `website_visits`, `commits`). It runs
  per *source*, not per project. An event is worth ingesting even if it isn't currently
  attributed to any project.
- **Attribution** links ingested events to projects via junction tables
  (`project_file_changes`, `project_website_visits`, `project_commits`). URL rules etc. only
  affect attribution.

Consequences that keep biting if you forget:
- **Never delete event rows as a side effect of project config changes.** Only touch the
  junction rows. (See `memory/feedback_events_canonical.md`.)
- Cursors belong to the **source**, not to project config. Do *not* reset a cursor when a
  source is linked/unlinked from a project, or when URL rules change. Only reset when the
  underlying source identity changes or sync state is corrupt.
- Watcher restart policy follows the same rule: restart when the *watched source set*
  changes (profile added/removed, repo added/removed, directory added/removed). **Do not
  restart** when URL rules change — same source is still being watched.

## Watchers (one per source type)

Each watcher owns: source loading, filesystem paths to watch, which FS events count as
relevant, debounce/coalesce behaviour, what sync it schedules.

- **File watcher** (`src/core/ingest/file-watcher.ts`) — canonical. Records file-change events
  *directly* into the DB.
- **Git watcher** (`src/core/ingest/git/watcher.ts`) — watches `.git` metadata as a **signal**.
  Triggers `src/core/ingest/git/sync.ts`, which walks commits on the current branch using the
  repo's last-imported hash as the incremental cursor. Commits are deduped by
  `UNIQUE (repo_id, hash)` — treat the cursor as an optimisation, not the correctness
  backstop.
- **Browser watcher** (`src/core/ingest/browser/watcher.ts`) — watches the browser's history DB
  file as a **signal**. Triggers `src/core/ingest/browser/sync.ts`, which reads canonical visit
  rows from the browser's history DB (snapshot/read split out into
  `chrome-history-reader.ts`) using the browser's own visit ID as the incremental cursor.
- Browser profiles discovered via `src/core/ingest/browser/discovery.ts` are *registered* on
  startup but only *watched* once linked to at least one project.
- All three watchers are enumerated through `src/core/ingest/registry.ts#getAllWatchers()`,
  which is what `src/app/main.ts` and `src/surfaces/http/server.ts` iterate — neither has to
  name watchers individually.

Filesystem watching for git/browser is a wake-up signal, not the source of truth — never
digest filesystem events directly for those two.

## Process split

- **Electron host** (`src/app/`) owns lifecycle, IPC wiring, and the BrowserWindow.
  The main entry is `src/app/main.ts`, the preload is `src/app/preload.ts`, IPC
  handlers live in `src/app/ipc/{projects,browser-profiles,events,activity-periods}.ts`.
  None of these own domain logic — they wire `core/*` into Electron.
- **Process-agnostic core** (`src/core/`) owns all persistence and all watchers,
  free of any `electron` import. SQLite via Drizzle ORM over `better-sqlite3`. DB
  lives at `app.getPath('userData') + '/data/activity.sqlite'` (Linux:
  `~/.config/hardly-working/data/activity.sqlite`). Path resolution lives in
  `src/shared/app-paths.mjs` so non-Electron contexts (drizzle-kit, CLI, MCP, HTTP
  bridge) can reach the same file.
- **Renderer** (`src/renderer/`) is an Angular 21 standalone-component app with
  NgRx. It is a view over main-process state — no business logic, no direct DB
  access.

Dependency rule: `surfaces/* → core/* → core/db/* → shared/*`. `app/*` wires
`core/*` into Electron lifecycle. `core/*` must not import `electron`.
The rule is enforced by eslint-plugin-boundaries (`boundaries/dependencies`
in `eslint.config.mjs`): the layer matrix above, plus package bans —
`electron` only in `src/app`, `better-sqlite3` only in `src/core/db` (single
sanctioned exception: `chrome-history-reader.ts`, which opens the browser's
own history DB), and no Node builtins / `drizzle-orm` in the renderer.
Policies are last-write-wins; element patterns are root-anchored via
`partialMatch: false`. A violation is an ESLint error — if one seems
legitimate, that's a conversation about the architecture, not a reason to
add an inline disable.
`diagnostics/db.mjs` and `core/db/queries/events.mjs` stay Node-pure (`.mjs`) so
they can be loaded under both Electron's rebuilt `better-sqlite3` ABI and system
Node via `@libsql/client`.

## Data layer (Drizzle + drizzle-kit push)

- **Schema is the source of truth**: `src/core/db/schema.ts` declares every
  table, index, foreign key, default, and CHECK constraint. TS field names are
  camelCase; the SQL column names (snake_case) are passed as the first argument
  to each column helper (`integer('hourly_rate_cents')`). Inferred types come
  via `typeof tableName.$inferSelect` / `$inferInsert` — do not hand-write
  `Row` types.
- **`src/core/db/client.ts`** exports two handles:
  - `db` — Drizzle handle bound to `schema`. Use this for nearly everything.
  - `sqlite` — raw `better-sqlite3` `Database`. Reserved for queries that
    don't get clearer through a query builder: the unified `EVENTS_QUERY`
    (UNION ALL with `json_object()` payloads, dynamic WHERE composition) and
    `git-sync`'s `json_each(?)` commit-attribution insert.
- **DDL drift is handled by `drizzle-kit push`** running automatically before
  `dev` and `build` (`predev` / `prebuild` scripts). It diffs the live
  `activity.sqlite` against `schema.ts` and applies whatever's needed. There
  is **no** hand-written `CREATE TABLE` block at runtime — `schema.ts` is the
  only place tables are defined.
- **Never run `npm run db:push` while the app is running.** Rebuilding a table
  under the open app corrupted `activity.sqlite` beyond repair. Run
  `npm run dev:stop`, then `npm run db:push`, then `npm run dev:start`. If the
  dev database is lost, reset it rather than spending effort on recovery:
  commits and site visits are ingested again, and only file changes are gone.
- **drizzle-kit's driver vs. the runtime driver**: the runtime uses
  `better-sqlite3` (rebuilt against Electron's Node ABI by `postinstall`).
  drizzle-kit can't load that build under system Node, so `drizzle.config.ts`
  declares `dialect: 'turso'` to make drizzle-kit talk to the same `.sqlite`
  file via `@libsql/client` instead. Both speak SQLite; schema portability is
  unaffected. If you rename or restructure tables, run `npm run db:push`
  manually first to confirm the diff is what you expect.
- **No migration files yet.** drizzle-kit `push` mode aligns the DB to the
  schema in place; we do not generate or check in migration SQL. If `push`
  refuses a destructive change (e.g. a non-trivial column drop) and the
  warning is acceptable for this dev DB, delete `activity.sqlite` and its
  `-wal`/`-shm` sidecars and rerun. Don't introduce migration files without
  being asked — that's the upgrade path for when the app starts shipping to
  users with data we care about.
- **Diagnostics CLI:** `npm run hw -- db ...` runs a Node-only CLI against the
  same `activity.sqlite` file without launching Electron. Output is JSON.
  Useful commands: `path`, `tables`, `counts`, `query`, `project`, `events`,
  `integrity`. Raw SQL defaults to SQLite `query_only` mode and rejects
  non-read statements unless `db query --write` is passed. DB diagnostics logic
  lives in `src/diagnostics/db.mjs`; CLI and MCP both call that module so
  project snapshots, event queries, counts, raw query safety, and integrity
  checks do not drift.
- **Dev diagnostics HTTP bridge:** `npm run dev` sets
  `HARDLY_WORKING_DIAGNOSTICS_HTTP=1` and pins
  `HARDLY_WORKING_DIAGNOSTICS_HTTP_PORT=3100` for you, so it always starts a
  main-process-only JSON server on `127.0.0.1:3100` for local introspection
  and IPC debugging. The port is pinned (rather than ephemeral) because
  `.mcp.json` wires the MCP wrapper to the same fixed URL — letting the
  port float would silently break the MCP tools. It is not a user-facing
  feature. To run dev without the bridge, remove the env prefix from the
  `dev` script. Production builds never start it because the env var is
  unset there. The server lives in `src/surfaces/http/server.ts` (started
  by `src/app/main.ts` on flag, exporting `startHttpServer` /
  `stopHttpServer`), logs its selected URL, and shuts down during
  `before-quit`. Override `HARDLY_WORKING_DIAGNOSTICS_HTTP_PORT` only if
  3100 is taken. IPC handlers are invoked via `POST /ipc/<channel>`
  with body `{"args": [...]}`; the handler resolved is the same one
  `ipcMain.handle` is bound to (`src/app/ipc/registry.ts#registerIpc` records
  each handler in the electron-free `src/core/ipc/registry.ts` as it binds
  it), so the bridge cannot diverge from the renderer's IPC surface. Non-IPC
  endpoints — `GET /health`, `GET /debug/db-path`, `GET /debug/db/counts`,
  `GET /debug/db/schema`, `GET /debug/db/integrity`, `POST /debug/db/query`,
  and `GET /debug/watcher/status` — exist for raw DB and watcher
  introspection. DB endpoints `import { createDiagnosticsDb }` directly from
  `src/diagnostics/db.mjs` (no cwd-dynamic-import), so they call the same
  shared DB helpers as the CLI.
- **MCP diagnostics wrapper:** `npm run mcp` starts `src/surfaces/mcp/server.mjs`, a
  stdio MCP server for coding agents. It must stay a strict wrapper: DB tools
  call `src/diagnostics/db.mjs`; live tools call the local HTTP diagnostics API
  configured with `HARDLY_WORKING_DIAGNOSTICS_URL`. Do not import or launch
  Electron from MCP, do not bind network listeners from MCP, and do not copy
  project snapshot, event query, activity-period, IPC, watcher, or integrity
  logic into MCP.

## Terminology: `logs` vs `events`

The canonical name in the data layer is **events**. In `src/shared/ipc.ts`, the preload,
`src/app/`, and `src/core/` everything says `event` / `EventKind` / `EventRow` / `events:query`.

The renderer keeps `logs` on user-facing surfaces only: the `/projects/:id/logs` route, the
`ProjectLogs` component, the sidebar label "Logs", the NgRx state field `logs`/`logFilters`,
and action names like `fetchProjectLogsTriggered`. Translation happens at the
`window.api.events.*` call site inside effects. Do not propagate either rename further without
a reason.

## Layout cheatsheet

```
src/
  app/                                  # Electron host — only file allowed to import 'electron'
    main.ts                             # main entry; lifecycle, BrowserWindow, watchers init
    preload.ts                          # typed window.api bridge
    ipc/
      index.ts                          # imports the four channel-group files
      registry.ts                       # registerIpc — binds ipcMain.handle and records
                                        # the handler in core/ipc/registry.ts
      projects.ts                       # PROJECTS_* channels
      browser-profiles.ts               # BROWSER_PROFILES_* channels
      events.ts                         # EVENTS_* channels
      activity-periods.ts               # ACTIVITY_PERIODS_* channels
  core/                                 # process-agnostic — must NOT import 'electron'
    db/
      client.ts                         # `db` (Drizzle) + `sqlite` (raw) handles
      schema.ts                         # Drizzle table definitions — source of truth
      datetime.ts                       # SQLite ISO datetime helpers
      queries/events.mjs                # Node-pure unified-events SQL builder (shared
                                        # between core/events/query.ts and diagnostics/db.mjs)
    ipc/
      registry.ts                       # electron-free IPC handler registry — resolved by
                                        # surfaces/http; populated by app/ipc/registry.ts
    ingest/
      registry.ts                       # getAllWatchers() — enumerated by app/main.ts and
                                        # surfaces/http/server.ts
      sync-trigger.ts                   # debounce + pending-state helper for git/browser sync
      file-watcher.ts                   # canonical file-change ingest
      git/                              # watcher.ts, sync.ts, root-resolver.ts
      browser/                          # watcher.ts, sync.ts, discovery.ts,
                                        # chrome-history-reader.ts (snapshot + read)
    events/
      query.ts                          # events:query handler (TS fast-paths +
                                        # core/db/queries/events.mjs for the union path)
      attribution.ts                    # junction-row commands + derived-cache consequences
      activity-periods.ts               # period resolver
      activity-totals.ts                # window/lifetime totals + checkpoint orchestration
      checkpoints.ts                    # monthly cache persistence + invalidation policy
      filepath-matcher.ts               # path glob matcher
      url-matcher.ts                    # URL pattern matcher
    projects/
      query.ts                          # projectExists / listProjects / getProjectDetails
      update.ts                         # createProject / updateProject / deleteProject
      path-suggestions.ts               # readdir-backed PROJECTS_SUGGEST_PATHS handler
  surfaces/                             # outward-facing adapters; depend on core/, never on app/
    cli/index.mjs                       # `npm run hw -- ...` diagnostics CLI
    mcp/server.mjs                      # stdio MCP wrapper over diagnostics + live HTTP
    http/server.ts                      # opt-in localhost JSON diagnostics bridge
                                        # (started by app/main.ts on flag)
  diagnostics/                          # Node-pure shared core (kept .mjs for ABI isolation)
    db.mjs                              # createDiagnosticsDb / dbPath
    db.d.mts
  shared/                               # cross-runtime contract
    ipc.ts                              # IPC channel constants + ElectronApi
    types/                              # project, event, activity-period, filters
    logger.ts                           # createLogger
    app-paths.mjs                       # DB_PATH, DB_DIR (used by Electron + drizzle-kit + CLI)
    app-paths.d.mts
  renderer/src/app/
    app.{ts,html,routes.ts,config.ts}
    app.{actions,reducer,effects}.ts    # app feature — singleton system resources
    layout/sidebar/
    projects/
      projects.{actions,reducer,effects}.ts     # projects feature — list + create + delete
      create-project/
      projects/                                 # list page component
      project/                                  # nested under plural: mirrors /projects/:id
        project.{actions,reducer,effects}.ts   # project feature — current project (singular)
        project-dashboard/
        project-settings/
        project-logs/                          # paginated events view
          logs.{actions,reducer,effects}.ts   # page-scoped feature, colocated
        project-timeline/                      # FullCalendar timeGrid week/day over periods
          timeline.{actions,reducer,effects}.ts
    shared/
      err-msg.ts                        # errMsg helper shared across effects
      select-input-group/               # cross-cutting renderer components
```

The `project/` directory (singular, non-route) nested inside `projects/` (plural,
route) mirrors the URL hierarchy `/projects/:id/...`. Page components whose state
lives in the singular `project` feature (or a feature colocated with the page itself)
go here. Parent-route concerns stay at the plural level.

## NgRx feature organization

The renderer state is split into six features along clear scope boundaries. When
adding new state, pick the feature that matches its lifetime and readers — don't
staple onto the wrong one because it's small.

- **`app` feature** — singleton system resources that any part of the app may read.
  Kept deliberately tiny; currently just `browserProfiles` (OS-discovered browser
  profiles). Lives at `src/renderer/src/app/app.{reducer,actions,effects}.ts`.
  Loaded on startup from `app.ts#ngOnInit`.
- **`projects` feature** — the projects *list* and list-level concerns: the
  `projects[]` array, `createDialogOpen`, list-level `loading`/`error`, and the
  create/delete flows. Lives at
  `src/renderer/src/app/projects/projects.{reducer,actions,effects}.ts`.
- **`project` feature** — the *current* project (singular). Flattened shape — no
  `Record<number, ProjectDetails>` map pattern, no "source-of-truth lives in the
  route param + detail map" lookup chains. The feature holds one project's worth of
  data fields (`id`, `name`, timestamps, timeout params, `hourlyRateCents`,
  `currencyCode`, `directories`, `repos`, `browserProfiles`) plus per-operation
  loading/error pairs (`fetchLoading`/`fetchError`, `updateLoading`/`updateError`).
  `id: number | null` is the "not loaded" sentinel — set by `fetchProjectSuccess`,
  *not* by `fetchProjectTriggered`, so `id !== null` honestly means "data has
  arrived." The route param drives fetch/clear effects but is *not* the read-side
  source of truth.
- **`logs` feature** — colocated with the `project-logs` page at
  `projects/project/project-logs/logs.{reducer,actions,effects}.ts`. State:
  `{ logs, fetchLoading, fetchError, deleteError }` — fetch and delete get
  separate error slots so a delete failure doesn't overwrite a fetch error.
- **`timeline` feature** — colocated with the `project-timeline` page at
  `projects/project/project-timeline/timeline.{reducer,actions,effects}.ts`.
  State: `{ activityPeriods, loading, error }`.
- **`dashboard` feature** — colocated with the `project-dashboard` page at
  `projects/project/project-dashboard/dashboard.{reducer,actions,effects}.ts`.
  State: `Record<'thisMonth' | 'thisWeek' | 'lifetime', { totalSeconds, loading,
  error }>`. Each period has its own fetch effect filtered by period key, so
  loading one slice doesn't cancel another. A fan-out effect on `dashboardEntered`
  computes local week/month start dates and dispatches the three triggers.

### State fields are camelCase

`createFeature` names each selector after its field, so `hourlyRateCents` gives a
usable `selectHourlyRateCents` and `hourly_rate_cents` doesn't. Convert database
names in the main process, at the IPC boundary, not in a reducer.

### Route-driven fetch/clear, not route-as-source-of-truth

Page-scoped features (`project`, `logs`, `timeline`) each have a "sync on navigate"
effect built from `shared/on-project-route-effect.ts#createOnProjectRouteEffect`.
The helper listens to `routerNavigatedAction`, reads `selectCurrentProjectId`
(from `shared/selectors.ts`) and optionally `selectUrl`, uses
`distinctUntilChanged` to suppress no-ops, and dispatches `onEnter(projectId)` or
`onLeave()` based on a `matchUrl` predicate. Components read exclusively from
feature selectors, not from route params.

### Stale-response pattern — effect-level cancellation

Because page-scoped slices are single slots (not maps keyed by projectId), rapid
navigation can let project-1's fetch resolve after project-2 is already in
state. The pattern:

- `*Triggered` actions carry `projectId` (the IPC needs it). `*Success` /
  `*Failure` actions do **not** carry `projectId` — they apply unconditionally.
- Reducers have **no** stale-response guards. The only projectId comparison that
  remains is cross-feature "is this the currently loaded project?" checks (e.g.
  `project.reducer` listening to `ProjectsActions.deleteProjectSuccess`).
- Fetch effects use `switchMap` on the trigger, which cancels the prior IPC when
  a new trigger arrives (covers same-effect re-trigger / navigation between
  siblings).
- Fetch effects' inner pipes use `takeUntil(cancel$)` where `cancel$` is a stream
  of actions that mean "the data this fetch is producing is no longer wanted":
  the feature's own `*Cleared` action, `ProjectsActions.deleteProjectSuccess`,
  and — for non-fetch effects like `updateProject$` or `deleteLogAttributions$` —
  also the corresponding fetch's `*Triggered` action. This covers the case where
  the user navigates *off* the page without navigating to a sibling of the same
  kind.

### Reducer preserve on refetch (lazy-mount exception)

Default: `*Triggered` handlers are free to reset the data slice — usually
what you want when navigating between sibling projects so stale data doesn't
flash. `project.reducer.fetchProjectTriggered` does this.

Exception: when the template gates a mount-triggering component (PrimeNG
`p-table` with `[lazy]` is the canonical case) on `@if (data(); as d)`,
nulling the data slice unmounts the component; on next mount its init-time
load callback fires and dispatches another fetch, looping forever. In that
case `*Triggered` must only flip the loading flag and leave the data slice
untouched — only `*Cleared` resets. This is why `logs.reducer` preserves
`logs` on `fetchLogsTriggered`. When in doubt, preserve; the flash of stale
data is a lot cheaper to fix than an infinite loop.

### Per-operation loading/error slots

When a feature's operations have meaningfully different UX — e.g. fetch
shows a full-screen spinner, update spins a button inline, delete surfaces
errors near the delete affordance — give them separate `{op}Loading` /
`{op}Error` pairs. Sharing one pair forces the form-visible-during-update
vs. form-hidden-during-fetch dance that leaked `loaded()` ambiguity in
`project-settings`. `project.reducer` and `logs.reducer` follow this;
`projects.reducer` doesn't (yet) because its fetch/create/delete all target
similar UX.

### Cross-feature action handling

NgRx reducers can listen to actions owned by other features. Two load-bearing
examples:

- `project.reducer.ts` listens to `ProjectsActions.deleteProjectSuccess` and
  clears itself if the deleted project matches.
- `projects.reducer.ts` listens to `ProjectActions.updateProjectSuccess` and
  patches the matching list entry so the sidebar doesn't show stale names.

When adding a feature that observes another feature's events, prefer this pattern
over dispatching a duplicate action.

## Custom components

When a PrimeNG primitive doesn't quite fit, prefer wrapping or extending it
over building from scratch, and reuse PrimeNG's class names (`p-menu-item`,
`p-menu-item-link`, `p-menu-item-icon`, `p-menu-item-label`,
`p-menu-item-link-active`, …) so design-token theme changes flow through
automatically. Components used by a single page or layout live next to that
page/layout; only generic ones go in `shared/`.

### `SidebarMenu` — `layout/sidebar/sidebar-menu/`

Two-level navigation menu used in the sidebar. Replaces `<p-menu>` because
`p-menu` does **not** render `MenuItem.items` as nested children — when any
top-level item has `items`, `p-menu` flattens them into a "submenu group"
beneath a (usually hidden) submenu header label, with no second level. Real
nesting is needed for the Logs item's per-kind shortcuts (`?kinds=…`).

- Wrapper deliberately omits the `p-menu` class: `.p-menu` enforces
  `min-width: 12.5rem` and a 1px border, both of which fight the collapsed
  sidebar. Inner rows use the standard `p-menu-list` / `p-menu-item` /
  `p-menu-item-content` / `p-menu-item-link` / `p-menu-item-icon` /
  `p-menu-item-label` classes, so design tokens still apply.
- Children render as extra `<li>` siblings in the same list and carry an
  additional `p-menu-item-child` class for separate styling.
- The wrapper toggles `app-sidebar-menu--expanded` from `!collapsed()`;
  expand-only rules (e.g. the child indent) scope off that class so
  collapsed-state child icons stay aligned with parent icons.

## Stack notes

- Angular 21, standalone components + signals. No NgModules in new code.
- State: NgRx (`@ngrx/store`, `@ngrx/effects`, `@ngrx/router-store`, `@ngrx/operators`) with
  `createFeature` + functional effects.
- UI: PrimeNG 21 (theme via `@primeuix/themes`) + Tailwind 4. Prefer PrimeNG components over
  native wherever one fits; prefer Tailwind over custom CSS for spacing/layout.
- Timeline: `@fullcalendar/{core,angular,timegrid,interaction}` (free plugins only).
- Build: `electron-vite`. `npm run dev`, `npm run build`, `npm run package`. The
  `predev` and `prebuild` hooks run `drizzle-kit push` to align the SQLite
  schema with `src/core/db/schema.ts` before each. Run `npm run db:push`
  directly if you want to preview the diff without launching the app.
  `electron.vite.config.ts` declares explicit named entries for `main` and
  `preload` (`{ index: 'src/app/main.ts' }` etc.) so the output filenames
  stay `out/{main,preload}/index.js`. `@libsql/client` is in
  `main.build.rollupOptions.external` because it's reached transitively via
  the static import of `src/diagnostics/db.mjs` and `externalizeDepsPlugin()`
  doesn't follow the `.mjs` traversal — without the explicit external the
  main bundle balloons by ~300 kB.
- DB driver split: runtime is `better-sqlite3` via Drizzle; drizzle-kit uses
  `@libsql/client` (`dialect: 'turso'` in `drizzle.config.ts`) to avoid an
  ABI clash with Electron's rebuild of `better-sqlite3`. See "Data layer"
  for details.

## Tests

- Vitest is the test runner. `npm test` runs the suite once; `npm run
  test:watch` runs it in watch mode. The current `vitest.config.ts` is the
  Node-side core project and discovers colocated `src/core/**/*.test.ts`
  files. Add a separate Vitest project/environment when renderer tests are
  introduced rather than making core tests depend on a DOM shim.
- Keep tests deterministic and isolated: use fixed ISO-8601 UTC timestamps,
  reset mutable fakes in `beforeEach`, and mock only process or persistence
  boundaries. Prefer exercising a module's public API over exporting internal
  helpers solely for tests.
- `src/core/events/activity-periods.test.ts` is the reference for core tests.
  Its database fake honors the resolver's requested time range; do not replace
  boundary fakes with canned results that ignore query inputs, because that can
  hide fetch-window and truncation bugs.
- Ordinary Vitest runs under system Node, while `better-sqlite3` is rebuilt for
  Electron's Node ABI during `postinstall`. Unit tests must not load the real
  `src/core/db/client.ts`; mock that boundary as the activity-period tests do.
  Tests that genuinely exercise SQLite are integration tests and need an
  isolated temporary database plus a deliberate ABI-compatible runner. Never
  point tests at the user's `activity.sqlite`.
- For changes to tested Node-side code, run `npm test`, `npm run lint --
  --max-warnings=0`, and `npx tsc -p tsconfig.node.json --noEmit --composite
  false` before handing off.

## Dev server interaction (Claude: read this)

Claude sessions in this project are launched from inside the tmux workspace
created by `scripts/hw`. That script starts two tmux sessions on socket
`hardly-working`: `logs` (window `electron` running `npm run dev`) and `dev`
(window 1 `editor` running nvim, window 2 `claude` running `claude`). So a
running dev server already exists alongside this session.

**Do not start a second `npm run dev`.** Two servers strain the system for no
benefit — the user usually notices breakage in their existing server right
away. To verify changes, observe and control the existing pane via the
`scripts/dev-ctl` wrapper:

- `npm run dev:logs` — capture recent dev-server output (default last 200
  lines; `-- --tail N` or `-- --full` for more).
- `npm run dev:status` — running or stopped (detected via tmux's
  `pane_current_command`).
- `npm run dev:restart` — Ctrl-C, wait 2s, `npm run dev`. Use this when
  changes don't pick up (main-process or config edits in particular).
- `npm run dev:stop` / `npm run dev:start` — when only half of a restart is
  wanted.

The wrapper pins every `tmux` call to socket `hardly-working`, pane
`logs:electron`, and never interpolates input into `send-keys`. Direct
`tmux send-keys` is denied in settings — always go through the wrapper.

If `dev:status` reports the pane missing, the workspace wasn't started by
`scripts/hw`; ask the user before trying to bootstrap it.

## Conventions

- No "component" suffix on Angular classes/selectors (latest Angular style).
- Action naming: `<Subject> <Verb> Triggered|Success|Failure`, e.g.
  `Fetch Project Logs Triggered`. Effects are functional (`createEffect(..., { functional:
  true })`).
- ISO-8601 UTC strings everywhere for timestamps; lexical comparison is safe, convert to
  `Date.parse` ms only for arithmetic.
- When adding a new IPC channel: add the constant to `src/shared/ipc.ts` (and the matching
  type to `src/shared/types/<domain>.ts`), expose via `src/app/preload.ts`, register the
  handler in `src/app/ipc/<group>.ts`, and ensure that file is imported from
  `src/app/ipc/index.ts`.
