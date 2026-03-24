---
status: complete
phase: 12-configurable-glow-intensity
source: [12-01-SUMMARY.md, 12-02-SUMMARY.md]
started: 2026-03-24T23:20:00Z
updated: 2026-03-24T23:30:00Z
---

## Current Test

[testing complete]

## Tests

### 1. Glow selector visible in sidebar
expected: Sidebar footer shows "Glow" label with Off/Light/Medium/Heavy buttons below the theme color dots. When sidebar is collapsed, the glow selector is hidden.
result: pass

### 2. Off level disables all glow
expected: Clicking "Off" removes all glow shadows from cards, buttons, stat bar, and other bordered/elevated UI elements. No visible box-shadow glow anywhere.
result: pass

### 3. Light level shows subtle glow
expected: Clicking "Light" shows a subtle, gentle glow on cards and bordered elements. Noticeably dimmer than the default look.
result: pass

### 4. Medium level matches previous default
expected: Clicking "Medium" restores the glow intensity that was the default before this feature. Cards and elements look the same as they did before Phase 12.
result: pass

### 5. Heavy level shows intense glow
expected: Clicking "Heavy" produces dramatic, intense glow on all cards and bordered elements. Clearly brighter/larger than Medium.
result: pass

### 6. Active button has glow border
expected: The currently selected glow level button has a glowing border highlight using the theme's glow color. Other buttons have a plain border.
result: pass

### 7. Hover pulse animation
expected: Hovering over a repo card shows a pulsing glow animation (shadow grows and shrinks). On "Off" level, no pulse animation appears on hover.
result: pass

### 8. Glow persists across page refresh
expected: Select a non-default glow level (e.g., Heavy), refresh the page. The glow level is restored immediately with no flash of a different level.
result: pass

### 9. Glow follows theme switching
expected: Switch between themes using the color dots. The glow color changes to match each theme's accent color at the current glow intensity.
result: pass

## Summary

total: 9
passed: 9
issues: 0
pending: 0
skipped: 0

## Gaps

[none]
