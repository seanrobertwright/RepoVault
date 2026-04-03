# Grid Scan Hero Panel Implementation Plan

> **For agentic workers:** REQUIRED: Use lril-superpowers:subagent-driven-development (if subagents available) or lril-superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the hero panel's CSS-based background effects with a WebGL Grid Scan effect that matches the active theme.

**Architecture:** Port the ReactBits GridScan component (Three.js + postprocessing), strip the face-api.js webcam dependency, and wire it into the hero panel using the existing `useResolvedHex` hook for theme-aware coloring.

**Tech Stack:** Three.js, postprocessing (bloom/chromatic aberration), WebGL GLSL shaders, React

---

## Chunk 1: Grid Scan Integration

### File Map

| File | Action | Responsibility |
|------|--------|----------------|
| `package.json` | Modify | Add `three`, `postprocessing` dependencies |
| `src/components/ui/grid-scan.tsx` | Create | GridScan component (ReactBits port, no face-api) |
| `src/components/login/hero-panel.tsx` | Modify | Replace GridOverlay/GlowOrbs/ParticleField with GridScan |

---

### Task 1: Install dependencies

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Install three and postprocessing**

Run:
```bash
npm install three postprocessing
```

- [ ] **Step 2: Install Three.js types**

Run:
```bash
npm install -D @types/three
```

- [ ] **Step 3: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore: add three.js and postprocessing dependencies"
```

---

### Task 2: Create GridScan component

**Files:**
- Create: `src/components/ui/grid-scan.tsx`

This is the largest task. The component is a port of the ReactBits GridScan from:
`github.com/DavidHDev/react-bits` at `src/ts-tailwind/Backgrounds/GridScan/GridScan.tsx`

- [ ] **Step 1: Fetch the source**

Run:
```bash
gh api "repos/DavidHDev/react-bits/contents/src/ts-tailwind/Backgrounds/GridScan/GridScan.tsx" --jq '.content' | base64 -d > /tmp/grid-scan-raw.tsx
```

- [ ] **Step 2: Create the component with modifications**

Copy the source to `src/components/ui/grid-scan.tsx` with these modifications:

1. **Add `"use client";`** as the first line (Next.js requirement)

2. **Remove `face-api.js` import** (line 1):
   Delete: `import * as faceapi from 'face-api.js';`

3. **Remove webcam-related props from the type** — remove these props from `GridScanProps`:
   - `enableWebcam`
   - `showPreview`
   - `modelsPath`
   - `sensitivity`

4. **Remove webcam-related default values from the destructuring** — remove these from the component's parameter defaults:
   - `enableWebcam = false,`
   - `showPreview = false,`
   - `modelsPath = '...',`
   - `sensitivity = 0.55,`

5. **Remove the face-api model loading useEffect** — find the useEffect that calls `faceapi.nets.tinyFaceDetector.loadFromUri(modelsPath)` and delete the entire useEffect block.

6. **Remove the webcam useEffect** — find the useEffect that checks `if (!enableWebcam || !modelsReady)` and delete the entire useEffect block.

7. **Remove the webcam-related state variables:**
   - `modelsReady` state
   - `videoRef` ref
   - Any `uiFaceActive` state/ref related to face detection results

   Keep `uiFaceActive` ref but initialize it to `{ tx: 0, ty: 0, s: 0 }` as a constant (other code references it for the skew uniform).

8. **Remove the webcam video element from JSX** — find the `<video>` element and the webcam preview canvas, delete them.

9. **Remove the sensitivity usage** — the line `const s = THREE.MathUtils.clamp(sensitivity, 0, 1);` can be replaced with `const s = 0;` since there's no face tracking.

10. **Keep everything else intact** — the shader code (vert/frag strings), Three.js scene setup, postprocessing pipeline, resize handling, animation loop, scan timing, gyro support, click-to-scan, and all the uniform management.

- [ ] **Step 3: Verify TypeScript compiles**

Run: `npx tsc --noEmit --pretty 2>&1 | grep -i "grid-scan\|error" | head -20`
Expected: no errors related to grid-scan

- [ ] **Step 4: Commit**

```bash
git add src/components/ui/grid-scan.tsx
git commit -m "feat: add GridScan component (ReactBits port, no face-api)"
```

---

### Task 3: Integrate into Hero Panel

**Files:**
- Modify: `src/components/login/hero-panel.tsx`

- [ ] **Step 1: Replace imports**

In `src/components/login/hero-panel.tsx`, replace the three background effect imports (lines 4-6):

```tsx
import { GridOverlay } from "@/components/login/grid-overlay";
import { GlowOrbs } from "@/components/login/glow-orbs";
import { ParticleField } from "@/components/login/particle-field";
```

With:

```tsx
import GridScan from "@/components/ui/grid-scan";
import { useResolvedHex } from "@/hooks/use-resolved-hex";
```

Note: GridScan uses a default export (same pattern as the ReactBits source).

- [ ] **Step 2: Add hook call to HeroPanel function**

In `src/components/login/hero-panel.tsx`, add the hook inside the `HeroPanel` function body, before the return statement (around line 33):

Change:
```tsx
export function HeroPanel({
  effectsStyle,
  logoStyle,
  textStyle,
}: HeroPanelProps) {
  return (
```

To:
```tsx
export function HeroPanel({
  effectsStyle,
  logoStyle,
  textStyle,
}: HeroPanelProps) {
  const glowHex = useResolvedHex("--glow-color");

  return (
```

- [ ] **Step 3: Replace the atmospheric effects layer**

In `src/components/login/hero-panel.tsx`, replace the effects content (around lines 40-44):

```tsx
      {/* Atmospheric effects layer */}
      <div className="absolute inset-0" style={effectsStyle}>
        <GlowOrbs />
        <GridOverlay />
        <ParticleField count={40} />
      </div>
```

With:

```tsx
      {/* Atmospheric effects layer */}
      <div className="absolute inset-0" style={effectsStyle}>
        <GridScan
          linesColor={glowHex}
          scanColor={glowHex}
          scanDirection="pingpong"
          scanDuration={3}
          scanDelay={2}
          scanOpacity={0.5}
          scanGlow={1.5}
          bloomIntensity={1.0}
          enablePost={true}
          className="absolute inset-0"
        />
      </div>
```

Do NOT pass `enableWebcam` — the prop was removed from the type in Task 2.

- [ ] **Step 4: Verify build succeeds**

Run: `npx next build 2>&1 | tail -10`
Expected: Build completes without errors

- [ ] **Step 5: Commit**

```bash
git add src/components/login/hero-panel.tsx
git commit -m "feat: replace hero panel effects with GridScan background"
```
