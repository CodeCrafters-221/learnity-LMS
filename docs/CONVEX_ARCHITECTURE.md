# Architecture Learnity — LMS, Laboratoire de Code & Écosystème IA (Phases 1, 2 & 3)

## 1. Vue d’ensemble technique

- **Frontend** : Next.js App Router, React 19, TypeScript strict, Tailwind CSS v4, shadcn/ui, Monaco Editor (`@monaco-editor/react`)
- **Backend principal & Base de données** : Convex (`convex/`) avec validation stricte `v.*` et indexation multi-critères (29 tables)
- **Authentification** : Better Auth (`better-auth` + `@convex-dev/better-auth`) monté sur `/api/better-auth/[...all]` et `/convex/http.ts`, avec fallback session signée HMAC (`learnity_uid`) lorsque Convex n’est pas encore provisionné localement
- **Exécution isolée du code étudiant** : Sandbox Node `worker_threads` + `vm` (`lib/server/code-sandbox.ts`) côté Next.js API (`/api/sandbox/execute`) et prévisualisation `<iframe sandbox="allow-scripts">` côté navigateur
- **Intelligence Artificielle Pédagogique** : SDK `@google/genai` côté serveur uniquement (Interactions API `ai.interactions.create` + modèle gratuit **`gemini-4-hydrogen`**, `store: false`)

---

## 2. Phase 1 — Noyau LMS, RBAC, Freemium & Paiements

### 2.1 Modules Convex (15 tables principales)

| Module | Table Convex | Rôle |
| --- | --- | --- |
| Utilisateurs | `users` | Profils apprenants, préférences, rôle RBAC, statut académique UNCHK |
| Rôles | `roles` | Permissions granulaires (`Student`, `Instructor`, `Admin`, `SuperAdmin`) |
| Catégories | `categories` | Domaines et technologies du catalogue |
| Formations | `courses` | Formations & renforcement UNCHK, prix FCFA, statut (`Brouillon`, `Publié`, `Bientôt`, `Archivé`) |
| Chapitres | `chapters` | Chapitres ordonnés par formation |
| Leçons | `lessons` | Vidéos (URL/upload), textes Markdown, extraits de code, ressources PDF/ZIP/Code |
| Inscriptions | `enrollments` | Suivi d’inscription et reprise de lecture |
| Progression | `progress` | Complétion atomique des leçons et position vidéo |
| Quiz | `quizzes` | Quiz liés à une formation ou un chapitre + test final |
| Questions | `questions` | Questions à choix simple, multiple ou booléen + indices |
| Tentatives | `quizAttempts` | Historique scoré côté serveur, chapitres à revoir, XP |
| Abonnements | `subscriptions` | Droits actifs (`all_courses`, `reinforcement`, `course`) + période de grâce 5 jours |
| Paiements | `payments` | Transactions PayDunya, Wave, Orange Money, Visa en XOF (FCFA) |
| Avis | `reviews` | Avis étudiants modérables |
| Notifications | `notifications` | Alertes d’inscription, paiement, quiz et mises à jour |

### 2.2 Modèle de permissions RBAC (`lib/core/rbac.ts`, `convex/lib/rbac.ts`)

- **Student** : consultation du catalogue, inscription, suivi de progression, passage des quiz autorisés, exercices, portfolio & outils IA étudiants.
- **Instructor** : création et gestion de ses propres formations, chapitres, leçons, quiz et brouillons de quiz IA (avec vérification obligatoire).
- **Admin** : gestion complète du catalogue, modération des avis, accès aux exports, paiements et suivi des étudiants à risque.
- **SuperAdmin** : toutes les permissions Admin + attribution des rôles (`users:assignRole`).

### 2.3 Paiements sécurisés (PayDunya, Wave, Orange Money, Visa — APIs externes optionnelles)

- **APIs externes optionnelles** : aucune clé API PayDunya, Wave, Orange Money ou Visa n’est requise pour utiliser la plateforme. En l’absence de clés (`getPaymentProviderStatus` en mode `optional_sandbox`), les transactions sont confirmées en mode bac à sable côté serveur.
- **Aucune validation côté client** : ni Convex ni l’API Next.js ne permettent à un client de fixer le tarif ou de s’octroyer un abonnement sans passer par les mutations serveur.
- **Tarification côté serveur** : les prix entiers en FCFA sont résolus uniquement à partir du catalogue serveur (`lib/core/plans.ts` / `courses`).
- **Webhooks vérifiés (lorsque configurés)** :
  - PayDunya : vérification SHA-512 de la clé maître (`verifyProviderWebhookSignature`).
  - Wave / Orange Money / Visa : vérification HMAC-SHA256 à temps constant (`constantTimeEqualHex`).
  - Traitement idempotent (`processPaymentWebhook`) : une notification rejouée ne duplique jamais les droits d’accès.

