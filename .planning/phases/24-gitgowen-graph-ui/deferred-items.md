# Deferred Items — Phase 24 GitGowen Graph UI

Out-of-scope discoveries logged during execution (not fixed — see the plan's SCOPE BOUNDARY).

## From 24-03 execution

- **Pre-existing eslint error in `src/components/graph/use-pixi-app.ts:34`** (`react-hooks/refs`:
  "Cannot access refs during render" — `onReadyRef.current = onReady` in the render body).
  This file is owned by 24-01 and was NOT modified by 24-03. `npx eslint src/components/graph`
  therefore reports 1 error, but every file 24-03 created/modified lints clean (exit 0).
  Fixing it means moving the ref assignment into a `useEffect` in a 24-01 file — out of scope
  for 24-03. Recommend a follow-up (or fold into 24-04 which also touches the panel).
