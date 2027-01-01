# User Spaces, UNCHK Privacy, Onboarding & Tech-Driven AI Path Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Séparer strictement les 3 formes d'utilisateurs (Apprenant Learnity, Étudiant UNCHK vérifié `@unchk.edu.sn`, Staff), garantir la confidentialité totale des données UNCHK côté Convex/API/UI/SEO, simplifier l'inscription en 1 étape avec vérification e-mail, créer le parcours `/onboarding` post-inscription et piloter dynamiquement le Parcours IA à partir des technologies choisies dans l'onboarding et le profil.

**Architecture:** Une source unique de vérité `lib/core/unchk-access.ts` (`isUnchkEmail`, `canAccessUnchk`, `isPendingUnchkVerification`, `getUserAudience`) est appliquée en défense en profondeur sur Convex, les routes Next.js, le moteur IA et l'UI. Le cycle d'inscription passe à 1 étape + vérification Brevo, suivi d'un `/onboarding` obligatoire (`users.onboardingCompleted`) qui alimente `users.technologies` (synchronisé avec le catalogue dynamique) et déclenche le recalcul immédiat du Parcours IA (`lib/core/ai-analysis.ts`), comportement également répliqué à chaque mise à jour du profil.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript 5.9, Convex 1.52, Better Auth (`@convex-dev/better-auth`) + Brevo, Tailwind CSS v4 + shadcn/ui, `node:test` + `jiti`.

**Spec Reference:** [2027-01-01-user-spaces-unchk-privacy-onboarding-design.md](file:///c:/Users/UBS/Documents/learnity-LMS/docs/superpowers/specs/2027-01-01-user-spaces-unchk-privacy-onboarding-design.md)

---

## File Structure Map

### Nouveaux fichiers à créer
- `lib/core/unchk-access.ts` — Règles pures de détection `@unchk.edu.sn`, `canAccessUnchk`, `isPendingUnchkVerification`, `getUserAudience`, filtrage des plans renforcement.
- `lib/core/unchk-access.test.ts` — Tests unitaires de sécurité/confidentialité UNCHK, access control et filtrage.
- `lib/core/technologies.ts` — Agrégation dynamique des technologies du catalogue par domaine + normalisation/matching des alias pour le Parcours IA.
- `lib/core/technologies.test.ts` — Tests unitaires du catalogue dynamique et de la priorisation du Parcours IA selon `user.technologies`.
- `components/renforcement/UnchkAccessGate.tsx` — Écran sobre d'accès réservé UNCHK (sans aucune donnée UE/filière/tarif) avec actions adaptées (connexion, renvoi d'e-mail de confirmation, retour tableau de bord).
- `components/onboarding/OnboardingWizard.tsx` — Assistant d'onboarding (2 étapes Learnity / 3 étapes UNCHK) : sélection des technologies, niveau/objectif, semestre UNCHK, génération initiale du Parcours IA.
- `app/onboarding/page.tsx` — Page dédiée `/onboarding` (authentifiée, `noIndex`).

### Fichiers existants à modifier
- **Schema & Convex :**
  - `convex/schema.ts` — Ajout de `onboardingCompleted` et `onboardingCompletedAt` sur `users`.
  - `convex/lib/auth/server.ts` — Activation de `emailVerification.sendOnSignUp: true` (Brevo) avec redirection post-vérification.
  - `convex/lib/rbac.ts` — Intégration de `canAccessUnchk` dans `evaluateCourseAccess` et export d'un helper `canAuthAccessUnchk`.
  - `convex/users.ts` — Mise à jour de `ensureProfile` (`onboardingCompleted: false`, `technologies: []`, `academic.isStudent: isUnchkEmail(email)`), ajout de `completeOnboarding`, protection du profil académique dans `updateMyProfile`.
  - `convex/renforcement.ts` — Garde `canAuthAccessUnchk` dans `listForState`.
  - `convex/courses.ts` — Exclusion des cours `kind === 'reinforcement'` dans `listPublished` et `getBySlugWithCurriculum` si `!canAuthAccessUnchk(auth)`.
  - `convex/payments.ts` — Refus `FORBIDDEN` sur l'initiation d'un plan `reinforcement` si `!canAuthAccessUnchk(auth)`.
- **Core, Serveur Next.js & IA :**
  - `lib/core/types.ts` — Ajout de `onboardingCompleted?: boolean` sur `User`.
  - `lib/core/access.ts` — Exigence `canAccessUnchk(user)` dans `getAccess()` pour `kind === 'reinforcement'`.
  - `lib/core/ai-analysis.ts` — Priorisation des cours, leçons, quiz, exercices et projets par `user.technologies` + parcours initial Jour 1 aligné sur les technologies.
  - `lib/server/gemini-ai.ts` — Injection de `user.technologies` dans `generateAiLearningPathWithGemini`.
  - `lib/server/session.ts` — Synchronisation `onboardingCompleted` depuis Convex + masquage complet des données/plans/quiz UNCHK dans `serializeClientState` si `!canAccessUnchk(user)`.
  - `lib/server/ue-page.ts` — Retour `null` immédiat si `!canAccessUnchk(user)`.
  - `app/api/ai/learning-path/route.ts`, `app/api/ai/recommendations/route.ts`, `app/api/ai/student-analysis/route.ts`, `app/api/ai/tutor/route.ts` — Exclusion de `store.renforcementCourses` si `!canAccessUnchk(actor)` + passage des `technologies` à Gemini.
  - `app/api/payments/route.ts` — Refus `403` pour les plans `reinforcement` si `!canAccessUnchk(user)`.
- **SEO & Routes Renforcement :**
  - `app/sitemap.ts` & `lib/seo/config.ts` — Retrait de `/renforcement` et des UE du sitemap public et des routes SEO indexées.
  - `app/renforcement/page.tsx`, `app/renforcement/RenforcementClient.tsx`, `app/renforcement/mon-semestre/page.tsx`, `app/renforcement/ue/[code]/page.tsx`, `app/renforcement/ue/[code]/UeDetailClient.tsx`, `app/renforcement/ue/[code]/prepa/page.tsx` — `noIndex: true`, garde serveur/client avec `UnchkAccessGate`.
- **Auth, Navigation, Dashboard, Profil, Facturation & Landing :**
  - `components/providers/ConvexAppProvider.tsx` — Mapping de `onboardingCompleted` dans `legacyUser`.
  - `components/auth/AuthSplitView.client.tsx`, `components/auth/AuthCredentialsStep.tsx`, `components/auth/AuthEditorialPanel.tsx` — Formulaire d'inscription en 1 étape + détection live `@unchk.edu.sn` + suppression du pré-remplissage UNCHK par défaut.
  - `components/layout/Navbar.tsx`, `components/layout/Footer.tsx`, `components/layout/LearnerShell.tsx`, `lib/navigation/learner-nav.ts` — Masquage conditionnel UNCHK + guard de redirection `/onboarding` dans `LearnerShell`.
  - `components/home/HomeLanding.tsx` — Masquage de la section/cartes UNCHK pour le grand public.
  - `components/profil/ProfileGeneralTab.tsx`, `components/profil/profil-helpers.ts` — E-mail en lecture seule + badge statut UNCHK + bouton renvoi vérification + technologies dynamiques + recalcul auto du Parcours IA à la sauvegarde + section académique conditionnelle.
  - `app/tableau-de-bord/page.tsx` — Bloc UNCHK conditionnel, bandeau de vérification en attente, bloc « Mes technologies & Parcours IA » pour les apprenants Learnity.
  - `app/premium/PremiumClient.tsx`, `app/abonnement/AbonnementClient.tsx`, `app/paiement/page.tsx` — Filtrage des offres `reinforcement` / `premium_renfo` si `!canAccessUnchk(user)`.

---

## Chunk 1: Core Domain Rules — UNCHK Access, Dynamic Technologies & Tech-Driven AI Path

### Task 1: Module pur `lib/core/unchk-access.ts` + tests unitaires