---

## 3. Phase 2 — Environnement interactif de programmation

### 3.1 Nouveaux modules Convex (tables 16 à 21)

1. **`codingExercises`** (`convex/codingExercises.ts`) : exercices guidés HTML/CSS/JS/TS/DOM avec objectifs, instructions, environnement de départ, tests automatisés et explication de solution.
2. **`codingChallenges`** (`convex/codingChallenges.ts`) : défis algorithmiques JavaScript et TypeScript chronométrés et récompensés en XP.
3. **`exerciseSubmissions`** (`convex/exerciseSubmissions.ts`) : persistance des brouillons et soumissions vérifiées par la sandbox.
4. **`projects`** (`convex/projects.ts`) : 5 projets concrets guidés (Portfolio personnel, Landing page, Application de gestion, Calculatrice JavaScript, Application météo).
5. **`projectSubmissions`** (`convex/projects.ts`) : code sauvegardé par étudiant et statut de publication sur le portfolio.
6. **`studentPortfolios`** (`convex/studentPortfolios.ts`) : titre, bio, localisation, liens GitHub/LinkedIn, compétences et disponibilité.

### 3.2 Architecture de sécurité de la Sandbox (`lib/server/code-sandbox.ts`)

> **Règle impérative : aucun code utilisateur n’est jamais exécuté dans le serveur Convex.**

Chaque exécution soumise via `POST /api/sandbox/execute` passe par :

1. **Contrôle de taille** : maximum 48 Ko par fichier.
2. **Transpilation TypeScript contrôlée** : via le compilateur TypeScript avec diagnostic syntaxique avant exécution.
3. **Isolation par thread (`node:worker_threads`)** : variables d’environnement vides (`env: {}`), plafond mémoire (`maxOldGenerationSizeMb: 48`, `maxYoungGenerationSizeMb: 16`, `stackSizeMb: 4`) et arrêt watchdog (`1500 ms`).
4. **Isolation V8 (`node:vm`)** : contexte à prototype nul sans `process`, `require`, `fs`, `Buffer`, `fetch`, `eval`, `Function`, avec timeout strict (`750 ms`).
5. **Aperçu navigateur isolé (`CodeEditorWorkspace.tsx`)** : `<iframe sandbox="allow-scripts">` avec CSP restrictif (`default-src 'none'`).

### 3.3 Routes frontend Phase 2

- `/pratique` : catalogue filtrable des exercices et défis de code.
- `/pratique/[slug]` : IDE interactif Monaco Editor (HTML, CSS, JS, TS), exécution isolée, tests automatiques, indices et solution commentée.
- `/projets` & `/projets/[slug]` : construction guidée des 5 projets réels et publication en un clic vers le portfolio.
- `/portfolio` : présentation publique/étudiante des projets publiés, compétences vérifiées, formations terminées et réalisations.

---

## 4. Phase 3 — Écosystème d’apprentissage assisté par IA (`gemini-4-hydrogen`)

### 4.1 Les 7 modules IA & tables Convex (tables 22 à 29)

