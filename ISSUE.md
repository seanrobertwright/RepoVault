# Bug: Workflow Output Panel Empty Until Node is Manually Selected

**Component:** Archon UI - Workflow Run Viewer (Graph/Logs tabs)
**Severity:** Medium
**Date:** 2026-03-24

## Summary

When viewing archon-architect workflow output, the Graph tab displays only the workflow diagram with no output content. Output only appears after navigating to the Logs tab, clicking on a specific node (e.g., "scan-metrics"), and then returning to the Graph tab.

## Steps to Reproduce

1. Open the Archon app at `http://localhost:5173`
2. Navigate to a completed chat conversation (e.g., "RepoVault - Summarize Existing Codebase Overview")
3. Click the **"archon-architect View"** button to open the workflow run
4. **Observe:** The Graph tab is selected by default but shows **only the workflow diagram** (Zoom In/Out/Fit View controls and React Flow graph) — no output content

   ![Step 4 - Graph tab with no output](screenshots/01-graph-no-output.png)

5. Click the **Logs** tab — the step list appears but no output content is shown

   ![Step 5 - Logs tab, no output selected](screenshots/02-logs-tab.png)

6. Click **scan-metrics** (or any step) — the detailed tool call output and markdown content now renders

   ![Step 6 - scan-metrics output now visible](screenshots/03-scan-metrics-output.png)

7. Click the **Graph** tab again — **now the output content is visible** below the graph, which was missing in step 4

   ![Step 7 - Graph tab with output restored](screenshots/04-graph-output-back.png)

## Expected Behavior

When clicking "View" on an archon-architect run, the Graph tab should immediately display both the workflow diagram AND the agent output content (tool calls, markdown, tables) on initial load — auto-selecting the first node by default.

## Actual Behavior

The output panel is blank on initial load. The user must:

1. Switch to the Logs tab
2. Manually click a node (e.g., scan-metrics)
3. Switch back to the Graph tab

Only then does the output render correctly.

## Root Cause Hypothesis

The workflow run viewer has a lazy-loading or conditional rendering issue where the output/content panel depends on a selected-node state that is `null` on initial load. The Graph tab only renders the output section when a step has been selected at least once. Switching to Logs and clicking a step populates this state, which then persists when returning to Graph.

Possible areas to investigate:

- Initial state of the selected node in the workflow viewer component
- Whether `useEffect` or equivalent lifecycle hook loads default node output on mount
- Whether the Graph tab conditionally renders output based on a selected-node state that isn't initialized

## Impact

- **Severity:** Medium — functionality works but requires non-obvious user interaction
- **User Impact:** Confusing UX; users may think the workflow produced no output
- **Workaround:** Click any node in the Logs tab, then return to Graph tab

## Environment

- Application: Archon Orchestrator
- URL: `http://localhost:5173`
- Workflow: archon-architect
- OS: Windows 11 Pro