**Files:**
- Create: `lib/core/unchk-access.ts`
- Create: `lib/core/unchk-access.test.ts`

- [ ] **Step 1: Écrire le test unitaire qui échoue**

Créer `lib/core/unchk-access.test.ts` :

```ts
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isUnchkEmail,
  canAccessUnchk,
  isPendingUnchkVerification,
  getUserAudience,
  isReinforcementPlan,
} from './unchk-access';

test('isUnchkEmail accepts valid prenom.nom@unchk.edu.sn formats and rejects spoofing', () => {
  assert.equal(isUnchkEmail('aminata.diallo@unchk.edu.sn'), true);
  assert.equal(isUnchkEmail('  Mamadou-Lamine.Diop1@UNCHK.EDU.SN '), true);
  assert.equal(isUnchkEmail('a.b.c@unchk.edu.sn'), true);

  // Rejects missing dot, consecutive dots, wrong domains, spoofing subdomains
  assert.equal(isUnchkEmail('aminata@unchk.edu.sn'), false);
  assert.equal(isUnchkEmail('aminata..diallo@unchk.edu.sn'), false);
  assert.equal(isUnchkEmail('.diallo@unchk.edu.sn'), false);
  assert.equal(isUnchkEmail('aminata.diallo@unchk.edu.sn.evil.com'), false);
  assert.equal(isUnchkEmail('aminata.diallo@gmail.com'), false);
  assert.equal(isUnchkEmail(''), false);
  assert.equal(isUnchkEmail(null), false);
});

test('canAccessUnchk enforces verified UNCHK email or staff role', () => {
  assert.equal(canAccessUnchk(null), false);
  assert.equal(
    canAccessUnchk({ email: 'user@gmail.com', emailVerified: true, role: 'learner' }),
    false
  );
  assert.equal(
    canAccessUnchk({ email: 'prenom.nom@unchk.edu.sn', emailVerified: false, role: 'learner' }),
    false
  );
  assert.equal(
    canAccessUnchk({ email: 'prenom.nom@unchk.edu.sn', emailVerified: true, role: 'learner' }),
    true
  );
  assert.equal(
    canAccessUnchk({ email: 'admin@learnity.sn', emailVerified: false, role: 'Admin' }),
    true
  );
  assert.equal(
    canAccessUnchk({ email: 'prof@learnity.sn', emailVerified: true, roleName: 'Instructor' }),
    true
  );
});

test('isPendingUnchkVerification and getUserAudience classify the 3 user forms', () => {
  const pending = { email: 'moussa.ndiaye@unchk.edu.sn', emailVerified: false, role: 'learner' };
  const verified = { email: 'moussa.ndiaye@unchk.edu.sn', emailVerified: true, role: 'learner' };
  const standard = { email: 'awa@gmail.com', emailVerified: true, role: 'learner' };
  const staff = { email: 'admin@learnity.sn', emailVerified: true, role: 'SuperAdmin' };

  assert.equal(isPendingUnchkVerification(pending), true);
  assert.equal(isPendingUnchkVerification(verified), false);
  assert.equal(isPendingUnchkVerification(standard), false);
  assert.equal(isPendingUnchkVerification(staff), false);

  assert.equal(getUserAudience(pending), 'learnity_learner');
  assert.equal(getUserAudience(verified), 'unchk_student');
  assert.equal(getUserAudience(standard), 'learnity_learner');
  assert.equal(getUserAudience(staff), 'staff');
});

test('isReinforcementPlan detects any reinforcement or bundled plan', () => {
  assert.equal(isReinforcementPlan({ id: 'renfo_monthly', scopes: ['reinforcement'], displayOn: 'reinforcement' }), true);
  assert.equal(isReinforcementPlan({ id: 'premium_renfo', scopes: ['all_courses', 'reinforcement'], displayOn: 'reinforcement' }), true);
  assert.equal(isReinforcementPlan({ id: 'premium_monthly', scopes: ['all_courses'], displayOn: 'public' }), false);
});
```

- [ ] **Step 2: Lancer le test pour vérifier qu'il échoue**

Run: `npx jiti lib/core/unchk-access.test.ts`  
Expected: FAIL (Cannot find module `./unchk-access`)

- [ ] **Step 3: Implémenter `lib/core/unchk-access.ts`**

```ts
import { isStaffRole } from './rbac';

export type UserAudience = 'staff' | 'unchk_student' | 'learnity_learner';

export interface UnchkAccessSubject {
  email?: string | null;
  emailVerified?: boolean | null;
  role?: string | null;
  roleName?: string | null;
}

const UNCHK_DOMAIN = '@unchk.edu.sn';
const UNCHK_LOCAL_PART_RE = /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/;

/**
 * Validates institutional UNCHK student emails following `prenom.nom@unchk.edu.sn`
 * (allowing composed names with hyphens/digits and multiple dot segments, rejecting `..`).
 */
export function isUnchkEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized.endsWith(UNCHK_DOMAIN)) return false;
  const atIndex = normalized.indexOf('@');
  if (atIndex <= 0 || normalized.indexOf('@', atIndex + 1) !== -1) return false;

  const localPart = normalized.slice(0, atIndex);
  if (!localPart.includes('.') || localPart.includes('..')) return false;
  return UNCHK_LOCAL_PART_RE.test(localPart);
}

function resolveSubjectRole(subject: UnchkAccessSubject | null | undefined): string | null {
  return subject?.roleName ?? subject?.role ?? null;
}

/**
 * Single source of truth for UNCHK data confidentiality.
 * Grants access only to platform staff or verified `@unchk.edu.sn` accounts.
 */
export function canAccessUnchk(subject: UnchkAccessSubject | null | undefined): boolean {
  if (!subject) return false;
  if (isStaffRole(resolveSubjectRole(subject))) return true;
  return isUnchkEmail(subject.email) && subject.emailVerified === true;
}

/**
 * True when a user signed up with a valid `@unchk.edu.sn` address
 * but has not yet confirmed email ownership.
 */
export function isPendingUnchkVerification(
  subject: UnchkAccessSubject | null | undefined
): boolean {
  if (!subject) return false;
  if (isStaffRole(resolveSubjectRole(subject))) return false;
  return isUnchkEmail(subject.email) && subject.emailVerified !== true;
}

export function getUserAudience(
  subject: UnchkAccessSubject | null | undefined
): UserAudience {
  if (!subject) return 'learnity_learner';
  if (isStaffRole(resolveSubjectRole(subject))) return 'staff';
  if (canAccessUnchk(subject)) return 'unchk_student';
  return 'learnity_learner';
}

export function isReinforcementPlan(
  plan: {
    id?: string;
    scopes?: readonly string[];
    displayOn?: string;
  } | null | undefined
): boolean {
  if (!plan) return false;
  if (plan.displayOn === 'reinforcement') return true;
  if (plan.scopes?.includes('reinforcement')) return true;
  return Boolean(plan.id && (plan.id.startsWith('renfo') || plan.id === 'premium_renfo'));
}
```

- [ ] **Step 4: Lancer le test pour vérifier qu'il passe**

Run: `npx jiti lib/core/unchk-access.test.ts`  
Expected: PASS (4/4 tests)

- [ ] **Step 5: Commit**

```bash
git add lib/core/unchk-access.ts lib/core/unchk-access.test.ts
git commit -m "feat(auth): add UNCHK email validation and confidentiality access rules"
```

---

### Task 2: Intégrer `canAccessUnchk` dans `lib/core/access.ts`

**Files:**
- Modify: `lib/core/access.ts:22-55`
- Modify: `lib/core/unchk-access.test.ts` (ajout des tests `getAccess`)

- [ ] **Step 1: Ajouter les tests `getAccess` pour renforcement dans `lib/core/unchk-access.test.ts`**

Ajouter à la fin de `lib/core/unchk-access.test.ts` :

