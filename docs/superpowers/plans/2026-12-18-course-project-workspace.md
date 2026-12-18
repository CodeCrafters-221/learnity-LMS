# Course Project Workspace (« IDE Fil Rouge ») Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permettre aux étudiants de conserver et faire évoluer le même dossier de code multi-fichiers (ex. projet fil rouge *Cora*) d'une section de cours à l'autre, avec auto-save continu, extraits de leçon non-destructifs, checkpoints annulables, et ouverture en Split-Screen directement dans la leçon ou en Plein écran.

**Architecture:** Un modèle `CourseProjectWorkspace` indexé par `{userId, courseSlug}` persiste une arborescence légère de fichiers Web (`.html`, `.css`, `.js`, `.ts`) sur trois niveaux (`localStorage` instantané + `/api/lab` `ServerStore` + table Convex `courseWorkspaces`). Un moteur pur dans `lib/core/lesson-workspace.ts` gère l'amorçage initial sans écrasement, l'extraction des blocs de code de chaque section, les snapshots de sécurité et le bundler d'aperçu Live Server multi-pages, consommé par un composant unique `CourseProjectIde` partagé entre la vue Split-Screen de la leçon et la page `/exercice`.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript 5.9, Convex 1.52, Monaco Editor (`@monaco-editor/react`), Tailwind CSS 4, `node:test`.

---

## Chunk 1: Types domaine & Moteur Multi-Fichiers / Live Server (TDD)

### Task 1: Définir les types `CourseProjectWorkspace` et tester le moteur multi-fichiers

**Files:**
- Modify: `lib/core/lab-types.ts`
- Modify: `lib/core/lesson-workspace.ts`
- Create: `lib/core/lesson-workspace.test.ts`

- [ ] **Step 1: Ajouter les types `ProjectFileLanguage`, `CourseWorkspaceFile`, `CourseWorkspaceSnapshot`, `CourseProjectWorkspace` et `LessonCodeSnippet` dans `lib/core/lab-types.ts` et `lib/core/lesson-workspace.ts`**
- [ ] **Step 2: Écrire les tests unitaires dans `lib/core/lesson-workspace.test.ts` couvrant :**
  - Initialisation d'un workspace neuf à partir du cours (ex. *Cora* Section 1).
  - Préservation stricte du code modifié par l'étudiant lors du passage à la Section 2 (zéro écrasement).
  - Extraction des blocs de code de la Section 2 (`extractLessonCodeSnippets`) avec détection du fichier cible (`catalogue.html`, `style.css`, `script.js`).
  - Opérations sur les fichiers : ajout/normalisation de chemin, renommage, interdiction de supprimer `index.html`, plafond 20 fichiers / 48 Ko.
  - Application d'un checkpoint de section avec création automatique de `previousSnapshot` et restauration en 1 clic.
  - Rendu `buildMultiFilePreviewDocument` : injection des `.css` et `.js` locaux, sélection d'une autre page HTML (`catalogue.html`) et script d'interception des liens `<a href="catalogue.html">`.
- [ ] **Step 3: Implémenter les fonctions pures dans `lib/core/lesson-workspace.ts` tout en conservant la compatibilité ascendante des exports existants.**
- [ ] **Step 4: Exécuter `node --test lib/core/lesson-workspace.test.ts` et vérifier que tous les tests passent.**

---

## Chunk 2: Persistance Backend (Convex + `/api/lab` + `AppProvider`)

### Task 2: Schéma Convex, fonctions `convex/courseWorkspaces.ts` et routes `/api/lab`

**Files:**
- Modify: `convex/schema.ts`
- Create: `convex/courseWorkspaces.ts`
- Modify: `lib/server/store.ts`
- Modify: `lib/server/session.ts`
- Modify: `app/api/lab/route.ts`
- Modify: `components/providers/AppProvider.tsx`
- Modify: `components/providers/ConvexAppProvider.tsx`

