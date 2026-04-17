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

- **Main** owns all persistence and all watchers. SQLite via `better-sqlite3`. DB lives at
  `app.getPath('userData') + '/data/activity.sqlite'` (Linux:
  `~/.config/hardly-working/data/activity.sqlite`).
- **Preload** exposes a typed `window.api` surface (see `src/preload/index.ts`).
- **Renderer** is an Angular 21 standalone-component app with NgRx. It is a view over
  main-process state — no business logic, no direct DB access.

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
    db/index.ts                         # schema + Row types
    services/                           # watchers, sync, period resolver, project updates
    ipc/                                # one file per channel group; index.ts registers all
  preload/index.ts                      # typed window.api bridge
  shared/ipc.ts                         # shared types + IPC channel constants
  renderer/src/app/
    app.{ts,html,routes.ts,config.ts}
    layout/sidebar/
    projects/
      projects.{actions,reducer,effects}.ts
      project-dashboard/
      project-timeline/                 # FullCalendar timeGrid week/day over periods
      project-logs/                     # paginated events view
      project-settings/
      create-project/
    shared/                             # cross-cutting renderer components
```

## Stack notes

- Angular 21, standalone components + signals. No NgModules in new code.
- State: NgRx (`@ngrx/store`, `@ngrx/effects`, `@ngrx/router-store`, `@ngrx/operators`) with
  `createFeature` + functional effects.
- UI: PrimeNG 21 (theme via `@primeuix/themes`) + Tailwind 4. Prefer PrimeNG components over
  native wherever one fits; prefer Tailwind over custom CSS for spacing/layout.
- Timeline: `@fullcalendar/{core,angular,timegrid,interaction}` (free plugins only).
- Build: `electron-vite`. `npm run dev`, `npm run build`, `npm run package`.
- No DB migrations yet — the user wipes `activity.sqlite` (with its `-wal`/`-shm` sidecars)
  between schema changes. Do not write migration code without being asked.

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