```ts
import { getAccess } from './access';
import type { Entitlement, User } from './types';

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'u_1',
    name: 'Test User',
    initials: 'TU',
    email: 'test@gmail.com',
    emailVerified: true,
    role: 'learner',
    goal: 'Découvrir la tech',
    level: 'Débutant',
    technologies: ['JavaScript'],
    academic: {
      isStudent: false,
      university: '',
      filiere: '',
      level: 'L1',
      semester: 'S1',
    },
    streakDays: 1,
    notifications: {
      emailReminders: true,
      liveSessionAlerts: true,
      weeklyTip: false,
      questionReplies: true,
    },
    ...overrides,
  };
}

test('getAccess denies reinforcement metadata and lessons to non-UNCHK and unverified UNCHK users even with entitlements', () => {
  const renfoCourse = { id: 'c_renfo', kind: 'reinforcement' as const };
  const renfoEnt: Entitlement[] = [
    {
      id: 'e1',
      userId: 'u_1',
      scope: 'reinforcement',
      startsAt: new Date(Date.now() - 1000).toISOString(),
      endsAt: null,
      source: 'payment',
      active: true,
    },
  ];

  const guestAccess = getAccess(null, [], renfoCourse);
  assert.equal(guestAccess.canViewMeta, false);
  assert.equal(guestAccess.hasPaidEntitlement, false);

  const nonUnchkAccess = getAccess(makeUser({ email: 'awa@gmail.com' }), renfoEnt, renfoCourse);
  assert.equal(nonUnchkAccess.canViewMeta, false);
  assert.equal(nonUnchkAccess.hasPaidEntitlement, false);

  const unverifiedUnchkAccess = getAccess(
    makeUser({ email: 'awa.diop@unchk.edu.sn', emailVerified: false }),
    renfoEnt,
    renfoCourse
  );
  assert.equal(unverifiedUnchkAccess.canViewMeta, false);
  assert.equal(unverifiedUnchkAccess.hasPaidEntitlement, false);

  const verifiedUnchkNoPass = getAccess(
    makeUser({ email: 'awa.diop@unchk.edu.sn', emailVerified: true }),
    [],
    renfoCourse
  );
  assert.equal(verifiedUnchkNoPass.canViewMeta, true);
  assert.equal(verifiedUnchkNoPass.hasPaidEntitlement, false);
  assert.equal(verifiedUnchkNoPass.reason, 'locked_paywall');

  const verifiedUnchkWithPass = getAccess(
    makeUser({ email: 'awa.diop@unchk.edu.sn', emailVerified: true }),
    renfoEnt,
    renfoCourse
  );
  assert.equal(verifiedUnchkWithPass.canViewMeta, true);
  assert.equal(verifiedUnchkWithPass.hasPaidEntitlement, true);
  assert.equal(verifiedUnchkWithPass.canAccessLesson({ id: 'l1', previewRank: null }), true);
});
```

- [ ] **Step 2: Vérifier que le test échoue avant modification**

Run: `npx jiti lib/core/unchk-access.test.ts`  
Expected: FAIL (`guestAccess.canViewMeta` vaut `true` au lieu de `false`)

- [ ] **Step 3: Mettre à jour `lib/core/access.ts`**

Dans `lib/core/access.ts`, importer `canAccessUnchk` et sécuriser la branche `course.kind === 'reinforcement'` :

```ts
import { isAdminRole, normalizeRole } from './rbac';
import { canAccessUnchk } from './unchk-access';
import type { AccessResult, Course, Entitlement, Lesson, User } from './types';
```

Et remplacer le bloc `if (course.kind === 'reinforcement')` (lignes 41-55) par :

```ts
  if (course.kind === 'reinforcement') {
    if (!canAccessUnchk(user)) {
      return {
        canViewMeta: false,
        canAccessLesson: () => false,
        canAccessQuiz: false,
        canDownloadResources: false,
        canEarnXp: false,
        canAskQuestion: false,
        hasPaidEntitlement: false,
        reason: 'locked_auth',
      };
    }

    const hasRenfo =
      hasStaffBypass || userEntitlements.some((e) => e.scope === 'reinforcement');

    return {
      canViewMeta: true,
      canAccessLesson: () => hasRenfo,
      canAccessQuiz: hasRenfo,
      canDownloadResources: hasRenfo,
      canEarnXp: hasRenfo,
      canAskQuestion: hasRenfo,
      hasPaidEntitlement: hasRenfo,
      reason: hasRenfo ? 'paid' : 'locked_paywall',
    };
  }
```

- [ ] **Step 4: Lancer les tests existants et nouveaux**

Run: `npx jiti lib/core/unchk-access.test.ts; npx jiti lib/core/rules.test.ts`  
Expected: Vérifier si `rules.test.ts` teste un utilisateur renforcement avec un e-mail non-UNCHK ; si oui, mettre à jour l'e-mail de fixture UNCHK dans `rules.test.ts` vers `prenom.nom@unchk.edu.sn` (`emailVerified: true`) pour refléter la nouvelle règle métier.

- [ ] **Step 5: Commit**

```bash
git add lib/core/access.ts lib/core/unchk-access.test.ts lib/core/rules.test.ts
git commit -m "feat(access): require verified UNCHK email or staff role for reinforcement courses"
```

---

### Task 3: Catalogue dynamique des technologies (`lib/core/technologies.ts`) & Parcours IA piloté par `user.technologies` (`lib/core/ai-analysis.ts`)

**Files:**
- Create: `lib/core/technologies.ts`
- Create: `lib/core/technologies.test.ts`
- Modify: `lib/core/ai-analysis.ts:270-412`
- Modify: `lib/server/gemini-ai.ts:185-235`

- [ ] **Step 1: Écrire les tests unitaires dans `lib/core/technologies.test.ts`**

```ts
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTechnologyCatalog,
  matchesAnyTechnology,
  normalizeTechnologyKey,
} from './technologies';
import { buildAdaptiveLearningPath } from './ai-analysis';
import type { Course, User } from './types';

test('normalizeTechnologyKey and matchesAnyTechnology handle aliases cleanly', () => {
  assert.equal(normalizeTechnologyKey('JavaScript'), 'javascript');
  assert.equal(normalizeTechnologyKey('JS'), 'javascript');
  assert.equal(normalizeTechnologyKey('HTML / CSS'), 'html/css');
  assert.equal(matchesAnyTechnology('Next.js App Router', ['Next.js']), true);
  assert.equal(matchesAnyTechnology('Python', ['React', 'TypeScript']), false);
});

test('buildTechnologyCatalog merges categories and published training courses without duplicates', () => {
  const groups = buildTechnologyCatalog({
    categories: [
      { id: 'c1', domain: 'Développement web', technologies: ['HTML/CSS', 'JavaScript', 'React'] },
    ],
    courses: [
      { domain: 'Développement web', technology: 'Next.js', kind: 'training', status: 'Publié' },
      { domain: 'UNCHK', technology: 'Algorithmique', kind: 'reinforcement', status: 'Publié' },
    ],
  });

  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].technologies, ['HTML/CSS', 'JavaScript', 'React', 'Next.js']);
});

test('buildAdaptiveLearningPath prioritizes courses and exercises matching user.technologies', () => {
  const user: User = {
    id: 'u_flutter',
    name: 'Moussa',
    initials: 'MO',
    email: 'moussa@gmail.com',
    emailVerified: true,
    role: 'learner',
    goal: 'Créer des applications mobiles',
    level: 'Débutant',
    technologies: ['Flutter'],
    academic: { isStudent: false, university: '', filiere: '', level: 'L1', semester: 'S1' },
    streakDays: 1,
    notifications: { emailReminders: true, liveSessionAlerts: true, weeklyTip: false, questionReplies: true },
  };

  const makeCourse = (id: string, slug: string, title: string, technology: string): Course => ({
    id,
    slug,
    kind: 'training',
    title,
    subtitle: title,
    domain: 'Tech',
    technology,
    level: 'Débutant',
    format: 'Vidéo',
    status: 'Publié',
    lessonCount: 1,
    quizCount: 0,
    totalDuration: '1h',
    lifetimePriceFcfa: 0,
    accentVariant: 'dark',
    iconText: 'T',
    prerequisites: '',
    objectives: [],
    tags: [technology],
    ownerId: 'admin',
    chapters: [
      {
        id: `ch_${id}`,
        courseId: id,
        order: 1,
        title: 'Chapitre 1',
        lessons: [
          {
            id: `l_${id}_1`,
            chapterId: `ch_${id}`,
            title: `Intro ${technology}`,
            type: 'Texte',
            duration: '10 min',
            previewRank: 1,
            xpReward: 15,
            summary: `Bases de ${technology}`,
          },
        ],
      },
    ],
  });

  const path = buildAdaptiveLearningPath({
    user,
    entitlements: [],
    courses: [
      makeCourse('c_js', 'js-bases', 'JavaScript moderne', 'JavaScript'),
      makeCourse('c_fl', 'flutter-bases', 'Flutter pour débutants', 'Flutter'),
    ],
    quizzes: [],
    quizAttempts: [],
    completedLessonIds: [],
    favoriteCourseIds: [],
    codingExercises: [],
    codingChallenges: [],
    guidedProjects: [],
    exerciseSubmissions: [],
    projectSubmissions: [],
  });

  assert.ok(path.steps.length >= 1);
  assert.equal(path.steps[0].title, 'Intro Flutter');
  assert.ok(path.focusSkills.includes('Flutter'));
});
```

