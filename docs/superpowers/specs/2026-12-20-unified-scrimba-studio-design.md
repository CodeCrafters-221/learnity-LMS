# Unified Scrimba Studio — Design Specification

Date: 2026-12-20
Status: Approved by user

## 1. Context & Goal

Learnity currently offers a Scrimba-inspired dark IDE for learners (`components/lab/PracticeStudio.tsx`) with Monaco Editor, live preview, console, and a bottom `CheckpointTimeline`. However:

- On the **admin side**, practice exercises, challenges, and guided projects are edited inside a cramped modal inside `/admin/gestion?tab=pratique` (`components/admin/PracticeLabPanel.tsx`) using plain `<Textarea>` fields for code and instructions.
- On the **admin sandbox check**, `handleVerifySolution` sends `tests: form.tests` and expects `data.result`, while `app/api/sandbox/execute/route.ts` ignores `body.tests` and returns `{ execution }`.
- On the **learner side**, intermediate checkpoints in `components/lab/studio-checkpoints.ts` have no real code snapshots and reuse `starterFiles`.

**Goal:** Replace the modal with a full-screen **Unified Scrimba Studio** promoted to top-level admin navigation (`/admin/pratique` + `/admin/pratique/nouveau` + `/admin/pratique/[kind]/[slug]`), sharing the same Monaco + preview/console + timeline engine between admin authoring and learner playback, with:

- Real code snapshots per step (`scrimSteps`)
- Optional short voice notes recorded in-browser per step
- Visual no-code test builder + Expert JS assertion mode
- Red/Green certification gate (Starter fails, Solution passes 100%)
- Pause-to-edit Scrimba learner experience with compact audio player and per-step diff highlighting

## 2. Data Model, Audio Storage & Sandbox Red/Green API

### 2.1 `ScrimCheckpoint` (100% backwards compatible)

Added as an optional field `scrimSteps?: ScrimCheckpoint[]` on `CodingExercise`, `CodingChallenge`, and `GuidedProject` in:
- `lib/core/lab-types.ts`
- `convex/schema.ts` (`scrimCheckpointValidator`)
- `convex/codingExercises.ts`, `convex/codingChallenges.ts`, `convex/projects.ts`
- `app/api/admin/route.ts`

```ts
export interface ScrimCheckpoint {
  id: string;
  order: number;
  label: string;
  note: string;
  kind: 'start' | 'step' | 'solution';
  files: WorkspaceFiles;
  audioUrl?: string;
  audioDurationSec?: number;
  focusFile?: WorkspaceTabKey;
}
```

Compatibility rules:
- When `scrimSteps` is absent or empty, `buildStudioCheckpoints` falls back to generating default steps from `starterFiles`, `instructions`, and `solutionFiles`.
- When saving from the Studio, the first step (`kind: 'start'`) stays synced to `starterFiles` and the last step (`kind: 'solution'`) stays synced to `solutionFiles`.

### 2.2 Optional Audio Upload & Streaming

Following `lib/server/resource-storage.ts`:
- `lib/server/lab-audio-storage.ts`: stores uploaded audio files under `uploads/lab-audio` (with `/tmp/learnity-uploads/lab-audio` fallback), validates magic bytes and extensions (`.webm`, `.mp4`, `.m4a`, `.ogg`, `.mp3`), max 10 MB, sanitized filenames.
- `POST /api/admin/lab-audio`: verifies same-origin + staff RBAC, accepts `multipart/form-data` audio file, returns `{ audioUrl, filename, contentType, size }`.
- `GET /api/admin/lab-audio/[filename]` (or `/api/lab/audio/[filename]` so learners can stream it cleanly): streams audio with HTTP `Range` support (`206 Partial Content` / `200 OK`) and `X-Content-Type-Options: nosniff`.
  - Use **`/api/lab/audio/[filename]`** for GET so both admins and learners can play step audio notes.

