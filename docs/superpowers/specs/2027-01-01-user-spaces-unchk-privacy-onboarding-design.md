# Design Spec — Espaces Utilisateurs, Confidentialité UNCHK, Onboarding & Parcours IA

**Date :** 2027-01-01  
**Statut :** Approuvé par le propriétaire produit  
**Portée :** Séparation des 3 formes d'utilisateurs, isolation stricte des données UNCHK (`prenom.nom@unchk.edu.sn`), refonte du formulaire d'inscription + vérification e-mail, parcours `/onboarding` post-inscription et couplage dynamique Profil ↔ Technologies ↔ Parcours IA.

---

## 1. Objectif & Règles Produit

### 1.1 Les 3 formes d'utilisateurs
1. **Apprenant Learnity (`learnity_learner`)**
   - Utilisateur connecté avec une adresse e-mail standard (non-UNCHK) ou étudiant UNCHK dont l'e-mail `@unchk.edu.sn` n'est pas encore vérifié.
   - Accès complet à l'univers Learnity : catalogue formations, labo pratique, projets guidés, portfolio, certificats, communauté, classement, Tuteur IA, Parcours IA.
   - **Confidentialité totale** : aucune visibilité ni accès aux cours de renforcement UNCHK, UE, filières, semestres, questions probables, flashcards, séances live ou offres Pass Renforcement.
2. **Étudiant UNCHK vérifié (`unchk_student`)**
   - Utilisateur connecté avec un e-mail institutionnel au format `prenom.nom@unchk.edu.sn` **et** `emailVerified === true` (via lien de confirmation Brevo ou connexion Google Workspace `@unchk.edu.sn`).
   - Accès à l'univers Learnity **+** l'espace privé **Renforcement UNCHK** (mon semestre, UE, prépa examen, lives, profil académique, offres Pass Renforcement).
   - L'accès complet aux leçons/quiz/ressources de renforcement reste conditionné à un Pass Renforcement actif (comme aujourd'hui), mais seuls les étudiants UNCHK vérifiés et le staff peuvent voir ces contenus et souscrire aux offres Renforcement.
3. **Administrateur / Formateur (`staff` : `Instructor`, `Admin`, `SuperAdmin`)**
   - Accès complet d'administration et de prévisualisation sur les deux univers.

### 1.2 Règle centrale d'accès UNCHK (source unique de vérité)
Un module pur partagé `lib/core/unchk-access.ts` définit :
- `isUnchkEmail(email: string | null | undefined): boolean`
  - Normalise (`trim().toLowerCase()`).
  - Valide le format `prenom.nom@unchk.edu.sn` : `^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?@unchk\.edu\.sn$` avec au moins un `.` dans la partie locale et aucun `..` consécutif.
- `canAccessUnchk(user: Pick<User, 'email' | 'emailVerified' | 'role'> | { email?: string; emailVerified?: boolean; roleName?: string; role?: string } | null | undefined): boolean`
  - Retourne `true` ssi `isStaffRole(role)` **OU** (`isUnchkEmail(email) && emailVerified === true`).
- `isPendingUnchkVerification(user): boolean`
  - Retourne `true` ssi `!isStaffRole(role) && isUnchkEmail(email) && emailVerified !== true`.
- `getUserAudience(user): 'staff' | 'unchk_student' | 'learnity_learner'`

---

## 2. Sécurité & Vérification d'e-mail `@unchk.edu.sn`

- **Better Auth (`convex/lib/auth/server.ts`)** :
  - Activer `emailVerification.sendOnSignUp = true` (avec callback de redirection vers `/connexion?verified=1` ou `/tableau-de-bord?verified=1`), en gardant `emailAndPassword.requireEmailVerification = false` afin de ne pas bloquer l'accès immédiat des apprenants Learnity aux cours gratuits.
  - Les comptes `@unchk.edu.sn` inscrits par mot de passe reçoivent immédiatement l'e-mail de confirmation Brevo ; tant que `emailVerified` vaut `false`, `canAccessUnchk(user)` reste `false`.
  - Les comptes `@unchk.edu.sn` connectés via Google Workspace ont `emailVerified === true` dès la création → accès UNCHK immédiat.
  - Un bouton « Renvoyer l'e-mail de confirmation » appelle `authClient.sendVerificationEmail({ email, callbackURL })` depuis le bandeau UNCHK (tableau de bord / écran restreint `/renforcement` / profil).
- **Profil (`ProfileGeneralTab.tsx`)** :
  - Le champ `email` passe en lecture seule (`disabled` / `readOnly`) afin d'éviter toute confusion ou tentative de spoofing côté UI.

---

## 3. Inscription simplifiée & Onboarding (`/onboarding`)