- [ ] **Step 2: Lancer le test pour vérifier qu'il échoue**

Run: `npx jiti lib/core/technologies.test.ts`  
Expected: FAIL (`Cannot find module './technologies'`)

- [ ] **Step 3: Créer `lib/core/technologies.ts`**

```ts
import type { CategoryNode, Course } from './types';

export interface TechnologyGroup {
  domain: string;
  technologies: string[];
}

export const FALLBACK_TECHNOLOGY_GROUPS: TechnologyGroup[] = [
  {
    domain: 'Développement web',
    technologies: ['HTML/CSS', 'JavaScript', 'TypeScript', 'React', 'Next.js', 'Node.js'],
  },
  {
    domain: 'Développement mobile',
    technologies: ['Flutter', 'React Native'],
  },
  {
    domain: 'IA & Data',
    technologies: ['IA', 'Python'],
  },
  {
    domain: 'Web design',
    technologies: ['Figma', 'UI/UX'],
  },
];

const TECH_ALIASES: Record<string, string> = {
  js: 'javascript',
  javascript: 'javascript',
  ts: 'typescript',
  typescript: 'typescript',
  html: 'html/css',
  css: 'html/css',
  'html/css': 'html/css',
  'html / css': 'html/css',
  'html-css': 'html/css',
  react: 'react',
  reactjs: 'react',
  next: 'next.js',
  nextjs: 'next.js',
  'next.js': 'next.js',
  node: 'node.js',
  nodejs: 'node.js',
  'node.js': 'node.js',
  flutter: 'flutter',
  dart: 'flutter',
  'react native': 'react native',
  ia: 'ia',
  ai: 'ia',
  'intelligence artificielle': 'ia',
  python: 'python',
  figma: 'figma',
  ui: 'ui/ux',
  ux: 'ui/ux',
  'ui/ux': 'ui/ux',
  dom: 'javascript',
};

export function normalizeTechnologyKey(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
  return TECH_ALIASES[cleaned] ?? cleaned;
}

export function matchesAnyTechnology(
  candidate: string | string[] | undefined | null,
  selectedTechnologies: string[]
): boolean {
  if (!candidate || selectedTechnologies.length === 0) return false;
  const selectedKeys = new Set(selectedTechnologies.map(normalizeTechnologyKey).filter(Boolean));
  if (selectedKeys.size === 0) return false;

  const values = Array.isArray(candidate) ? candidate : [candidate];
  for (const val of values) {
    const key = normalizeTechnologyKey(val);
    if (!key) continue;
    if (selectedKeys.has(key)) return true;
    for (const sel of selectedKeys) {
      if (sel.length >= 2 && (key.includes(sel) || sel.includes(key))) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Builds deduplicated domain → technologies groups from live Convex categories
 * and published training courses (strictly ignoring reinforcement courses).
 */
export function buildTechnologyCatalog(params: {
  categories?: Pick<CategoryNode, 'domain' | 'technologies'>[] | null;
  courses?: Pick<Course, 'domain' | 'technology' | 'kind' | 'status'>[] | null;
}): TechnologyGroup[] {
  const map = new Map<string, string[]>();
  const addTech = (domain: string, tech: string) => {
    const cleanDomain = domain.trim() || 'Autres';
    const cleanTech = tech.trim();
    if (!cleanTech) return;
    const list = map.get(cleanDomain) ?? [];
    const key = normalizeTechnologyKey(cleanTech);
    if (!list.some((existing) => normalizeTechnologyKey(existing) === key)) {
      list.push(cleanTech);
      map.set(cleanDomain, list);
    }
  };

  for (const cat of params.categories ?? []) {
    for (const tech of cat.technologies ?? []) {
      addTech(cat.domain, tech);
    }
  }

  for (const course of params.courses ?? []) {
    if (course.kind !== 'training') continue;
    if (course.status !== 'Publié' && course.status !== 'Bientôt') continue;
    addTech(course.domain, course.technology);
  }

  if (map.size === 0) {
    return FALLBACK_TECHNOLOGY_GROUPS;
  }

  return Array.from(map.entries()).map(([domain, technologies]) => ({
    domain,
    technologies,
  }));
}

export function flattenTechnologyCatalog(groups: TechnologyGroup[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const g of groups) {
    for (const tech of g.technologies) {
      const key = normalizeTechnologyKey(tech);
      if (!seen.has(key)) {
        seen.add(key);
        result.push(tech);
      }
    }
  }
  return result;
}
```

- [ ] **Step 4: Mettre à jour `lib/core/ai-analysis.ts` pour scorer et construire le parcours à partir de `user.technologies`**

Dans `lib/core/ai-analysis.ts` :
1. Importer `matchesAnyTechnology` depuis `./technologies`.
2. Dans `computeRecommendations(input)` :
   - Récupérer `const userTechs = input.user.technologies ?? [];`.
   - Ajouter des recommandations de **cours / première leçon** alignés sur `userTechs` et `input.user.level` pour tout cours publié non terminé dont une leçon est accessible (`priorityScore: 96` si correspondance techno + niveau, `92` si correspondance techno, `74` sinon), avant ou aux côtés des `uncomprehendedLessons`.
   - Pour les `quizzes`, ajouter `+15` de `priorityScore` si le cours du quiz matche `userTechs`, et trier les quiz candidats par score décroissant avant de prendre les 2 meilleurs.
   - Pour `codingExercises`, filtrer/trier en mettant en tête ceux dont `ex.category` ou `ex.primaryLanguage` ou `ex.title` matche `userTechs` (`+18` de `priorityScore`).
   - Pour `guidedProjects`, choisir en priorité un projet dont `p.skills` ou `p.title` matche `userTechs` (`+16` de `priorityScore`).
   - Personnaliser la `reason` (ex. `Aligné sur ton choix ${course.technology} (${input.user.level}).`).
3. Dans `buildAdaptiveLearningPath(input)` :
   - Mentionner les technologies choisies dans `summary` lorsqu'elles sont renseignées :
     ```ts
     const techSummary =
       input.user.technologies.length > 0
         ? ` centré sur ${input.user.technologies.slice(0, 3).join(', ')}`
         : '';
     ```
4. Dans `lib/server/gemini-ai.ts` (`generateAiLearningPathWithGemini`) :
   - Ajouter `technologies?: string[]` dans `params`.
   - Inclure `Technologies choisies par l'apprenant : ${params.technologies.join(', ')}` dans `userPrompt` afin que Gemini justifie chaque étape en lien direct avec ses choix d'onboarding/profil.

