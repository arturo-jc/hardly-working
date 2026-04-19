# TODO

Follow-ups still open. Each item names files and includes enough context to pick up fresh.

## State drift: `projectsFeature.projects[]` vs `projectFeature` — partially addressed

We fixed the update path (`projectsFeature` listens to
`ProjectActions.updateProjectSuccess` and patches the matching list entry). The
list still carries a subset of the project fields (name, timestamps, timeout
params) that are duplicated in `projectFeature`; long-term, consider having
`projectsFeature.projects` hold only the *list-view-relevant* fields (id, name,
last_updated_at) and deriving everything else from `projectFeature` / a per-id
fetch.