### 2.3 Sandbox Draft Preview & Red/Green Certification Gate

- Update `app/api/sandbox/execute/route.ts`:
  - When the caller is authenticated staff (`isStaffRole(sessionUser?.role)`) and sends `tests` directly in the request body (draft preview mode), execute those tests without recording a learner submission or awarding XP.
  - Keep existing learner path unchanged (server-side authoritative tests only).
- New endpoint `POST /api/admin/lab-certify`:
  - Verifies same-origin + staff RBAC.
  - Runs `executeInIsolatedSandbox` twice:
    1. `starterFiles` vs `tests` → `redPassed = !starterResult.allPassed` (if `tests.length > 0`)
    2. `solutionFiles` vs `tests` → `greenPassed = solutionResult.allPassed` (if `tests.length > 0`)
  - Returns `{ certified: redPassed && greenPassed, redPassed, greenPassed, starterResult, solutionResult }`.

## 3. Admin Navigation & Catalog Hub (`/admin/pratique`)

### 3.1 Top-level Navigation
- Promote **« Pratique & Projets »** to the `Vue d’ensemble` group in `components/layout/AdminShell.tsx` pointing to `/admin/pratique` (active when `pathname.startsWith('/admin/pratique')`).
- Remove the `pratique` tab from `app/admin/gestion/page.tsx` and redirect `/admin/gestion?tab=pratique` → `/admin/pratique` so legacy links remain valid.

### 3.2 Catalog Page (`/admin/pratique`)
Inspired by `app/admin/formations/page.tsx`, with no creation/editing modal:
- Header with title and primary CTA linking to `/admin/pratique/nouveau` (plus quick type links: Exercice / Défi / Projet).
- 4 compact KPI cards computed from `state`:
  - Published / Draft count
  - With Scrimba steps (and audio count)
  - Missing automated tests (quality warning)
  - Average pass rate (from `exerciseSubmissions`)
- Filters & View toggle:
  - Sub-tabs: `Tous` · `Exercices` · `Défis` · `Projets`
  - Search input (title, slug, technology, linked course)
  - Quick filters: `Publié`, `Brouillon`, `Sans tests`, `Sans cours lié`, `Avec audio`
  - Grid / Table view toggle persisted in `localStorage`
- Health helper `lib/core/lab-health.ts`:
  - Computes readiness status (`Prêt` / `Incomplet`), missing items, step count, and audio presence.
- Card / Row actions:
  - Edit → `<Link href="/admin/pratique/[kind]/[slug]">`
  - Open learner view → `/pratique/[slug]` or `/projets/[slug]`
  - Duplicate (creates a draft copy `<slug>-copie`)
  - Quick Publish / Unpublish toggle
  - Delete (lightweight confirmation dialog only)

## 4. Admin Authoring Studio (`/admin/pratique/[kind]/[slug]` & `/nouveau`)

Full-screen `h-screen` dark studio (`#141413`) mirroring `PracticeStudio.tsx`:

- **Top bar (52 px)**:
  - Back link to `/admin/pratique`
  - Inline editable title + kind/language badge + save indicator (`Sauvé` / `Non sauvé` / `Enregistrement…`)
  - Mode toggle: **`Édition` ↔ `Aperçu Étudiant`** (renders real `PracticeStudio` live with unsaved draft data)
  - **`Certifier`** button triggering `POST /api/admin/lab-certify` with status pill (`Certifié` / `À vérifier` / `Échec`)
  - `Publié / Brouillon` toggle + `Enregistrer` (`Ctrl+S`)