- [ ] **Step 5: Lancer les tests**

Run: `npx jiti lib/core/technologies.test.ts; npx jiti lib/core/ai.test.ts`  
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add lib/core/technologies.ts lib/core/technologies.test.ts lib/core/ai-analysis.ts lib/server/gemini-ai.ts
git commit -m "feat(ai): add dynamic technology catalog and drive adaptive learning path by user technologies"
```

---

## Chunk 2: Convex Schema, Auth Verification, RBAC & Backend Confidentiality

### Task 4: Schéma `users` + Better Auth email verification + mutations `ensureProfile` / `completeOnboarding`

**Files:**
- Modify: `convex/schema.ts:172-210`
- Modify: `lib/core/types.ts:119-134`
- Modify: `convex/lib/auth/server.ts:55-72`
- Modify: `convex/users.ts:40-260`

- [ ] **Step 1: Mettre à jour `convex/schema.ts` et `lib/core/types.ts`**

Dans `convex/schema.ts`, table `users`, ajouter après `notifications` :

```ts
    onboardingCompleted: v.optional(v.boolean()),
    onboardingCompletedAt: v.optional(v.number()),
```

Dans `lib/core/types.ts`, interface `User`, ajouter :

```ts
  onboardingCompleted?: boolean;
```

- [ ] **Step 2: Activer l'envoi automatique de l'e-mail de confirmation Brevo dans `convex/lib/auth/server.ts`**

Dans `convex/lib/auth/server.ts`, dans `emailVerification` :

```ts
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({
        user,
        url,
      }: {
        user: { email: string; name?: string | null };
        url: string;
        token: string;
      }) => {
        await sendBrevoVerificationEmail({
          toEmail: user.email,
          toName: user.name ?? undefined,
          verifyUrl: url,
        });
      },
    },
```

Note : `emailAndPassword.requireEmailVerification` reste à `false` pour permettre aux apprenants Learnity classiques d'accéder immédiatement à l'onboarding et aux cours gratuits, tandis que `canAccessUnchk` bloque l'accès UNCHK tant que `emailVerified !== true`.

- [ ] **Step 3: Mettre à jour `convex/users.ts` (`ensureProfile`, `updateMyProfile`, et nouvelle mutation `completeOnboarding`)**

1. Importer `isUnchkEmail` depuis `../lib/core/unchk-access` et `isStaffRole` depuis `../lib/core/rbac`.
2. Dans `ensureProfile` :
   - Ne plus mettre `isStudent: true`, `UNCHK`, `technologies: ['HTML/CSS', 'JavaScript']` par défaut pour tout le monde.
   - Calculer `const unchkEmail = isUnchkEmail(email);`.
   - À l'insertion d'un nouvel utilisateur :
     ```ts
     goal: args.goal?.trim() || 'Découvrir la tech',
     level: 'Débutant',
     technologies: [],
     onboardingCompleted: shouldBeSuperAdmin ? true : false,
     ...(shouldBeSuperAdmin ? { onboardingCompletedAt: now } : {}),
     academic: {
       isStudent: unchkEmail,
       university: unchkEmail
         ? 'UNCHK — Université numérique Cheikh Hamidou Kane'
         : '',
       filiere: unchkEmail
         ? args.filiere?.trim() || "Informatique, Développement d'Applications (IDA)"
         : '',
       level: args.academicLevel ?? 'L1',
       semester: args.semester ?? 'S1',
     },
     ```
3. Ajouter la mutation `completeOnboarding` :
   ```ts
   export const completeOnboarding = mutation({
     args: {
       technologies: v.array(v.string()),
       level: courseLevelValidator,
       goal: v.string(),
       academic: v.optional(
         v.object({
           filiere: v.string(),
           level: v.union(v.literal('L1'), v.literal('L2'), v.literal('L3')),
           semester: v.union(
             v.literal('S1'),
             v.literal('S2'),
             v.literal('S3'),
             v.literal('S4'),
             v.literal('S5')
           ),
         })
       ),
     },
     handler: async (ctx, args) => {
       const auth = await requireAuthUser(ctx);
       const cleanedTechs = Array.from(
         new Set(args.technologies.map((t) => t.trim()).filter(Boolean))
       ).slice(0, 8);
       if (cleanedTechs.length === 0) {
         throwAppError(
           'VALIDATION_ERROR',
           'Choisis au moins une technologie pour personnaliser ton parcours.'
         );
       }
       const cleanedGoal = args.goal.trim();
       if (cleanedGoal.length < 2) {
         throwAppError('VALIDATION_ERROR', 'Choisis ton objectif principal.');
       }

       const unchkAllowed = isUnchkEmail(auth.email) || isStaffRole(auth.role);
       const now = Date.now();

       await ctx.db.patch(auth.appUser._id, {
         technologies: cleanedTechs,
         level: args.level,
         goal: cleanedGoal,
         onboardingCompleted: true,
         onboardingCompletedAt: now,
         ...(unchkAllowed && args.academic
           ? {
               academic: {
                 isStudent: true,
                 university: 'UNCHK — Université numérique Cheikh Hamidou Kane',
                 filiere: args.academic.filiere.trim(),
                 level: args.academic.level,
                 semester: args.academic.semester,
               },
             }
           : {}),
         updatedAt: now,
       });

       return await ctx.db.get(auth.appUser._id);
     },
   });
   ```
4. Dans `updateMyProfile` : n'appliquer `args.academic` que si `isUnchkEmail(auth.email) || isStaffRole(auth.role)`.

- [ ] **Step 4: Vérifier le typage TypeScript**

Run: `npx tsc --noEmit`  
Expected: 0 erreur

- [ ] **Step 5: Commit**

```bash
git add convex/schema.ts lib/core/types.ts convex/lib/auth/server.ts convex/users.ts
git commit -m "feat(convex): add onboardingCompleted schema, email verification, and completeOnboarding mutation"
```

---

### Task 5: Isolation stricte Convex (`rbac.ts`, `renforcement.ts`, `courses.ts`, `payments.ts`)

**Files:**
- Modify: `convex/lib/rbac.ts:150-195`
- Modify: `convex/renforcement.ts:7-40`
- Modify: `convex/courses.ts:30-100`
- Modify: `convex/payments.ts` (méthode d'initiation de paiement)

- [ ] **Step 1: Ajouter `canAuthAccessUnchk` et sécuriser `evaluateCourseAccess` dans `convex/lib/rbac.ts`**

Importer `canAccessUnchk` depuis `../../lib/core/unchk-access` :

```ts
export function canAuthAccessUnchk(auth: AuthUserContext | null): boolean {
  if (!auth) return false;
  return canAccessUnchk({
    email: auth.email,
    emailVerified: auth.appUser.emailVerified,
    roleName: auth.role,
  });
}
```

Dans `evaluateCourseAccess`, pour `if (course.kind === 'reinforcement')` :

```ts
  if (course.kind === 'reinforcement') {
    if (!canAuthAccessUnchk(auth)) {
      return {
        hasFullAccess: false,
        canAccessQuiz: false,
        canDownloadResources: false,
        canEarnXp: false,
        isStaffBypass: false,
        isFreeCourse: false,
        activeSubscriptions,
      };
    }
    const hasRenfo =
      isStaffBypass || activeSubscriptions.some((s) => s.scope === 'reinforcement');
    return {
      hasFullAccess: hasRenfo,
      canAccessQuiz: hasRenfo,
      canDownloadResources: hasRenfo,
      canEarnXp: hasRenfo,
      isStaffBypass,
      isFreeCourse: false,
      activeSubscriptions,
    };
  }
