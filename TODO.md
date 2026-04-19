# TODO

Follow-ups still open. Each item names files and includes enough context to pick up fresh.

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

## Eager `fetchBrowserProfilesTriggered` at startup

`src/renderer/src/app/app.ts:25` dispatches on startup but
`appFeature.selectBrowserProfiles` is only consumed by `project-settings.ts:73`.
Consider replacing with a nav-driven effect that fetches when the user first enters
`/projects/:id/config`. Minor — existing behavior is correct, just eager.

## State drift: `projectsFeature.projects[]` vs `projectFeature` — partially addressed

We fixed the update path (`projectsFeature` listens to
`ProjectActions.updateProjectSuccess` and patches the matching list entry). The
list still carries a subset of the project fields (name, timestamps, timeout
params) that are duplicated in `projectFeature`; long-term, consider having
`projectsFeature.projects` hold only the *list-view-relevant* fields (id, name,
last_updated_at) and deriving everything else from `projectFeature` / a per-id
fetch.