| Module | Fichiers Convex / Serveur | Tables Convex | Rôle |
| --- | --- | --- | --- |
| `aiTutor` | `convex/aiTutor.ts`, `convex/actions/ai.ts`, `app/api/ai/tutor/route.ts` | `aiConversations`, `aiMessages` | Tuteur pédagogique contextualisé au cours/leçon autorisé (`explain`, `simplify`, `example`, `exercise`, `socratic`) sans faire le travail à la place de l’étudiant |
| `aiConversations` | `convex/aiConversations.ts` | `aiConversations`, `aiMessages`, `aiPreferences`, `aiUsageQuotas` | Gestion des fils privés, préférences (`tutorTone`, `defaultHintLevel`, `neverRevealFullSolutionFirst`), archivage et quotas journaliers |
| `aiLearningPaths` | `convex/aiLearningPaths.ts`, `app/api/ai/learning-path/route.ts` | `aiLearningPaths` | Parcours adaptatifs ordonnés selon niveau, objectif, résultats aux quiz et exercices |
| `aiCodeAssistant` | `convex/aiCodeAssistant.ts`, `app/api/ai/code-assistant/route.ts` | `aiConversations`, `aiMessages` | Assistance code dans Monaco Editor (`explain_error`, `explain_code`, `improve_code`, `bad_practices`, `hint` niveaux 1–3) |
| `aiQuizGenerator` | `convex/aiQuizGenerator.ts`, `app/api/admin/ai-quiz/route.ts` | `aiQuizDrafts` | Génération de quiz à partir du contenu autorisé avec **file de validation humaine obligatoire** avant publication |
| `aiRecommendations` | `convex/aiRecommendations.ts`, `app/api/ai/recommendations/route.ts` | `aiRecommendations` | Recommandations priorisées respectant les accès Freemium / Premium / UNCHK |
| `aiStudentAnalysis` | `convex/aiStudentAnalysis.ts`, `app/api/ai/student-analysis/route.ts` | `aiStudentAnalyses` | Détection des compétences maîtrisées, difficultés récurrentes, leçons non comprises et risque de décrochage (`low`, `medium`, `high`) |

### 4.2 Sécurité IA, Quotas & Vérification Humaine

- **Clé API strictement côté serveur** : `GEMINI_API_KEY` n’est jamais exposée au navigateur ; aucun import `@google/genai` côté client. En l’absence de clé valide, le serveur lève `GeminiConfigError` (`HTTP 503`) sans jamais simuler de fausse réponse IA.
- **Modèle gratuit exclusif** : toutes les requêtes utilisent `FREE_GEMINI_MODEL = 'gemini-4-hydrogen'` via `ai.interactions.create(..., { store: false })`.
- **Contrôle d’accès par cours et abonnement** :
  - `aiTutor` vérifie que le cours/la leçon ciblée est débloqué pour l’utilisateur avant d’injecter le contexte pédagogique.
  - Les quotas journaliers (`lib/core/ai-quota.ts`) différencient les paliers :
    - `free` : 15 requêtes / jour, 30 000 jetons, 2 000 caractères max par prompt.
    - `premium` : 80 requêtes / jour, 150 000 jetons, 6 000 caractères max par prompt.
    - `staff` : 200 requêtes / jour, 400 000 jetons, 12 000 caractères max par prompt.
- **Propriété stricte des conversations** : chaque lecture, écriture ou archivage contrôle `conversation.userId === auth.appUser._id`.
- **Validation humaine obligatoire pour les quiz IA (`aiQuizDrafts`)** :
  1. La génération crée un brouillon en statut `pending_review` avec `verified: false` sur chaque question.
  2. Le formateur ou l’administrateur doit relire et cocher chaque question valide (`verifyDraftQuestion` / `PATCH /api/admin/ai-quiz` `verify_question`).
  3. La publication (`approveAndPublishDraft` / `publish_draft`) est bloquée côté serveur tant qu’au moins une question n’est pas vérifiée humainement.

### 4.3 Routes frontend Phase 3

- `/tuteur-ia` : espace Tuteur IA contextualisé aux cours & leçons (`?courseId=...&lessonId=...`), modes pédagogiques, réglages du tuteur, historique privé et jauge de quota.
- `/parcours-ia` : parcours d’apprentissage personnalisé avec suivi d’étapes (`todo`, `in_progress`, `done`), recommandations priorisées, analyse des acquis et indicateur de risque de décrochage.
- `/pratique/[slug]` : onglet `Code IA` intégré dans l’IDE Monaco avec indices progressifs (`1` à `3`).
- `/admin/gestion?tab=quiz` & `/admin/cours/[id]` : file de validation humaine et publication des brouillons de quiz générés par l’IA.

---

## 5. Vérification & Tests

```bash
# Tests unitaires Phase 1, Phase 2 (Sandbox) & Phase 3 (IA + Convex DB)
npx tsx --test lib/core/*.test.ts

# Vérification TypeScript Convex & Next.js
npx tsc -p convex/tsconfig.json --noEmit
npx tsc --noEmit

# Lint & Build de production Next.js
npm run lint
npm run build
```