```

- [ ] **Step 2: Protéger `convex/renforcement.ts` (`listForState`)**

Dans `convex/renforcement.ts`, importer `canAuthAccessUnchk, getOptionalAuthUser` depuis `./lib/rbac`. Au début de `listForState.handler` :

```ts
    const auth = await getOptionalAuthUser(ctx);
    if (!canAuthAccessUnchk(auth)) {
      return {
        universities: [],
        filieres: [],
        semesters: [],
        ues: [],
        matieres: [],
        probableQuestions: [],
        flashcards: [],
        liveSessions: [],
      };
    }
```

- [ ] **Step 3: Protéger `convex/courses.ts` (`listPublished` et `getBySlugWithCurriculum`)**

Dans `listPublished` :
- Appeler `const auth = await getOptionalAuthUser(ctx); const allowUnchk = canAuthAccessUnchk(auth);`.
- Si `args.kind === 'reinforcement' && !allowUnchk`, retourner `[]`.
- Filtrer : `if (c.kind === 'reinforcement' && !allowUnchk) return false;`.

Dans `getBySlugWithCurriculum` :
- Si `course.kind === 'reinforcement' && !canAuthAccessUnchk(auth)`, retourner `null`.

- [ ] **Step 4: Protéger `convex/payments.ts`**

Inspecter les mutations d'initiation de paiement dans `convex/payments.ts` (ex. `initiatePayment` / `createPendingWhatsAppPayment`). Dès qu'un plan résolu possède `plan.scopes.includes('reinforcement')`, vérifier `canAuthAccessUnchk(auth)` et lever `throwAppError('FORBIDDEN', 'Les offres Renforcement UNCHK sont réservées aux étudiants UNCHK vérifiés (@unchk.edu.sn).')`.

- [ ] **Step 5: Vérifier le typage TypeScript**

Run: `npx tsc --noEmit`  
Expected: 0 erreur

- [ ] **Step 6: Commit**

```bash
git add convex/lib/rbac.ts convex/renforcement.ts convex/courses.ts convex/payments.ts
git commit -m "fix(security): enforce UNCHK confidentiality across Convex queries, courses, and payments"
```

---

## Chunk 3: Next.js Server Isolation, API Routes & SEO Privacy

### Task 6: Sécuriser `lib/server/session.ts`, `lib/server/ue-page.ts`, les API IA et l'API paiements

**Files:**
- Modify: `lib/server/session.ts:95-145, 450-560`
- Modify: `lib/server/ue-page.ts:62-90`
- Modify: `app/api/ai/learning-path/route.ts:20-40, 145-165`
- Modify: `app/api/ai/recommendations/route.ts:8-25`
- Modify: `app/api/ai/student-analysis/route.ts:20-40`
- Modify: `app/api/ai/tutor/route.ts` (vérifier filtrage des cours renforcement)
- Modify: `app/api/payments/route.ts:75-100`
- Modify: `lib/core/unchk-access.test.ts` (ajouter test de non-fuite sur `serializeClientState`)

- [ ] **Step 1: Mettre à jour `lib/server/session.ts`**

1. Importer `canAccessUnchk, isReinforcementPlan, isUnchkEmail` depuis `@/lib/core/unchk-access`.
2. Dans `getSessionUser` : synchroniser `onboardingCompleted: convexUser.onboardingCompleted`, `technologies: convexUser.technologies`, `goal: convexUser.goal`, `level: convexUser.level`, `academic: convexUser.academic` dans le cache `existing` (évite tout décalage entre Convex et `/api/state` après l'onboarding ou l'édition du profil !).
3. Dans `upsertExternalAuthUser` : aligner les valeurs par défaut (`onboardingCompleted: shouldBeSuperAdmin ? true : false`, `technologies: []`, `academic.isStudent: isUnchkEmail(email)`).
4. Dans `serializeClientState(store, user)` :
   - Calculer `const allowUnchk = canAccessUnchk(user);`.
   - `const scopedRenforcementCourses = allowUnchk ? (isStaff ? store.renforcementCourses : store.renforcementCourses.filter((c) => c.status !== 'Brouillon' && c.status !== 'Archivé')) : [];`
   - `validCourseIds` ne contient `scopedRenforcementCourses` que si `allowUnchk` est `true`.
   - `analyticsInput.courses` = `allowUnchk ? [...store.courses, ...scopedRenforcementCourses] : [...store.courses]`.
   - `plans` = `allowUnchk ? store.plans : store.plans.filter((p) => !isReinforcementPlan(p))`.
   - `renforcementCourses`: `scopedRenforcementCourses.map(sanitizeCourse)`.
   - `filieres`: `allowUnchk ? (store.filieres ?? []) : []`.
   - `ueDirectory`: `allowUnchk ? store.ueDirectory : []`.
   - `liveSessions`: `allowUnchk ? store.liveSessions : []`.
   - `probableQuestions`: `allowUnchk ? store.probableQuestions : []`.
   - `flashcards`: `allowUnchk ? store.flashcards : []`.

- [ ] **Step 2: Sécuriser `lib/server/ue-page.ts`**

Au début de `getUeDetailPageData(rawCode)` après `const user = await getSessionUser(store);` :

```ts
  if (!canAccessUnchk(user)) {
    return null;
  }
```

- [ ] **Step 3: Sécuriser les 4 routes API IA et `/api/payments`**

1. Dans `app/api/ai/learning-path/route.ts`, `app/api/ai/recommendations/route.ts`, `app/api/ai/student-analysis/route.ts` :
   - Remplacer `courses: [...store.courses, ...store.renforcementCourses]` par :
     `courses: canAccessUnchk(user) ? [...store.courses, ...store.renforcementCourses] : [...store.courses]`.
   - Dans `app/api/ai/learning-path/route.ts` (`POST`), passer `technologies: actor.technologies` à `generateAiLearningPathWithGemini(...)`.
2. Dans `app/api/ai/tutor/route.ts` : si `courseId` pointe vers un cours `kind === 'reinforcement'` et `!canAccessUnchk(actor)`, renvoyer `403`.
3. Dans `app/api/payments/route.ts` : après résolution de `plan`, si `isReinforcementPlan(plan) && !canAccessUnchk(user)`, renvoyer `NextResponse.json({ error: 'Les offres Renforcement UNCHK sont réservées aux étudiants UNCHK vérifiés (@unchk.edu.sn).' }, { status: 403 })`.

- [ ] **Step 4: Retirer `/renforcement` et les UE du SEO public (`app/sitemap.ts`, `lib/seo/config.ts`)**

1. Dans `app/sitemap.ts` :
   - Exclure `/renforcement` des `staticEntries`.
   - Supprimer `ueEntries` du retour du sitemap.
2. Dans `lib/seo/config.ts` :
   - Retirer l'entrée `/renforcement` de `STATIC_SEO_ROUTES` (et nettoyer la mention UNCHK dans `DEFAULT_SITE_DESCRIPTION` / `DEFAULT_KEYWORDS` si souhaité pour une confidentialité complète).

- [ ] **Step 5: Vérifier typage et tests**

Run: `npx tsc --noEmit; npx jiti lib/core/unchk-access.test.ts`  
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add lib/server/session.ts lib/server/ue-page.ts app/api/ai/learning-path/route.ts app/api/ai/recommendations/route.ts app/api/ai/student-analysis/route.ts app/api/ai/tutor/route.ts app/api/payments/route.ts app/sitemap.ts lib/seo/config.ts
git commit -m "fix(privacy): strip UNCHK data from API state, AI routes, payment checkout, and public sitemap"
```

---

## Chunk 4: Simplified 1-Step Registration & Post-Signup `/onboarding`

### Task 7: Synchronisation `ConvexAppProvider` + Inscription 1 étape avec détection `@unchk.edu.sn`

**Files:**
- Modify: `components/providers/ConvexAppProvider.tsx:240-310`
- Modify: `components/auth/AuthSplitView.client.tsx`
- Modify: `components/auth/AuthCredentialsStep.tsx`
- Modify: `components/auth/AuthEditorialPanel.tsx`

- [ ] **Step 1: Exposer `onboardingCompleted` dans `components/providers/ConvexAppProvider.tsx`**