### 3.1 Inscription 1 étape (`/inscription`)
- Suppression de l'étape 2 dans `AuthSplitView.client.tsx` (suppression de l'utilisation de `AuthRegisterProfileStep.tsx` dans le flux d'inscription).
- Champs : Prénom et nom, E-mail, Mot de passe, CGU + bouton Google.
- Détection temps réel d'un e-mail `@unchk.edu.sn` avec badge informatif (« Compte étudiant UNCHK détecté — confirme ton e-mail pour activer ton espace Renforcement »).
- `AuthEditorialPanel.tsx` n'affiche plus de mention UNCHK par défaut ; il n'affiche la pastille UNCHK que si l'utilisateur saisit une adresse `@unchk.edu.sn`.

### 3.2 Schéma & Cycle de vie `onboardingCompleted`
- `convex/schema.ts` (`users`) : ajout de `onboardingCompleted: v.optional(v.boolean())` et `onboardingCompletedAt: v.optional(v.number())`.
- `lib/core/types.ts` (`User`) : ajout de `onboardingCompleted?: boolean`.
- `convex/users.ts` :
  - `ensureProfile` crée les nouveaux utilisateurs avec `onboardingCompleted: false`, `technologies: []`, `academic.isStudent: isUnchkEmail(email)`.
  - Les comptes déjà existants (`onboardingCompleted === undefined`) ne sont pas bloqués (`user.onboardingCompleted === false` déclenche l'onboarding, pas `undefined`).
  - Nouvelle mutation `users.completeOnboarding` : valide `technologies` (1 à 8 valeurs non vides), `level`, `goal`, et optionnellement `academic` (uniquement si `isUnchkEmail(auth.email)` ou staff) ; pose `onboardingCompleted: true` et `onboardingCompletedAt: Date.now()`.

### 3.3 Parcours `/onboarding`
- Route protégée (authentification requise via `proxy.ts`, accessible même si `onboardingCompleted === false`).
- Redirection douce dans `LearnerShell` : si `user && !isStaffRole(user.role) && user.onboardingCompleted === false`, redirige vers `/onboarding`.
- **Source unique dynamique des technologies (`lib/core/technologies.ts`)** : agrège les technologies depuis `categories` actives + `courses` publiés (`kind === 'training'`), groupées par domaine, avec fallback propre si le catalogue est vide. Partagée entre `/onboarding` et `/profil`.
- **Étapes** :
  - Étape 1 : Choix des technologies (cartes groupées par domaine, 1 minimum, jusqu'à 6 recommandées).
  - Étape 2 : Niveau actuel (`Débutant`, `Intermédiaire`, `Avancé`) et Objectif principal (option « Réussir mes examens UNCHK » visible uniquement si `isUnchkEmail(user.email)`).
  - Étape 3 *(conditionnelle : uniquement si `isUnchkEmail(user.email)`)* : Filière, Niveau (`L1`/`L2`/`L3`), Semestre (`S1`–`S5`).
- **Finalisation** : appelle `completeOnboarding`, puis déclenche `POST /api/ai/learning-path` (`useAi: false` pour génération instantanée déterministe sans latence ni erreur quota), puis redirige vers `/tableau-de-bord`.

---

## 4. Synchronisation Profil ↔ Technologies ↔ Parcours IA

- **Profil (`/profil`)** :
  - Utilise la même source dynamique `getCatalogTechnologyGroups()` que `/onboarding`.
  - La carte « Profil académique UNCHK » n'est rendue que si `isUnchkEmail(user.email) || isStaffRole(user.role)`.
  - Lors de l'enregistrement du profil (`handleSaveProfile`), si `technologies`, `level` ou `goal` ont changé, déclenche en arrière-plan `POST /api/ai/learning-path` (`{ useAi: false, goal }`) et met à jour le state client pour que le Parcours IA reflète immédiatement les nouvelles technologies choisies.
- **Moteur Parcours IA (`lib/core/ai-analysis.ts` & `lib/server/gemini-ai.ts`)** :
  - Les routes `/api/ai/learning-path`, `/api/ai/recommendations`, `/api/ai/student-analysis` et `serializeClientState` n'incluent `store.renforcementCourses` **que** si `canAccessUnchk(user)` est `true`.
  - Helper `matchesUserTechnologies(itemTextOrTech, userTechnologies)` avec table d'alias normalisés (`html/css`, `js`/`javascript`, `ts`/`typescript`, `react`, `next.js`, `node.js`, `flutter`, `ia`/`ai`, `figma`, etc.).
  - `computeRecommendations` et `buildAdaptiveLearningPath` scorisent et trient les cours, leçons, quiz, exercices et projets en donnant un fort bonus (+30/+40 pts) à ceux qui correspondent aux `user.technologies` choisies, et proposent un parcours complet dès le Jour 1 (cours d'entrée + exercice + quiz + projet alignés sur les technologies).
  - `generateAiLearningPathWithGemini` reçoit `technologies: user.technologies` dans son prompt pour personnaliser résumé, `focusSkills` et raisons de chaque étape.

---

## 5. Isolation stricte des données UNCHK (Défense en profondeur)

1. **Convex** :
   - `convex/renforcement.ts` (`listForState`) : retourne des tableaux vides si `!canAccessUnchk(auth)`.
   - `convex/courses.ts` (`listPublished`, `getBySlugWithCurriculum`) : filtre/masque tout cours `kind === 'reinforcement'` si `!canAccessUnchk(auth)`.
   - `convex/lib/rbac.ts` (`evaluateCourseAccess`) : exige `canAccessUnchk(auth)` avant tout accès `reinforcement`.
   - `convex/payments.ts` (`initiatePayment` / création de paiement plan) : rejette avec `FORBIDDEN` tout plan contenant le scope `'reinforcement'` si `!canAccessUnchk(auth)`.
2. **Next.js Server & API** :
   - `lib/core/access.ts` (`getAccess`) : pour `kind === 'reinforcement'`, si `!canAccessUnchk(user)` → `canViewMeta: false`, `hasPaidEntitlement: false`, `reason: 'locked_auth'`.
   - `lib/server/session.ts` (`serializeClientState`) : si `!canAccessUnchk(user)`, renvoie `renforcementCourses: []`, `ueDirectory: []`, `filieres: []`, `liveSessions: []`, `probableQuestions: []`, `flashcards: []`, filtre les quiz liés aux cours de renforcement et filtre `plans` pour exclure `displayOn === 'reinforcement'` et tout plan incluant le scope `'reinforcement'`.
   - `lib/server/ue-page.ts` : si `!canAccessUnchk(user)`, retourne `null` / `{ restricted: true }` sans charger aucune donnée UE.
   - `app/api/payments/route.ts` : refuse (`403`) tout `planId` incluant le scope `'reinforcement'` si `!canAccessUnchk(user)`.
3. **Routes `/renforcement/*` & SEO** :
   - Composant réutilisable `components/renforcement/UnchkAccessGate.tsx` affichant un écran sobre « Espace réservé aux étudiants UNCHK » (sans aucune donnée UE/filière/tarif) :
     - Si invité : bouton « Se connecter avec mon mail `@unchk.edu.sn` » + lien « Créer un compte UNCHK ».
     - Si connecté avec `@unchk.edu.sn` non vérifié : message + bouton « Renvoyer l'e-mail de confirmation ».
     - Si connecté avec un compte Learnity standard : explication sobre + bouton retour « Retour au tableau de bord ».
   - Protéger `/renforcement`, `/renforcement/mon-semestre`, `/renforcement/ue/[code]` et `/renforcement/ue/[code]/prepa` côté serveur et client.
   - Retirer `/renforcement` et `ueEntries` de `app/sitemap.ts` ; ajouter `noIndex: true` sur toutes les métadonnées `/renforcement/*` et retirer `/renforcement` de `STATIC_SEO_ROUTES` dans `lib/seo/config.ts`.
4. **Surfaces UI publiques & apprenant** :
   - `Navbar.tsx` : lien « Renforcement UNCHK » rendu uniquement si `canAccessUnchk(user)`.
   - `Footer.tsx` : retrait du lien public « Renforcement UNCHK ».
   - `HomeLanding.tsx` : retrait de la visibilité publique des sections/cartes UNCHK (réservées uniquement aux utilisateurs `canAccessUnchk(user)`).
   - `LearnerShell.tsx` / `learner-nav.ts` : lien « Mon semestre UNCHK » filtré via `canAccessUnchk(user)`.
   - `app/tableau-de-bord/page.tsx` :
     - Si `canAccessUnchk(user)` → affiche le bloc jaune `RENFORCEMENT · UNCHK`.
     - Si `isPendingUnchkVerification(user)` → affiche un bandeau compact invitant à vérifier l'e-mail `@unchk.edu.sn` (+ bouton renvoi).
     - Sinon (Apprenant Learnity) → aucun bloc UNCHK ; affiche un bloc « Mes technologies & Parcours IA » mettant en avant les technologies choisies et le lien vers `/parcours-ia` / `/profil`.
   - `app/premium/PremiumClient.tsx`, `app/abonnement/AbonnementClient.tsx`, `app/paiement/page.tsx` : aucune mention ni sélection de plan `reinforcement` / `premium_renfo` si `!canAccessUnchk(user)`.

---

## 6. Stratégie de Tests

1. Tests unitaires (`lib/core/unchk-access.test.ts`) : validation d'e-mails `@unchk.edu.sn`, sécurité contre domaines falsifiés, matrice `canAccessUnchk` / `isPendingUnchkVerification` / `getUserAudience`.
2. Tests d'isolation & accès (`lib/core/access` + `serializeClientState` + `ai-analysis`) : vérification que les données renforcement ne fuient jamais aux invités ou apprenants Learnity, et que le Parcours IA classe en tête les contenus alignés sur `user.technologies`.
3. Vérification complète : `npx tsc --noEmit`, `npm test`, `npm run lint`, `npm run build`.
