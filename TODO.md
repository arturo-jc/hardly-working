# TODO

Follow-ups from the NgRx feature split that we skipped in this pass. Each item names files and includes enough context to pick up fresh.

## `loaded()` in project-settings flips true during fetch

`src/renderer/src/app/projects/project/project-settings/project-settings.ts:69` —
`loaded = computed(() => state().id !== null)`. The reducer's `fetchProjectTriggered`
handler sets `id` immediately (alongside `loading: true`), so `loaded()` returns `true`
before data arrives. Template at `project-settings.html:9` gates the form on `loaded()`
and the loading spinner on `loading() && !loaded()`, so the form shows with empty
values during the fetch instead of the spinner. Fixing this interacts with in-place
update UX — during `updateProjectTriggered` we *want* the form to stay visible — so
decide: (a) add a separate `hasLoaded: boolean` flag to `ProjectState`, set on first
`fetchProjectSuccess`, cleared on `projectCleared`/`fetchProjectTriggered`, or
(b) key `loaded` off `created_at !== ''` (cleared by the reducer's `...initialState`
reset on fetchTriggered, preserved during update since that handler doesn't reset).

## Timeline reducer resets state on `fetchActivityPeriodsTriggered`

`src/renderer/src/app/projects/project/project-timeline/timeline.reducer.ts` (around
line 21, the `fetchActivityPeriodsTriggered` handler spreading `...initialState`).
Same shape as the logs bug we just fixed, but FullCalendar's `datesSet` doesn't
re-fire on unmount/remount the way PrimeNG's `p-table` lazy-load did, so no loop is
observed today. If we ever swap calendar libraries or change the template gating,
this trap reappears. Mirror the fix applied in `logs.reducer.ts`: preserve
`activityPeriods` across refetches for the same projectId/window.

## Triplicated `projectId` in state + stale-response guards

`project.reducer.ts`, `logs.reducer.ts`, `timeline.reducer.ts` all carry a
`projectId: number | null` and repeat the `if (s.projectId !== projectId) return s;`
guard in every handler. The router param is already the source of truth — a shared
selector over `selectRouteParam('projectId')` could replace the in-state copy and
remove every guard. Not strictly necessary, but meaningfully reduces boilerplate if
we add more page-scoped features. Risk: requires re-establishing the stale-response
story using effect-level cancellation (`switchMap` on projectId changes) instead of
reducer filters.

## Near-identical nav-driven "sync on navigate" effect scaffold

`project.effects.ts:49-63`, `logs.effects.ts:49-72`, `timeline.effects.ts:43-53`
all share the shape: `ofType(routerNavigatedAction)` → `concatLatestFrom` with
`selectRouteParam('projectId')` (and optionally `selectUrl`) →
`distinctUntilChanged` → dispatch triggered/cleared. Worth extracting a helper like
`createOnRouteEffect({ routeMatch, onEnter, onLeave })` if we add a fourth feature
that uses this pattern. With just three call sites it's borderline; not worth
building the abstraction until there's a clear fourth.

## Eager `fetchBrowserProfilesTriggered` at startup

`src/renderer/src/app/app.ts:25` dispatches on startup but
`appFeature.selectBrowserProfiles` is only consumed by `project-settings.ts:73`.
Consider replacing with a nav-driven effect that fetches when the user first enters
`/projects/:id/config`. Minor — existing behavior is correct, just eager.

## `ProjectDetails` spread-collision risk

`src/shared/ipc.ts`: `ProjectDetails = Project & { directories, repos,
browser_profiles }`. If `Project` ever gains a field named `directories`, `repos`,
or `browser_profiles`, the spread in `src/main/ipc/projects.ts:121`
(`{ ...project, directories, repos, browser_profiles }`) silently wins over the
base field. Low risk, worth a brand/nominal type or a type-level assertion to lock
the shape.

## State drift: `projectsFeature.projects[]` vs `projectFeature` — partially addressed

We fixed the update path (`projectsFeature` listens to
`ProjectActions.updateProjectSuccess` and patches the matching list entry). The
list still carries a subset of the project fields (name, timestamps, timeout
params) that are duplicated in `projectFeature`; long-term, consider having
`projectsFeature.projects` hold only the *list-view-relevant* fields (id, name,
last_updated_at) and deriving everything else from `projectFeature` / a per-id
fetch.