Dans `legacyUser` (`useMemo`), mapper :
- Quand `me` existe : `onboardingCompleted: me.onboardingCompleted`.
- Quand `baSession` existe (avant résolution `me`) : `onboardingCompleted: undefined` (pour ne pas rediriger prématurément avant que `me` soit résolu), et ne pas mettre `isStudent: true` + `UNCHK` par défaut (utiliser `isUnchkEmail(baSession.user.email)`).

- [ ] **Step 2: Simplifier `components/auth/AuthSplitView.client.tsx` en 1 seule étape**

1. Supprimer l'état `registerStep`, `AuthRegisterProfileStep`, `goal`, `isStudent`, `university`, `filiere`, `level`, `semester`, et le stepper `01 / 02`.
2. Ajouter la case `acceptTerms` directement dans l'étape unique d'inscription (ou en bas de `AuthCredentialsStep` quand `mode === 'register'`).
3. Calculer `const detectedUnchk = isUnchkEmail(email);`.
4. Afficher sous le champ e-mail dans `AuthCredentialsStep.tsx` (en mode `register`) :
   - Si `detectedUnchk` : un encart discret vert/indigo : *« Adresse UNCHK détectée — après inscription, confirme ton e-mail pour activer ton espace Renforcement UNCHK. »*
5. Mettre à jour `AuthEditorialPanel.tsx` :
   - Supprimer la carte figée « UNCHK L3 S5 » et la ligne publique « Fiches UE, annales et lives dédiés au renforcement UNCHK » lorsque `!detectedUnchk`.
   - Afficher le badge UNCHK uniquement si `detectedUnchk === true`.
6. Après `signUp.email(...)` réussi :
   - Ne plus écrire `learnity_pending_profile` avec de fausses données UNCHK.
   - Rediriger vers `/onboarding` (sauf si staff).
   - Toast adapté : si `detectedUnchk`, *« Compte créé ! Un lien de confirmation vient d'être envoyé à ton adresse @unchk.edu.sn. »* ; sinon *« Compte créé ! Choisis tes technologies pour démarrer. »*.

- [ ] **Step 3: Vérifier le typage TypeScript**

Run: `npx tsc --noEmit`  
Expected: 0 erreur

- [ ] **Step 4: Commit**

```bash
git add components/providers/ConvexAppProvider.tsx components/auth/AuthSplitView.client.tsx components/auth/AuthCredentialsStep.tsx components/auth/AuthEditorialPanel.tsx
git commit -m "feat(auth): simplify signup to 1 step with live UNCHK email detection and redirect to onboarding"
```

---

### Task 8: Créer `/onboarding` et le composant `OnboardingWizard`

**Files:**
- Create: `components/onboarding/OnboardingWizard.tsx`
- Create: `app/onboarding/page.tsx`
- Modify: `proxy.ts` (vérifier que `/onboarding` n'est PAS dans `PUBLIC_PATHS` — il est donc automatiquement protégé par authentification)

- [ ] **Step 1: Créer `components/onboarding/OnboardingWizard.tsx`**

Fonctionnalités clés du composant :
- Lit `state?.user`, `state?.categories`, `state?.courses`, `state?.filieres` via `useAppState()`.
- Si `user` est staff ou `user.onboardingCompleted === true`, propose/redirige proprement vers `/tableau-de-bord`.
- Calcule les groupes de technologies via `buildTechnologyCatalog({ categories: state?.categories, courses: state?.courses })`.
- Calcule `const isUnchkAccount = isUnchkEmail(user?.email);`.
- Total d'étapes : `isUnchkAccount ? 3 : 2`.
  - **Étape 1 — Tes technologies** : sélection multi-chips/cartes par domaine (min 1, max 6), compteur visuel `X sélectionnée(s)`.
  - **Étape 2 — Niveau & Objectif** : choix du niveau (`Débutant`, `Intermédiaire`, `Avancé`) + choix de l'objectif (option `Réussir mes examens UNCHK` masquée si `!isUnchkAccount`).
  - **Étape 3 (si `isUnchkAccount`) — Ton cursus UNCHK** : Filière, Niveau (`L1`/`L2`/`L3`), Semestre (`S1`–`S5`) + rappel de vérification d'e-mail si `!user.emailVerified` (avec bouton « Renvoyer l'e-mail de confirmation »).
- À la soumission finale :
  1. Appelle `completeOnboarding` (`useMutation(api.users.completeOnboarding)`).
  2. Appelle `refreshState()` puis `fetch('/api/ai/learning-path', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ useAi: false, goal }) })` pour bâtir immédiatement le Parcours IA personnalisé sur les technologies choisies.
  3. Met à jour le state via `setStateDirect(data.state)` et redirige vers `/tableau-de-bord` avec un toast de succès.

- [ ] **Step 2: Créer `app/onboarding/page.tsx`**

```tsx
import type { Metadata } from 'next';
import { OnboardingWizard } from '@/components/onboarding/OnboardingWizard';

export const metadata: Metadata = {
  title: 'Personnalise ton parcours — Learnity',
  robots: { index: false, follow: false },
};

export default function OnboardingPage() {
  return <OnboardingWizard />;
}
```

- [ ] **Step 3: Vérifier le typage TypeScript**

Run: `npx tsc --noEmit`  
Expected: 0 erreur

- [ ] **Step 4: Commit**

```bash
git add components/onboarding/OnboardingWizard.tsx app/onboarding/page.tsx
git commit -m "feat(onboarding): add technology selection wizard and initial AI learning path generation"
```

---

## Chunk 5: UI Isolation, Profile ↔ AI Sync, Dashboard & Billing

### Task 9: Écran d'accès réservé `UnchkAccessGate` & verrouillage de toutes les routes `/renforcement/*`

**Files:**
- Create: `components/renforcement/UnchkAccessGate.tsx`
- Modify: `app/renforcement/page.tsx`
- Modify: `app/renforcement/RenforcementClient.tsx`
- Modify: `app/renforcement/mon-semestre/page.tsx`
- Modify: `app/renforcement/ue/[code]/page.tsx`
- Modify: `app/renforcement/ue/[code]/UeDetailClient.tsx`
- Modify: `app/renforcement/ue/[code]/prepa/page.tsx`

- [ ] **Step 1: Créer `components/renforcement/UnchkAccessGate.tsx`**

Affiche un écran sobre centré (dans `Navbar` + `Footer` ou intégré) **sans aucune UE, filière, semestre ou tarif** :
- État 1 (`!user`) : « Espace privé réservé aux étudiants UNCHK » → boutons « Se connecter (`prenom.nom@unchk.edu.sn`) » et « Créer un compte UNCHK ».
- État 2 (`isPendingUnchkVerification(user)`) : « Vérifie ton adresse `@unchk.edu.sn` » → bouton « Renvoyer l'e-mail de vérification » (`authClient.sendVerificationEmail({ email: user.email, callbackURL: '/renforcement/mon-semestre' })`) + toast de confirmation.
- État 3 (apprenant Learnity non-UNCHK) : « Cet espace est exclusivement réservé aux étudiants de l'UNCHK connectés avec leur adresse institutionnelle `prenom.nom@unchk.edu.sn`. » → bouton « Retourner à mon tableau de bord » + lien `/formations`.

- [ ] **Step 2: Verrouiller les 4 routes `/renforcement/*` (SEO `noIndex` + garde serveur/client)**

1. `app/renforcement/page.tsx` :
   - Remplacer `revalidate = 60` par `export const dynamic = 'force-dynamic';`.
   - `generateMetadata()` retourne `robots: { index: false, follow: false }` et un titre générique « Espace UNCHK — Learnity » sans décrire les UE.
   - Ne plus émettre de `JsonLd` public listant le programme.
