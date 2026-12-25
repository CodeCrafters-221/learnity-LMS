# Sidebar Refactor (Apprenant & Admin) Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refactor both `LearnerShell` and `AdminShell` sidebars into zero-scroll collapsible navigation with a unified account popover, preserving 100% of existing routes.

**Architecture:** Extract pure navigation data & route-matching helpers under `lib/navigation/`, build two shared UI components (`SidebarNav` with exclusive accordion + collapsed `@base-ui/react/popover` flyouts, and `SidebarAccountMenu` with unified account popover), and wire them into `LearnerShell.tsx` and `AdminShell.tsx`.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript 5.9, Tailwind CSS v4, `@base-ui/react/popover`, `lucide-react`, `node:test`.

---

## Chunk 1: Navigation Types, Configs & Route Matcher (TDD)

### Task 1: Create navigation types and pure matcher with unit tests

**Files:**
- Create: `lib/navigation/types.ts`
- Create: `lib/navigation/matcher.ts`
- Create: `lib/navigation/matcher.test.ts`

- [ ] **Step 1: Create `lib/navigation/types.ts`**

Define `SidebarBadgeKey`, `SidebarBadgeCounts`, `SidebarLinkItem`, `SidebarGroupItem`, `SidebarNavEntry`, and `SidebarAccountAction` (icons typed as `React.ComponentType<{ className?: string }>`).

- [ ] **Step 2: Write failing unit tests in `lib/navigation/matcher.test.ts`**

Test with `node:test` + `node:assert/strict`:
- Exact route matching (`/tableau-de-bord`, `/admin`)
- Prefix matching (`/mes-cours/123` matches `/mes-cours`, `/admin/cours/abc` matches `/admin/formations` via `matchPrefixes`)
- Query tab matching (`/admin/gestion` + `activeTab="moderation"` matches `matchTab: 'moderation'`)
- `findActiveGroupId` returns the parent group id for nested routes and `null` for top-level direct links
- `getGroupBadgeCount` sums numeric badges of child items (`payments + moderation`)

- [ ] **Step 3: Run test to verify it fails**

Run: `node --test lib/navigation/matcher.test.ts`
Expected: FAIL (module `./matcher` not found).

- [ ] **Step 4: Implement `lib/navigation/matcher.ts`**

Implement `isSidebarLinkActive`, `isSidebarGroupActive`, `findActiveGroupId`, `getLinkBadgeCount`, and `getGroupBadgeCount`.

- [ ] **Step 5: Run tests to verify pass**

Run: `node --test lib/navigation/matcher.test.ts`
Expected: PASS.

### Task 2: Define Learner and Admin navigation trees

**Files:**
- Create: `lib/navigation/learner-nav.ts`
- Create: `lib/navigation/admin-nav.ts`
- Modify: `lib/navigation/matcher.test.ts` (add coverage assertions verifying every Learner & Admin route resolves properly)

- [ ] **Step 1: Create `lib/navigation/learner-nav.ts`**
  - 5 entries: `Tableau de bord` (link), `Apprendre` (4 sub-links), `Pratique` (4 sub-links), `Assistant IA` (2 sub-links, static badge `'IA'`), `Communauté` (2 sub-links).
- [ ] **Step 2: Create `lib/navigation/admin-nav.ts`**
  - 6 entries: `Indicateurs`, `Formations` (`matchPrefixes: ['/admin/formations', '/admin/cours']`), `Renforcement`, `Pratique & Projets` (`matchPrefixes: ['/admin/pratique']`), `Contenu` (4 tabs), `Suivi & Communauté` (4 tabs, badges `payments` & `moderation`).
- [ ] **Step 3: Extend `lib/navigation/matcher.test.ts` to test real `LEARNER_NAV_ENTRIES` and `ADMIN_NAV_ENTRIES` configs**
- [ ] **Step 4: Run `node --test lib/navigation/matcher.test.ts`**
  Expected: PASS.

---

## Chunk 2: Shared Sidebar UI Components

### Task 3: Create `components/layout/SidebarNav.tsx`

**Files:**
- Create: `components/layout/SidebarNav.tsx`

