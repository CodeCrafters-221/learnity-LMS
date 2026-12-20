# Unified Scrimba Studio Implementation Plan

> **For agentic workers:** Execute tasks sequentially with verification after each chunk. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the cramped admin practice modal with a full-screen **Unified Scrimba Studio** (`/admin/pratique`, `/admin/pratique/nouveau`, `/admin/pratique/[kind]/[slug]`), add real per-step code snapshots (`scrimSteps`), optional voice notes, a visual test builder, a Red/Green certification gate, and Scrimba pause-to-edit audio playback on the learner side.

**Architecture:** Extract shared IDE primitives (`LabCodeEditor`, `LabPreviewConsole`) from `components/lab/PracticeStudio.tsx` so admin authoring and learner playback share the exact same Monaco + sandbox preview + timeline engine. Extend `CodingExercise`, `CodingChallenge`, and `GuidedProject` with optional `scrimSteps?: ScrimCheckpoint[]` for 100% backwards compatibility. Promote Practice & Projects to a top-level admin hub (`/admin/pratique`) mirroring `/admin/formations`.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript 5.9, Convex, Monaco Editor (`@monaco-editor/react`), Tailwind CSS 4, `lucide-react`, `sonner`, Node `MediaRecorder` / sandbox `executeInIsolatedSandbox`.

---

## Chunk 1: Data Model, Pure Helpers & APIs

### Task 1: Add `ScrimCheckpoint` type and schema fields

**Files:**
- Modify: `lib/core/lab-types.ts`
- Modify: `convex/schema.ts`
- Modify: `convex/codingExercises.ts`
- Modify: `convex/codingChallenges.ts`
- Modify: `convex/projects.ts`
- Modify: `app/api/admin/route.ts`

- [ ] **Step 1:** Add `ScrimCheckpoint` interface and optional `scrimSteps?: ScrimCheckpoint[]` to `CodingExercise`, `CodingChallenge`, and `GuidedProject` in `lib/core/lab-types.ts`.
- [ ] **Step 2:** Export `scrimCheckpointValidator` in `convex/schema.ts` and add `scrimSteps: v.optional(v.array(scrimCheckpointValidator))` to `codingExercises`, `codingChallenges`, and `projects`.
- [ ] **Step 3:** Add `scrimSteps: v.optional(v.array(scrimCheckpointValidator))` to the `upsert*` mutation args in `convex/codingExercises.ts`, `convex/codingChallenges.ts`, and `convex/projects.ts`.
- [ ] **Step 4:** Pass through sanitized `scrimSteps` in `app/api/admin/route.ts` for `upsert_coding_exercise`, `upsert_coding_challenge`, and `upsert_guided_project`.
- [ ] **Step 5:** Run `npx tsc --noEmit` to verify types compile.

### Task 2: Pure helper modules (`lab-health.ts`, `test-builder.ts`, `studio-checkpoints.ts`) + Unit Tests

**Files:**
- Create: `lib/core/lab-health.ts`
- Create: `lib/core/test-builder.ts`
- Modify: `components/lab/studio-checkpoints.ts`
- Create: `tests/unified-scrimba-studio.test.mjs`

- [ ] **Step 1:** Create `lib/core/lab-health.ts` with `getLabItemHealth(item)` computing readiness (`ready` / `incomplete`), missing checks, `scrimStepsCount`, `hasAudio`, `hasTests`, and catalog KPI helpers.
- [ ] **Step 2:** Create `lib/core/test-builder.ts` with:
  - `buildFunctionCallAssertion(fnName, argsJson, expectedJson)` → `{ label, assertionCode }`
  - `buildPatternTest(...)` for `html_contains`, `css_contains`, `console_includes`
  - `parseFunctionCallAssertion(assertionCode)` → optional structured params for visual round-tripping
- [ ] **Step 3:** Update `components/lab/studio-checkpoints.ts` so `StudioCheckpoint` includes optional `audioUrl`, `audioDurationSec`, `focusFile`, and `buildStudioCheckpoints` accepts optional `scrimSteps?: ScrimCheckpoint[]` (using sorted `scrimSteps` when present, falling back cleanly otherwise).
- [ ] **Step 4:** Write and run unit tests verifying `buildStudioCheckpoints`, `test-builder`, and `lab-health`.