- [ ] **Step 1: Ajouter la table `courseWorkspaces` dans `convex/schema.ts` avec les validateurs stricts et les index `by_user` et `by_user_course`.**
- [ ] **Step 2: Créer `convex/courseWorkspaces.ts` en syntaxe objet avec `args` + `returns` validators, noms de table explicites sur `ctx.db`, `.withIndex(...)` et `.take(100)` (`listMyWorkspaces`, `getMyWorkspaceByCourse`, `saveMyWorkspace`, `resetMyWorkspaceToSnapshot`).**
- [ ] **Step 3: Étendre `ServerStore` (`store.courseWorkspaces`), `AppState` (`courseWorkspaces`), `serializeClientState` et `ConvexAppSync` pour exposer les workspaces de cours de l'étudiant.**
- [ ] **Step 4: Ajouter les actions `save_course_workspace` et `restore_course_snapshot` dans `app/api/lab/route.ts` avec validation stricte des chemins et tailles.**

---

## Chunk 3: Hook `useCourseWorkspace` & Composant unifié `CourseProjectIde`

### Task 3: Créer le hook de synchronisation résiliente et l'IDE Fil Rouge

**Files:**
- Create: `hooks/use-course-workspace.ts`
- Create: `components/lab/CourseProjectIde.tsx`

- [ ] **Step 1: Créer `hooks/use-course-workspace.ts` gérant :**
  - La réconciliation entre `state.courseWorkspaces`, `localStorage` (le plus récent gagne) et l'amorçage initial du cours.
  - L'auto-save debouncé (800 ms) vers `/api/lab` (et mutation Convex directe si authentifié Convex) + `flushSave()` immédiat sur `Ctrl+S` et démontage.
  - Les actions multi-fichiers (`createFile`, `renameFile`, `deleteFile`, `updateFileContent`, `selectFile`, `setPreviewEntryPath`).
  - Les actions pédagogiques (`insertSnippetIntoFile`, `createOrReplaceFromSnippet`, `applyCourseCheckpoint`, `restorePreviousSnapshot`).
- [ ] **Step 2: Créer `components/lab/CourseProjectIde.tsx` supportant `layout="split" | "fullscreen"` avec :**
  - Barre supérieure compacte : indicateur de sauvegarde temps réel (`cora/`), Live Server ON/OFF, Tailwind ON/OFF, Exécuter, Valider l'atelier (+20 XP), bascule Split ↔ Plein écran / Fermer le split.
  - Barre latérale pliable à 4 onglets : **Extraits de la section** (avec actions 1-clic *Insérer au curseur*, *Créer fichier*, *Checkpoint*), **Explorateur multi-fichiers** (`+ Fichier`, renommer, supprimer), **Mission / Consignes**, et **Coach IA**.
  - Bandeau d'annulation instantanée lorsqu'un `previousSnapshot` est disponible (*« Restaurer mon code précédent »*).
  - Éditeur Monaco (avec insertion directe à la position du curseur via `editorRef`) + Console pliable.
  - Navigateur Live Server intégré avec sélecteur de page HTML (`index.html`, `catalogue.html`…) et navigation par clic sur les liens internes.

---

## Chunk 4: Intégration Split-Screen dans la Leçon & Refactoring `/exercice`

### Task 4: Brancher le Split-Screen dans la page de cours et unifier `/exercice`

**Files:**
- Modify: `components/course/LessonBlocksRenderer.tsx`
- Modify: `app/cours/[slug]/lecons/[lessonId]/page.tsx`
- Modify: `app/cours/[slug]/lecons/[lessonId]/exercice/page.tsx`

- [ ] **Step 1: Enrichir `LessonBlocksRenderer.tsx` avec une callback optionnelle `onOpenInIde?: (snippetIndex?: number) => void` pour ouvrir directement le Split-Screen sur l'extrait cliqué sans recharger ni quitter la leçon.**
- [ ] **Step 2: Ajouter dans `app/cours/[slug]/lecons/[lessonId]/page.tsx` le mode Split-Screen (cours à gauche, `CourseProjectIde` à droite sur desktop, tiroir plein hauteur sur mobile/tablette) activable depuis l'en-tête de la leçon, les blocs de code et la carte Exercice.**
- [ ] **Step 3: Refactoriser `app/cours/[slug]/lecons/[lessonId]/exercice/page.tsx` pour utiliser `CourseProjectIde` en mode `layout="fullscreen"` sur le même dossier persistant.**
- [ ] **Step 4: Exécuter l'ensemble des tests (`node --test`), `npx tsc --noEmit` et `npm run lint`, puis corriger toute alerte éventuelle.**
