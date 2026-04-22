---
title: "Rolling Cost Cap for AI Features"
aliases: [ai-daily-cap, aiDailyCapCents, rolling-24h-cost-cap]
tags: [ai, cost-management, user-settings, rate-limiting]
sources:
  - "daily/2026-04-21.md"
created: 2026-04-21
updated: 2026-04-21
---

# Rolling Cost Cap for AI Features

RepoVault implements a per-user daily cost cap for AI features via an `aiDailyCapCents` field in UserSettings, defaulting to $5/day (500 cents). The cap uses a rolling 24-hour window rather than a calendar-day reset, preventing cost spikes at day boundaries. Spend visibility is always present — an indicator in the side navigation shows current usage, with a detailed progress bar available in the Settings page.

## Key Points

- `aiDailyCapCents` is a per-user UserSettings field with a default of 500 (representing $5.00/day)
- The cap operates on a rolling 24-hour window, not a midnight-reset calendar day
- When the cap is reached, classification requests are rejected until older spend ages out of the window
- An always-visible spend indicator in the side navigation provides continuous cost awareness
- The Settings page shows a progress bar with detailed spend breakdown

## Details

AI features that make API calls to external LLM providers (such as the commit classification pipeline) incur per-request costs that can accumulate quickly, especially during bulk operations like initial repository sync. Without a cost cap, a user syncing a large repository could trigger thousands of classification requests in a single session, generating unexpected charges. The rolling cost cap provides a safety net that is both user-configurable and visible.

The rolling 24-hour window was chosen over a calendar-day reset to prevent a common abuse pattern: a user hitting the cap late in the day, waiting for midnight, and then immediately consuming another full day's budget — effectively spending 2x the intended cap within a few hours. With a rolling window, every dollar spent takes exactly 24 hours to "expire" from the budget, providing consistent rate limiting regardless of when the user is active.

The always-visible spend indicator in the side navigation is a deliberate UX decision. Cost awareness should not require navigating to a settings page — users should see their spend trajectory as they work. The indicator shows current spend as a fraction of the daily cap, changing visual state (e.g., color) as the user approaches the limit. The Settings page provides a more detailed view with per-feature breakdown and the ability to adjust the cap. This two-tier visibility ensures both casual awareness and detailed control.

## Related Concepts

- [[concepts/llm-commit-classification-pipeline]] - The primary consumer of the cost cap, checking budget before each classification batch
- [[concepts/merge-commit-llm-bypass]] - A cost optimization that reduces spend by skipping merge commits

## Sources

- [[daily/2026-04-21.md]] - Decided during Phase 17 discuss-phase: hard cap via `aiDailyCapCents` UserSettings field ($5/day default, rolling 24h), always-visible spend indicator in side nav