- [ ] **Step 1: Implement `SidebarNav`**
  - Props: `entries`, `pathname`, `activeTab?`, `badges?`, `surface: 'light' | 'dark'`, `collapsed?: boolean`, `onNavigate?: () => void`, `ariaLabel: string`.
  - Exclusive accordion state: auto-syncs open group when `pathname`/`activeTab` changes (using `useEffect` or derived state with manual override ref/state), allows closing or switching groups manually.
  - Visual hierarchy: indented sub-items with left guide line (`border-l`), active indicator bar, subtle active state on parent button when its group is manually collapsed.
  - Collapsed mode (`collapsed === true`): renders only the 5–6 top-level icons. Direct links render `<Link>` with `title`. Groups render `@base-ui/react/popover` (`side="right"`, `sideOffset={12}`) showing group title and clickable sub-links with badges.
  - Badges: supports static text badges (`'IA'`) and numeric alert badges (`moderation`, `payments`) including aggregated badge on parent group and dot indicator in collapsed mode.

### Task 4: Create `components/layout/SidebarAccountMenu.tsx`

**Files:**
- Create: `components/layout/SidebarAccountMenu.tsx`

- [ ] **Step 1: Implement `SidebarAccountMenu`**
  - Props: `surface: 'light' | 'dark'`, `collapsed?: boolean`, `triggerContent: React.ReactNode`, `triggerAriaLabel: string`, `triggerTitle?: string`, `links: SidebarAccountLink[]`, `onNavigate?: () => void`, `showThemeToggle?: boolean`, `onLogout?: () => void`, `loggingOut?: boolean`.
  - Uses `@base-ui/react/popover` with `side={collapsed ? 'right' : 'top'}`, `align={collapsed ? 'end' : 'start'}`, `sideOffset={10}`.
  - Renders links, `ThemeToggle variant="row"`, and logout button inside a styled popover panel matching `light` (Learner) or `dark` (Admin) surface.
  - Closes popover automatically when a link or logout is clicked.

---

## Chunk 3: Refactor `LearnerShell` and `AdminShell` & Verify

### Task 5: Refactor `components/layout/LearnerShell.tsx`

**Files:**
- Modify: `components/layout/LearnerShell.tsx`

- [ ] **Step 1: Replace inline `LEARNER_NAV_GROUPS`, `renderGroups`, and `renderFooter` with `SidebarNav` and `SidebarAccountMenu`**
  - Keep desktop collapse toggle + `localStorage` persistence.
  - Keep mobile top header (`BrandLogo`, `ThemeToggle`, `NotificationsBell`) and mobile bottom tab bar (`Accueil`, `Formations`, `Pratique`, `Projets`, `Menu`).
  - Mobile drawer (`Sheet`) uses `SidebarNav` (`collapsed={false}`) + `SidebarAccountMenu` (`collapsed={false}`).
  - Footer trigger shows user avatar + name + XP + streak (or compact avatar when collapsed); popover contains `Mon profil`, `Abonnement`, `ThemeToggle`, `Déconnexion`.

### Task 6: Refactor `components/layout/AdminShell.tsx`

**Files:**
- Modify: `components/layout/AdminShell.tsx`

- [ ] **Step 1: Replace inline `ADMIN_NAV_GROUPS`, `navQuery` search filter, duplicate alert banner, `renderNavGroups`, and `renderSidebarFooter` with `SidebarNav` and `SidebarAccountMenu`**
  - Keep all SuperAdmin authentication/bootstrap logic completely untouched.
  - Keep desktop collapse toggle + `localStorage` persistence and mobile header/drawer (`Sheet`).
  - Pass `badges={{ moderation: pendingModerationCount, payments: pendingPaymentsCount }}` to `SidebarNav`.
  - Footer trigger shows admin avatar + name + role (or compact avatar when collapsed); popover contains `ThemeToggle`, `Site public` (`/`), `Vue apprenant` (`/tableau-de-bord`), and `Déconnexion` (when `isAdmin`).

### Task 7: Verification

- [ ] **Step 1: Run unit tests**
  Run: `node --test lib/navigation/matcher.test.ts`
  Expected: All tests PASS.
- [ ] **Step 2: Run TypeScript typecheck**
  Run: `npx tsc --noEmit`
  Expected: 0 errors.
- [ ] **Step 3: Run ESLint on touched files**
  Run: `npx eslint lib/navigation components/layout/SidebarNav.tsx components/layout/SidebarAccountMenu.tsx components/layout/LearnerShell.tsx components/layout/AdminShell.tsx`
  Expected: 0 errors.