### Task 3: Audio storage/streaming & Sandbox Red/Green certification API

**Files:**
- Create: `lib/server/lab-audio-storage.ts`
- Create: `app/api/admin/lab-audio/route.ts`
- Create: `app/api/lab/audio/[filename]/route.ts`
- Modify: `app/api/sandbox/execute/route.ts`
- Create: `app/api/admin/lab-certify/route.ts`

- [ ] **Step 1:** Create `lib/server/lab-audio-storage.ts` (mirrors `resource-storage.ts`): magic-byte validation for `.webm`, `.mp4`, `.m4a`, `.ogg`, `.mp3` (max 10 MB), save & resolve helpers.
- [ ] **Step 2:** Create `POST /api/admin/lab-audio` (same-origin + `isStaffRole` check) saving uploaded audio and returning `{ audioUrl: '/api/lab/audio/...', filename, contentType, size }`.
- [ ] **Step 3:** Create `GET /api/lab/audio/[filename]` supporting HTTP `Range` (`206 Partial Content`) for smooth seeking in the timeline player.
- [ ] **Step 4:** Fix `app/api/sandbox/execute/route.ts` to allow authenticated staff to pass draft `tests` directly without recording a learner submission or awarding XP.
- [ ] **Step 5:** Create `POST /api/admin/lab-certify` (same-origin + `isStaffRole`) running `starterFiles` vs `tests` (Red) and `solutionFiles` vs `tests` (Green), returning `{ certified, redPassed, greenPassed, starterResult, solutionResult }`.

---

## Chunk 2: Shared IDE Primitives & Admin Studio

### Task 4: Extract shared `LabCodeEditor` & `LabPreviewConsole`

**Files:**
- Create: `components/lab/LabCodeEditor.tsx`
- Create: `components/lab/LabPreviewConsole.tsx`

- [ ] **Step 1:** Create `LabCodeEditor.tsx` wrapping Monaco Editor (`@monaco-editor/react`, Tailwind IntelliSense, 6s lightweight textarea fallback, `changedLines` diff decorations, `onChange` & `onMount` hooks).
- [ ] **Step 2:** Create `LabPreviewConsole.tsx` exporting `buildSandboxedSrcDoc` plus the Preview (`desktop`/`mobile`) / Console / Tests tab pane.

### Task 5: Authoring components (`AudioNoteRecorder`, `TestBuilderPanel`, `ScrimTimelineEditor`)

**Files:**
- Create: `components/lab/AudioNoteRecorder.tsx`
- Create: `components/lab/TestBuilderPanel.tsx`
- Create: `components/lab/ScrimTimelineEditor.tsx`

- [ ] **Step 1:** Create `AudioNoteRecorder.tsx`: browser `MediaRecorder` record/stop/timer, upload via `POST /api/admin/lab-audio`, fallback audio file picker, inline preview player, remove button, graceful mic-denied handling.
- [ ] **Step 2:** Create `TestBuilderPanel.tsx`: Visual (No-Code function call / pattern) vs Expert JS assertion mode, Red/Green certification summary banner (`Départ doit échouer` / `Solution doit réussir`), add/reorder/delete tests.
- [ ] **Step 3:** Create `ScrimTimelineEditor.tsx`: horizontal track (`Départ` → `Étape N` → `Solution`), **`+ Capturer une étape`**, inline label & note editing, `focusFile` selector, reorder `←`/`→`, delete step, `Comparer` diff toggle, and embedded `AudioNoteRecorder`.

### Task 6: Full-screen Admin Authoring Studio & routes

**Files:**
- Create: `components/admin/pratique/LabAuthoringStudio.tsx`
- Create: `app/admin/pratique/nouveau/page.tsx`
- Create: `app/admin/pratique/[kind]/[slug]/page.tsx`