- **Center split-screen**:
  - **Left pane**: `LabCodeEditor` (shared Monaco wrapper + lightweight fallback + diff line decorations) editing the **active checkpoint's files** (`index.html`, `style.css`, `script.js`, `main.ts` + add file button).
  - **Right pane**: tabbed utility panel:
    1. `Aperçu / Console` (`LabPreviewConsole`): sandboxed iframe srcDoc + viewport toggle + console output + Run active step button.
    2. `Tests` (`TestBuilderPanel`): visual no-code test builder + expert JS assertion mode + Red/Green certification report.
    3. `Pédagogie`: slug, category, primary language, difficulty, duration/hours, XP, linked course, tags/skills, accent variant, description, tagline, dynamic list editors for objectives/instructions/validation criteria, solution explanation.
- **Bottom bar (`ScrimTimelineEditor`)**:
  - Horizontal track of checkpoints: `Départ` → `Étape N` → `Solution`.
  - **`+ Capturer une étape`**: clones current Monaco files into a new intermediate checkpoint before `Solution`.
  - Active step editor bar: inline label, pedagogical note, `focusFile` selector, reorder (`←` / `→`), delete (except `Départ` & `Solution`), diff toggle (`Comparer`), and `AudioNoteRecorder` (record via `MediaRecorder`, stop, preview, upload via `POST /api/admin/lab-audio`, or delete).

### Modular Component Breakdown
- `components/lab/LabCodeEditor.tsx` — shared Monaco wrapper + fallback + diff decorations
- `components/lab/LabPreviewConsole.tsx` — shared sandboxed iframe preview + console
- `components/lab/TestBuilderPanel.tsx` — visual + expert test builder + Red/Green report
- `components/lab/AudioNoteRecorder.tsx` — browser `MediaRecorder` / audio file upload / compact playback
- `components/lab/ScrimTimelineEditor.tsx` — bottom authoring timeline
- `components/admin/pratique/LabAuthoringStudio.tsx` — full-screen admin studio + live Student Preview switch
- `lib/core/lab-health.ts` — catalog health & KPI calculation
- `lib/core/test-builder.ts` — pure helpers to build/parse visual `js_eval` assertions

## 5. Learner Playback Experience (`PracticeStudio` & `CheckpointTimeline`)

- `buildStudioCheckpoints` accepts optional `scrimSteps?: ScrimCheckpoint[]`. If non-empty, uses sorted `scrimSteps` directly; otherwise falls back to legacy behavior.
- `PracticeExerciseClient.tsx` and `/projets/[slug]` pass `scrimSteps` into `PracticeStudio`.
- Selecting a checkpoint loads its real `files` snapshot, switches to `focusFile` if defined, and highlights lines changed relative to the **previous step** (`N - 1`).
- Compact audio player inside `CheckpointTimeline` (rendered only when active checkpoint has `audioUrl`): Play/Pause, seek bar, current/total duration, subtle volume icon on step pills that have audio.
- **Scrimba Pause-to-Edit rule**: editing code in Monaco automatically pauses audio playback and marks the checkpoint `Modifié librement` with a `Revenir à l'étape` button.
- Solution checkpoint stays locked until explicitly clicked by the learner.

## 6. Error Handling & Security

- Microphone denied/unsupported: graceful inline notice in `AudioNoteRecorder`; file upload remains available.
- Unsaved changes warning (`beforeunload`) when leaving the Studio with dirty state.
- Publishing without passing Red/Green shows a clear non-blocking warning (saving as draft is always permitted).
- Broken/missing audio URL degrades silently to an unavailable state without breaking the IDE.
- All admin endpoints enforce `verifySameOriginRequest` and `isStaffRole`.

## 7. Verification Strategy

- `npx tsc --noEmit`
- `npm run lint` on created/modified files
- Unit tests via `node --test` (or tsx/node) covering:
  - `buildStudioCheckpoints` (with `scrimSteps` vs legacy fallback)
  - `lib/core/test-builder.ts` (visual assertion generation & parsing)
  - `lib/core/lab-health.ts` (readiness score calculation)
- Manual/browser verification of `/admin/pratique`, `/admin/pratique/nouveau`, `/admin/pratique/exercise/[slug]` (edit + Student Preview + Red/Green certify), and `/pratique/[slug]`.
