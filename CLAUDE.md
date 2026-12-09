# Working in this repo

## React: avoid `useEffect`

Don't reach for `useEffect`. Most uses have a better home:

- **Data a page needs**: the route's `loader` / `clientLoader`. For parts that can wait, return a promise and render it with `<Suspense>` + `<Await errorElement>`.
- **Writes**: `action` / `clientAction`, or `useFetcher`. Cache invalidation belongs there too.
- **Values computed from props or state**: work them out during render (`useMemo` only if it's measurably slow).
- **Responding to a user action**: do it in the event handler, not in an effect that watches the state the handler set.
- **Resetting state when an input changes**: give the component a `key`.
- **Subscribing to something outside React** (a store, IndexedDB changes, media queries, the network): `useSyncExternalStore`.
- **Touching a DOM node when it mounts**: a callback ref.

If an effect really is the right tool, for example to sync with a third-party widget or browser API that has no subscribe/snapshot shape:

1. Put a comment directly above it starting `// useEffect:` that says why none of the above fits.
2. Call it out when you report the change, and in the PR description, so it gets a second look.