- [ ] **Step 1:** Create `LabAuthoringStudio.tsx`:
  - Full-screen `h-screen` dark studio (`#141413`)
  - Top bar: back to `/admin/pratique`, inline title edit, save status, **`Édition` ↔ `Aperçu Étudiant`** live switch (renders real `PracticeStudio` with unsaved draft), **`Certifier`** button, `Publié / Brouillon` toggle, `Enregistrer` (`Ctrl+S`)
  - Center split-screen: `LabCodeEditor` (editing active step's files) | tabs `Aperçu / Console`, `Tests`, `Pédagogie` (dynamic lists for objectives/instructions/criteria)
  - Bottom bar: `ScrimTimelineEditor`
  - Unsaved changes `beforeunload` guard & non-blocking warning when publishing without Red/Green certification
  - Dual persistence (Convex mutations when configured + `/api/admin` API route)
- [ ] **Step 2:** Wire `/admin/pratique/nouveau/page.tsx` (`?kind=exercise|challenge|project`).
- [ ] **Step 3:** Wire `/admin/pratique/[kind]/[slug]/page.tsx`.

---

## Chunk 3: Top-Level Admin Catalog Hub (`/admin/pratique`)

### Task 7: Promote Practice & Projects to `/admin/pratique`

**Files:**
- Create: `app/admin/pratique/page.tsx`
- Modify: `components/layout/AdminShell.tsx`
- Modify: `app/admin/gestion/page.tsx`

- [ ] **Step 1:** Create `app/admin/pratique/page.tsx` with:
  - Header + `Nouveau contenu` menu/links (Exercice / Défi / Projet → `/admin/pratique/nouveau?kind=...`)
  - 4 KPI cards (Published/Draft, With Scrimba steps & audio, Missing tests, Average pass rate from `exerciseSubmissions`)
  - Sub-tabs (`Tous`, `Exercices`, `Défis`, `Projets`), search, quick filters (`Publié`, `Brouillon`, `Sans tests`, `Sans cours lié`, `Avec audio`), Grid/Table toggle persisted in `localStorage`
  - Health badges via `getLabItemHealth`
  - Actions: Edit (`<Link>` to Studio), Learner view, Duplicate, Quick publish toggle, Delete (confirm dialog only)
- [ ] **Step 2:** Move « Pratique & Projets » to `Vue d’ensemble` in `components/layout/AdminShell.tsx` pointing to `/admin/pratique`.
- [ ] **Step 3:** Remove the `pratique` tab content from `app/admin/gestion/page.tsx` and redirect `/admin/gestion?tab=pratique` → `/admin/pratique`.

---

## Chunk 4: Learner Scrimba Playback & Verification

### Task 8: Upgrade Learner `PracticeStudio` & `CheckpointTimeline`

**Files:**
- Modify: `components/lab/CheckpointTimeline.tsx`
- Modify: `components/lab/PracticeStudio.tsx`
- Modify: `app/pratique/[slug]/PracticeExerciseClient.tsx`
- Modify: project workspace page if present (`app/projets/[slug]/...`)

- [ ] **Step 1:** Add optional `scrimSteps?: ScrimCheckpoint[]` prop to `CodeWorkspaceProps` in `PracticeStudio.tsx` and pass it into `buildStudioCheckpoints`.
- [ ] **Step 2:** Update diff highlighting to compare active checkpoint against **previous checkpoint (`N - 1`)** and switch to `focusFile` when selecting a checkpoint.
- [ ] **Step 3:** Add compact audio player inside `CheckpointTimeline.tsx` (Play/Pause, seek bar, current/total duration, subtle volume icon on pills with audio, graceful broken-audio fallback).
- [ ] **Step 4:** Implement Scrimba **Pause-to-Edit**: typing in Monaco immediately pauses audio playback and shows `Modifié librement` + `Revenir à l'étape`.
- [ ] **Step 5:** Pass `scrimSteps` from `PracticeExerciseClient.tsx` and `/projets/[slug]`.

### Task 9: Final Verification

- [ ] **Step 1:** Run `npx tsc --noEmit` and fix any TypeScript errors.
- [ ] **Step 2:** Run `npm run lint` on modified/created files.
- [ ] **Step 3:** Run unit tests (`tests/unified-scrimba-studio.test.mjs`).
- [ ] **Step 4:** Check `git status` and summarize completed changes.
