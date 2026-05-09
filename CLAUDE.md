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

Resolver lives in `src/main/services/activity-period.service.ts`. The fetch window is
`[W_start − idle_timeout, W_end]`; truncation at the window boundary is built in so summed
durations over any tiling of windows equal the true total.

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

- **File watcher** (`file-watcher.service.ts`) — canonical. Records file-change events
  *directly* into the DB.
- **Git watcher** (`git-watcher.service.ts`) — watches `.git` metadata as a **signal**.
  Triggers `git-sync.service.ts`, which walks commits on the current branch using the repo's
  last-imported hash as the incremental cursor. Commits are deduped by
  `UNIQUE (repo_id, hash)` — treat the cursor as an optimisation, not the correctness
  backstop.
- **Browser watcher** (`browser-watcher.service.ts`) — watches the browser's history DB file
  as a **signal**. Triggers `browser-sync.service.ts`, which reads canonical visit rows from
  the browser's history DB using the browser's own visit ID as the incremental cursor.
- Browser profiles discovered via `browser-profile-discovery.service.ts` are *registered* on
  startup but only *watched* once linked to at least one project.

Filesystem watching for git/browser is a wake-up signal, not the source of truth — never
digest filesystem events directly for those two.

## Process split

- **Main** owns all persistence and all watchers. SQLite via Drizzle ORM over
  `better-sqlite3`. DB lives at `app.getPath('userData') + '/data/activity.sqlite'`
  (Linux: `~/.config/hardly-working/data/activity.sqlite`). Path resolution is
  factored into `src/main/db/path.ts` so non-Electron contexts (drizzle-kit) can
  reach the same file.
- **Preload** exposes a typed `window.api` surface (see `src/preload/index.ts`).
- **Renderer** is an Angular 21 standalone-component app with NgRx. It is a view over
  main-process state — no business logic, no direct DB access.

## Data layer (Drizzle + drizzle-kit push)

- **Schema is the source of truth**: `src/main/db/schema.ts` declares every
  table, index, foreign key, default, and CHECK constraint. TS field names are
  camelCase; the SQL column names (snake_case) are passed as the first argument
  to each column helper (`integer('hourly_rate_cents')`). Inferred types come
  via `typeof tableName.$inferSelect` / `$inferInsert` — do not hand-write
  `Row` types.
- **`src/main/db/index.ts`** exports two handles:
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
- **Dev diagnostics HTTP bridge:** `HARDLY_WORKING_DIAGNOSTICS_HTTP=1 npm run dev`
  starts a main-process-only JSON server on `127.0.0.1` for local introspection
  and IPC debugging. It is not a user-facing feature. The server lives in
  `src/main/diagnostics/server.ts`, logs its selected URL, and shuts down during
  `before-quit`. Use `HARDLY_WORKING_DIAGNOSTICS_HTTP_PORT` only when a fixed
  local port is needed. IPC handlers are invoked via `POST /ipc/<channel>` with
  body `{"args": [...]}`; the handler resolved is the same one
  `ipcMain.handle` is bound to (registered through `src/main/ipc/registry.ts`),
  so the bridge cannot diverge from the renderer's IPC surface. Non-IPC
  endpoints — `GET /health`, `GET /debug/db-path`, `GET /debug/db/counts`,
  `GET /debug/db/schema`, `GET /debug/db/integrity`, `POST /debug/db/query`,
  and `GET /debug/watcher/status` — exist for raw DB and watcher
  introspection. DB endpoints call the same shared diagnostics DB helpers as the
  CLI.
- **MCP diagnostics wrapper:** `npm run mcp` starts `src/mcp/server.mjs`, a
  stdio MCP server for coding agents. It must stay a strict wrapper: DB tools
  call `src/diagnostics/db.mjs`; live tools call the local HTTP diagnostics API
  configured with `HARDLY_WORKING_DIAGNOSTICS_URL`. Do not import or launch
  Electron from MCP, do not bind network listeners from MCP, and do not copy
  project snapshot, event query, activity-period, IPC, watcher, or integrity
  logic into MCP.

## Terminology: `logs` vs `events`

The canonical name in the data layer is **events**. In `src/shared/ipc.ts`, the preload, and
`src/main/` everything says `event` / `EventKind` / `EventRow` / `events:query`.

The renderer keeps `logs` on user-facing surfaces only: the `/projects/:id/logs` route, the
`ProjectLogs` component, the sidebar label "Logs", the NgRx state field `logs`/`logFilters`,
and action names like `fetchProjectLogsTriggered`. Translation happens at the
`window.api.events.*` call site inside effects. Do not propagate either rename further without
a reason.

## Layout cheatsheet

```
src/
  main/
    db/
      index.ts                          # `db` (Drizzle) + `sqlite` (raw) handles
      schema.ts                         # Drizzle table definitions — source of truth
      path.ts                           # userData path resolution (Electron-free)
    diagnostics/server.ts               # opt-in localhost JSON diagnostics bridge
    services/                           # watchers, sync, period resolver, project updates
    ipc/                                # one file per channel group; index.ts registers all
  preload/index.ts                      # typed window.api bridge
  diagnostics/                          # Node-only shared diagnostics helpers for CLI/MCP/HTTP
  mcp/server.mjs                        # stdio MCP wrapper over diagnostics helpers + HTTP
  shared/ipc.ts                         # shared types + IPC channel constants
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
  schema with `src/main/db/schema.ts` before each. Run `npm run db:push`
  directly if you want to preview the diff without launching the app.
- DB driver split: runtime is `better-sqlite3` via Drizzle; drizzle-kit uses
  `@libsql/client` (`dialect: 'turso'` in `drizzle.config.ts`) to avoid an
  ABI clash with Electron's rebuild of `better-sqlite3`. See "Data layer"
  for details.

## Conventions

- No "component" suffix on Angular classes/selectors (latest Angular style).
- Action naming: `<Subject> <Verb> Triggered|Success|Failure`, e.g.
  `Fetch Project Logs Triggered`. Effects are functional (`createEffect(..., { functional:
  true })`).
- ISO-8601 UTC strings everywhere for timestamps; lexical comparison is safe, convert to
  `Date.parse` ms only for arithmetic.
- When adding a new IPC channel: add the constant and types to `src/shared/ipc.ts`, expose
  via `src/preload/index.ts`, register the handler in `src/main/ipc/<group>.ts`, and
  import that file from `src/main/ipc/index.ts`.