2. `app/renforcement/RenforcementClient.tsx`, `app/renforcement/mon-semestre/page.tsx`, `app/renforcement/ue/[code]/UeDetailClient.tsx`, `app/renforcement/ue/[code]/prepa/page.tsx` :
   - Dès que `state` est chargé, si `!canAccessUnchk(state.user)`, rendre `<UnchkAccessGate user={state.user} />` et retourner immédiatement (aucune requête Convex renforcement, aucune liste UE).
3. `app/renforcement/ue/[code]/page.tsx` :
   - `generateMetadata()` retourne toujours `noIndex: true` et un titre générique « Espace UNCHK — Learnity » (ne jamais exposer le titre réel de l'UE dans `<title>` ou `<JsonLd>` pour un robot/invité !).
   - Supprimer le `JsonLd` `buildCourseJsonLd` sur cette page privée.

- [ ] **Step 3: Vérifier le typage TypeScript**

Run: `npx tsc --noEmit`  
Expected: 0 erreur

- [ ] **Step 4: Commit**

```bash
git add components/renforcement/UnchkAccessGate.tsx app/renforcement/page.tsx app/renforcement/RenforcementClient.tsx app/renforcement/mon-semestre/page.tsx app/renforcement/ue/[code]/page.tsx app/renforcement/ue/[code]/UeDetailClient.tsx app/renforcement/ue/[code]/prepa/page.tsx
git commit -m "feat(unchk): gate all /renforcement routes behind verified UNCHK access and disable indexing"
```

---

### Task 10: Navigation, Landing, Dashboard, Profil ↔ Parcours IA & Offres commerciales

**Files:**
- Modify: `components/layout/Navbar.tsx`
- Modify: `components/layout/Footer.tsx`
- Modify: `components/layout/LearnerShell.tsx`
- Modify: `lib/navigation/learner-nav.ts`
- Modify: `components/home/HomeLanding.tsx`
- Modify: `components/profil/ProfileGeneralTab.tsx`
- Modify: `components/profil/profil-helpers.ts`
- Modify: `app/tableau-de-bord/page.tsx`
- Modify: `app/premium/PremiumClient.tsx`
- Modify: `app/abonnement/AbonnementClient.tsx`
- Modify: `app/paiement/page.tsx`

- [ ] **Step 1: Filtrer la navigation (`Navbar.tsx`, `Footer.tsx`, `LearnerShell.tsx`, `learner-nav.ts`)**

1. `Navbar.tsx` : calculer `const showUnchk = canAccessUnchk(user);`. N'afficher le lien desktop et mobile « Renforcement UNCHK » que si `showUnchk` est `true`.
2. `Footer.tsx` : supprimer le lien public « Renforcement UNCHK ».
3. `lib/navigation/learner-nav.ts` : exporter une fonction `getLearnerNavEntries(canSeeUnchk: boolean): SidebarNavEntry[]` qui filtre l'item `id === 'unchk'` lorsque `!canSeeUnchk`.
4. `LearnerShell.tsx` :
   - Utiliser `getLearnerNavEntries(canAccessUnchk(user))` (desktop + mobile drawer).
   - Ajouter un `useEffect` de garde onboarding : si `user && !isStaffRole(user.role) && user.onboardingCompleted === false && pathname !== '/onboarding'`, exécuter `router.replace('/onboarding')`.

- [ ] **Step 2: Nettoyer `components/home/HomeLanding.tsx`**

- Inspecter les 11 occurrences UNCHK/renforcement dans `HomeLanding.tsx` :
  - Ne rendre le bloc/carte/section Renforcement UNCHK que si `canAccessUnchk(state?.user)`.
  - Adapter les sous-titres et cartes publiques pour qu'aucun visiteur non-UNCHK ne voie le parcours ou les UE de l'UNCHK.

- [ ] **Step 3: Synchroniser Profil ↔ Technologies ↔ Parcours IA (`ProfileGeneralTab.tsx`, `profil-helpers.ts`)**

1. `profil-helpers.ts` :
   - Mapper `onboardingCompleted: me.onboardingCompleted` dans `mapConvexUserToLegacy`.
2. `ProfileGeneralTab.tsx` :
   - Champ `email` en lecture seule (`disabled`) avec un badge de statut :
     - Si `canAccessUnchk(user) && isUnchkEmail(user.email)` : badge vert « UNCHK vérifié ».
     - Si `isPendingUnchkVerification(user)` : badge ambre « E-mail UNCHK à confirmer » + bouton « Renvoyer le lien » (`authClient.sendVerificationEmail`).
   - Remplacer `ALL_TECHS` statique par les technologies dynamiques issues de `buildTechnologyCatalog({ categories: state?.categories, courses: state?.courses })` (groupées ou aplaties proprement via `flattenTechnologyCatalog`, tout en conservant les technologies déjà sélectionnées par l'utilisateur).
   - Option d'objectif « Réussir mes examens UNCHK » visible uniquement si `isUnchkEmail(user.email) || isStaffRole(user.role)`.
   - Dans `handleSaveProfile` : après `await updateConvexProfile(...)`, si `technologies`, `level` ou `goal` ont changé, appeler `POST /api/ai/learning-path` (`{ useAi: false, goal }`), mettre à jour `setStateDirect(data.state)` et afficher un toast *« Profil enregistré et Parcours IA mis à jour selon tes technologies ! »*.
   - Ne rendre la carte **« Profil académique · UNCHK »** que si `isUnchkEmail(user.email) || isStaffRole(user.role)`.

- [ ] **Step 4: Adapter `app/tableau-de-bord/page.tsx`**

1. Calculer `const showUnchk = canAccessUnchk(user);` et `const pendingUnchk = isPendingUnchkVerification(user);`.
2. Si `pendingUnchk` : afficher une carte bandeau ambre compacte invitant à confirmer son adresse `@unchk.edu.sn` avec bouton « Renvoyer l'e-mail de confirmation ».
3. Si `showUnchk` : afficher le bloc jaune `RENFORCEMENT · UNCHK`.
4. Si `!showUnchk` : afficher à la place une carte **« Mes technologies & Parcours IA »** listant les chips `user.technologies` choisies à l'onboarding/profil, le résumé du `state.aiLearningPath` et deux actions directes : « Ouvrir mon Parcours IA » (`/parcours-ia`) et « Modifier mes technologies » (`/profil`).

- [ ] **Step 5: Filtrer les offres commerciales (`PremiumClient.tsx`, `AbonnementClient.tsx`, `app/paiement/page.tsx`)**

- `PremiumClient.tsx` : masquer tout bandeau/lien vers les tarifs Renforcement UNCHK si `!canAccessUnchk(state?.user)`.
- `AbonnementClient.tsx` : ne proposer l'upsell `premium_renfo` que si `canAccessUnchk(state?.user)` ; sinon proposer `premium_annual`.
- `app/paiement/page.tsx` : si le `?plan=` demandé est un plan renforcement (`isReinforcementPlan(plan)`) et `!canAccessUnchk(state?.user)`, afficher `UnchkAccessGate` / message d'accès réservé au lieu du formulaire de paiement.

- [ ] **Step 6: Vérification complète (TypeScript, Tests, Lint, Build)**

Run:
```powershell
npx tsc --noEmit
npm test
npx jiti lib/core/unchk-access.test.ts
npx jiti lib/core/technologies.test.ts
npm run lint
npm run build
```
Expected:
- `npx tsc --noEmit` → exit 0
- `npm test` + nouveaux tests → tous PASS
- `npm run lint` → 0 error
- `npm run build` → build Next.js complet réussi

- [ ] **Step 7: Commit final**

```bash
git add components/layout/Navbar.tsx components/layout/Footer.tsx components/layout/LearnerShell.tsx lib/navigation/learner-nav.ts components/home/HomeLanding.tsx components/profil/ProfileGeneralTab.tsx components/profil/profil-helpers.ts app/tableau-de-bord/page.tsx app/premium/PremiumClient.tsx app/abonnement/AbonnementClient.tsx app/paiement/page.tsx
git commit -m "feat(spaces): isolate UNCHK UI, sync profile technologies with AI path, and tailor learner dashboard"
```
