# PRD — Learnity V2 (aligné sur l'existant)

> Product Requirements Document · **version 2.1 · 30 décembre 2026**
> Version alignée sur le code du dépôt `learnity-LMS` : elle met à jour la v2.0 (24/12/2026) et remplace la v1.4 du 20/11/2026
> (dont la décision « Better Auth + Drizzle sur Neon » est **supersédée**, voir §10).
> Compagnons : `README.md` · `docs/CONVEX_ARCHITECTURE.md` · `docs/superpowers/specs/` · `walkthrough.md`.
> Chaque exigence a un identifiant (`AUTH-01`…). Les commits, issues et tests y font référence.

---

## 1. Contexte et objectif

Learnity est une plateforme de **formation à la tech** en français, sur le modèle de **Believemy** et d'**OpenClassrooms** : développement web et mobile au lancement, puis IA, web design, e-commerce. L'équipe (développeurs web et mobile) crée tous les cours et encaisse seule les revenus. Public : Sénégal d'abord, puis l'Afrique francophone. La V1 remplace le site WordPress actuel par une application Next.js maintenable. L'ouverture à des formateurs externes est une option pour une V2 ou V3, non décidée.

**Trois univers** (les deux premiers viennent de la v1.4, le troisième est une nouveauté déjà codée) :

- **Formations** : cours tech ouverts à tous (catalogue domaine › technologie).
- **Renforcement** : accompagnement des étudiants de l'**UNCHK** (Université numérique Cheikh Hamidou Kane), organisé par filière, niveau (L1–L3), semestre et UE. Filière au lancement : Informatique, Développement d'Applications (IDA), semestres S1 à S5. L'équipe suit le programme et le rythme de chaque UE avec ses propres cours (aucune copie du cours officiel), explique avec du code, puis prépare l'examen (quiz, examen blanc, questions probables, séances live).
- **Pratique & Parcours** *(nouveau)* : laboratoire de code dans le navigateur (exercices guidés, défis algorithmes, IDE « Fil Rouge » par cours, projets guidés, portfolio), écosystème IA pédagogique (tuteur contextualisé, assistant code, **parcours d'apprentissage adaptatif**, recommandations, analyse de risque de décrochage), gamification avancée (badges, certificats vérifiables), communauté et blog.

Les trois univers partagent le même moteur de cours (`Course.kind = training | reinforcement`).

**Objectif** : qu'un apprenant puisse découvrir un cours gratuitement, payer en Wave, Orange Money, PayDunya ou carte, suivre ses leçons, pratiquer dans l'IDE, réussir ses quiz, voir sa progression et son parcours IA, pendant que l'équipe publie et gère les cours sans développeur.

**Promesse** : « Le déclic qui lance ta carrière tech. »

**Domaines** : Développement web et Développement mobile au lancement ; IA, Web design / UI-UX et E-commerce ensuite. Le catalogue est un arbre libre (domaine › technologie) géré dans l'admin.

## 2. Utilisateurs et rôles

| Rôle (code) | Description | Besoin principal |
| --- | --- | --- |
| Visiteur | Non connecté | Comprendre l'offre, voir un aperçu de cours |
| `Student` gratuit | Compte créé, sans droit payant | Tester 3 leçons par cours, poser des questions |
| `Student` Premium | Abonnement mensuel/annuel actif (ou en grâce) | Tout le catalogue de formations, quiz, PDF, XP, classement |
| Étudiant UNCHK | Profil académique + Pass Renforcement (ou Premium + Renforcement) | Comprendre ses UE du semestre et réussir ses examens |
| Acheteur à vie | A acheté un cours précis | Ce cours en entier, PDF compris, sans limite de durée |
| `Instructor` *(existe en code)* | Formateur interne (table `roles`, `Course.ownerId`, `createdBy`) | Créer ses cours, valider les quiz générés par IA |
| `Admin` / `SuperAdmin` | Équipe Learnity | Cours, apprenants, abonnements, paiements, modération, attribution des rôles |

Les rôles vivent dans la table Convex `roles` (`Student`, `Instructor`, `Admin`, `SuperAdmin`) et sont appliqués par `convex/lib/rbac.ts` / `lib/core/rbac.ts` — **jamais décidés côté client seul**.

## 3. Stack technique (décision alignée sur le code)

| Couche | Choix réel du dépôt | Où |
| --- | --- | --- |
| Frontend | Next.js 16 (App Router), React 19, TypeScript strict, Tailwind CSS v4, shadcn/ui (`@base-ui/react`), `next-themes` (mode clair/sombre), PWA (`sw.js`, `manifest.ts`), Monaco Editor, Sandpack (`@codesandbox/sandpack-react`), `shiki` | `app/`, `components/`, `package.json` |
| **Base de données** | **Convex** : base réactive, validation stricte `v.*`, index multi-critères, **56 tables** dans `convex/schema.ts` (+ tables du composant Better Auth), Convex File Storage (`_storage`) pour vidéos/PDF/ZIP, **2 crons** (cycle quotidien abonnements + rapprochement paiements 15 min) | `convex/schema.ts`, `convex/crons.ts`, `convex/http.ts` |
| **Authentification** | **Better Auth** (`better-auth` + `@convex-dev/better-auth`) : `createClient`/`authComponent.adapter(ctx)`, plugin `convex`, exposé sur `/api/better-auth/[...all]` (Next) **et** `convex/http.ts` (`/api/auth/*` via `registerRoutes`) ; e-mail/mot de passe + Google OAuth optionnel ; envoi d'e-mails via **Brevo** | `convex/auth.ts`, `convex/lib/auth/server.ts`, `convex/lib/brevo.ts`, `app/api/better-auth/[...all]/route.ts` |
| Backend Next.js | Routes API : sandbox d'exécution de code, passerelle IA (REST + streaming SSE), studio blog/lab/flashcards IA, Google Calendar/Meet, import PDF (`unpdf`), newsletter/désinscription, webhooks paiement (legacy) | `app/api/*`, `lib/server/*` |
| Sandbox code | **Jamais dans Convex** : `worker_threads` + `vm` côté Next (`/api/sandbox/execute`, env vide, mémoire plafonnée, timeout 750 ms) + aperçu `<iframe sandbox>` + Sandpack / CodeSandbox pour React & Next.js | `lib/server/code-sandbox.ts`, `app/pratique/sandbox/` |
| IA pédagogique | SDK Google GenAI côté serveur uniquement + failover Groq (REST et streaming SSE `streamAiWithFailover` dans `lib/server/ai-gateway.ts`) ; quotas journaliers par palier | `convex/ai*.ts`, `app/api/ai/*`, `app/api/admin/ai-*` |
| Paiements | PayDunya (SHA-512), Wave / Orange Money / Visa (HMAC-SHA256), rapprochement cron 15 min, WhatsApp manuel validé par un admin, mode sandbox si clés absentes | `convex/http.ts`, `convex/payments.ts`, `convex/crons.ts`, `lib/core/payment.ts` |
| SEO & E-mails | `sitemap.ts`/`robots.ts`/`manifest.ts` dynamiques depuis Convex, JSON-LD SSR, OG dynamiques, panneau SEO admin ; **Brevo** pour 8 flux transactionnels (auth, paiement, certificats, rappels, contact, accueil newsletter) | `app/sitemap.ts`, `lib/seo/*`, `convex/actions/emails.ts`, `components/admin/SeoPanel.tsx` |
| Tests | `node:test` via `tsx` / `jiti` (**17 suites** dans `lib/core/*.test.*`), `convex-test` | `lib/core/`, `tests/` |

> Mode dégradé historique : quand Convex n'est pas provisionné, un repli local (`lib/server/store.ts`, cookies signés HMAC) existe encore. **La cible normative de ce PRD est Convex + Better Auth** ; le repli ne doit plus recevoir de fonctionnalité nouvelle.

## 4. Règles métier (source de vérité)

### 4.1 Accès au contenu

| Contenu | Visiteur | Gratuit | Achat à vie (ce cours) | Premium |
| --- | --- | --- | --- | --- |
| Fiche cours, programme, avis | Oui | Oui | Oui | Oui |
| Leçon `previewRank = 1` | Oui | Oui | Oui | Oui |
| Leçons `previewRank` 2 et 3 | Non | Oui | Oui | Oui |
| Autres leçons (texte et vidéo) | Non | Non | Oui | Oui |
| Quiz, test final et exercices corrigés | Non | Non | Oui | Oui |
| PDF et code source | Non | Non | Oui (ce cours) | Oui |
| XP, progression comptée, classement | Non | Non | Oui (ce cours) | Oui |
| Poser une question | Non | Oui | Oui | Oui |
| Renforcement : présentation, liste des UE, programme d'une UE | Oui | Oui | Oui | Oui |
| Renforcement : tous les contenus (leçons, guides, quiz, prépa examen, replays, lien Meet) | Non | Non | Non | Non : Pass Renforcement ou Premium + Renforcement requis |
| Labo de code (`/pratique`) et projets | Selon `isPublished` et l'accès du cours lié | Idem | Idem | Idem |
| Tuteur IA / assistant code / parcours IA | Non | Oui, quota `free` | Oui | Oui, quota `premium` |

- **BR-01** L'accès est calculé **uniquement côté serveur** (mutations/queries Convex et routes Next vérifiées), via les fonctions d'accès du backend (`convex/lib/rbac.ts`, helpers cours/abonnement). Aucun composant ne décide seul.
- **BR-02** Un droit actif = un `subscriptions` Convex non expiré : scope `all_courses` (formations), `reinforcement` (renforcement), ou `course` (achat à vie) ; l'offre Premium + Renforcement accorde les deux premiers. Le renforcement n'a pas d'aperçu gratuit.
- **BR-03** Les vidéos et PDF sont servis depuis Convex `_storage` (ou URL externe) **après contrôle d'accès**. ⚠️ *Écart avec la v1.4 : pas encore d'URLs signées courtes ni de HLS — voir §11.*
- **BR-13** La progression (position vidéo, leçon terminée, reprise, Mes cours, série) n'est enregistrée qu'avec un droit payant sur le cours ; un compte gratuit lit ses aperçus sans suivi (décision du 13/12/2026).

### 4.2 Offres et prix

Prix **lus en base** (`plans` Convex, éditable par l'admin ; repli `lib/core/plans.ts`), montants entiers FCFA (`XOF`), jamais envoyés par le navigateur.

| Offre | Prix | Durée | Portée (`scopes`) | Affichée sur (`displayOn`) |
| --- | --- | ---: | --- | --- |
| Gratuit | 0 FCFA | — | — | `public` |
| Premium mensuel | 3 500 FCFA | 30 jours | `all_courses` | `public` |
| Premium annuel | 29 000 FCFA (−31 %) | 365 jours | `all_courses` | `public` |
| Pass Renforcement mensuel | 3 000 FCFA | 30 jours | `reinforcement` | `reinforcement` |
| Pass Renforcement annuel | 28 800 FCFA (36 000 − 20 %) | 365 jours | `reinforcement` | `reinforcement` |
| Premium + Renforcement | 5 900 FCFA | 30 jours | `all_courses` + `reinforcement` | `reinforcement` |
| Achat à vie | `courses.lifetimePriceFcfa`, fixé par l'admin | Illimitée | `course` | Fiche cours |

- **BR-04** Prix résolus côté serveur uniquement. **BR-05** Entiers FCFA, pas de décimales.
- **BR-11** Les offres `displayOn = reinforcement` ne s'affichent que sur `/renforcement` et dans le tunnel qui en part ; l'accueil et `/premium` n'affichent que Gratuit et Premium.
- **BR-12** Changer d'offre en cours d'abonnement : en V1, la nouvelle offre démarre à l'échéance de l'actuelle (pas de prorata) ; l'admin peut ajuster à la main.

### 4.3 Cycle de l'abonnement (prépayé, sans prélèvement automatique)

1. **Actif** à la confirmation du paiement : `endsAt = startsAt + durationDays`.
2. **J‑3** : e-mail + notification in-app avec lien de renouvellement.
3. **Échéance** : statut `grace` pendant **5 jours**, accès maintenu, bandeau, e-mail J0.
4. **J+5** : statut `expired`, retour au plan gratuit. Progression, XP et achats à vie conservés.
5. Renouveler pendant `active` ou `grace` prolonge à partir de l'ancienne date de fin.

- **BR-06** Transitions par le **cron Convex quotidien** (`convex/crons.ts` → `internal.billing.runDailyLifecycle`, 07:00 UTC), idempotent ; les notifications Convex (`notifications`) évitent les doublons.

### 4.4 XP, badges et classement

| Action | Raison (`xpTransactions.reason`) |
| --- | --- |
| Leçon terminée | `lesson_complete` |
| Quiz réussi (1ʳᵉ réussite) / score parfait | `quiz_pass` / `quiz_perfect` |
| Exercice, défi, projet terminés | `exercise_done` / `challenge_done` / `project_done` |
| Contribution communauté, bonus admin | `community_contribution` / `admin_bonus` |

Montants par défaut dans le code (`xpReward` des leçons/quiz/exercices, table ci-dessus de la v1.4 : 10 / 50 / +20 / 100 / 20 / 200), modifiables en base.

- **BR-07** Un gain est unique par (apprenant, raison, objet) : rejouer ne rapporte rien.
- **BR-08** XP et classement réservés aux droits payants sur le cours concerné.
- **BR-09** Classement par cours, semaine et global, servi depuis les agrégats XP.
- **BR-10** Quiz réussi à partir de `passScorePercent` (défaut 60 %).

### 4.5 IA et sécurité pédagogique

- **BR-IA-01** La clé IA (`GEMINI_API_KEY`, repli `GROQ_API_KEY`) ne vit que côté serveur ; en son absence, erreur explicite (503), jamais de fausse réponse simulée.
- **BR-IA-02** Quotas journaliers (`aiUsageQuotas`) : `free` 15 req./30 000 jetons, `premium` 80 req./150 000 jetons, `staff` 200 req./400 000 jetons ; taille de prompt plafonnée par palier.
- **BR-IA-03** Le tuteur et l'assistant code vérifient le droit d'accès au cours/leçon avant d'injecter le contexte ; conversations strictement privées (`conversation.userId === utilisateur`).
- **BR-IA-04** Quiz générés par IA = brouillons (`aiQuizDrafts`, `pending_review`) ; **validation humaine question par question obligatoire** avant publication, bloquée côté serveur sinon.
- **BR-IA-05** Le parcours IA (`aiLearningPaths`) et les recommandations respectent les droits (freemium/premium/renforcement) ; l'analyse (`aiStudentAnalyses`) calcule un risque de décrochage `low|medium|high`.

## 5. Parcours apprenant (de bout en bout)

Le « parcours » relie les univers : chaque étape débloque la suivante.

```text
Découverte (accueil, catalogue, fiche cours, aperçu leçon 1)
  → Inscription Better Auth (e-mail/mdp ou Google) → tableau de bord
  → Aperçus gratuits (3 leçons, sans progression comptée) + questions
  → Paiement (Premium / Renforcement / Premium+Renfo / achat à vie / WhatsApp manuel)
  → Apprentissage : leçons vidéo/texte, reprise, série de jours
  → Pratique : exercices corrigés, IDE Fil Rouge du cours, /pratique
  → Validation : quiz de chapitre, test final, examen blanc (renforcement)
  → Parcours IA : tuteur, assistant code, parcours adaptatif, recommandations
  → Reconnaissance : XP, badges, classement, certificat vérifiable
  → Portfolio : projets guidés publiés, compétences, liens GitHub/LinkedIn
  → Renouvellement : J‑3 → grâce 5 j → expiration (progression conservée)
```

| Étape | Écran(s) | Exigences |
| --- | --- | --- |
| Découverte | `/`, `/formations`, `/cours/[slug]`, `/renforcement` | CAT-*, WEB-01 |
| Inscription/connexion | `/inscription`, `/connexion`, `/mot-de-passe`, `/verifier` | AUTH-* |
| Activation | `/tableau-de-bord`, `/mes-cours`, reprise de leçon | STU-01/02, LRN-04 |
| Paiement | `/premium`, `/abonnement`, `/paiement`, `/renforcement#tarifs` | PAY-* |
| Apprentissage | `/cours/[slug]/lecons/[lessonId]` (+ `/exercice`) | LRN-* |
| Pratique | `/pratique/[slug]`, IDE Fil Rouge, `/projets/[slug]` | LAB-* (§6.5) |
| Validation | `/quiz`, `/mes-quiz`, prépa examen | QZ-*, REN-07/08 |
| Aide IA | `/tuteur-ia`, onglet Code IA de l'IDE, `/parcours-ia` | IA-* (§6.6) |
| Reconnaissance | `/classement`, `/certificats`, `/verifier/[certId]` | STU-03/04, CERT-* |
| Vitrine | `/portfolio`, `/communaute`, `/blog/[slug]` | PORT-*, COM-* |

## 6. Exigences fonctionnelles

Priorités : **P0** indispensable au lancement · **P1** dans la V1 si le planning tient · **P2** plus tard.
Statut : ✅ implémenté dans le dépôt · 🟡 partiel · ⬜ restant (vérifié le 30/12/2026, voir §11).

### 6.1 Authentification et compte

| ID | Exigence | Priorité | Statut / implémentation |
| --- | --- | --- | --- |
| AUTH-01 | Inscription e-mail + mot de passe (8 min.), nom, objectif, CGU | P0 | ✅ Better Auth `emailAndPassword`, `minPasswordLength: 8` (`convex/lib/auth/server.ts`) ; profil `users` Convex |
| AUTH-02 | Vérification e-mail par lien (Brevo) ; aperçus avant vérification, paiement après | P0 | 🟡 Envoi Brevo câblé, mais `requireEmailVerification: false` et `sendOnSignUp: false` → **à trancher** (§11) |
| AUTH-03 | Connexion e-mail/mot de passe et Google | P0 | ✅ Google actif si `GOOGLE_CLIENT_ID/SECRET` présents |
| AUTH-04 | Mot de passe oublié, lien 1 h | P0 | ✅ `resetPasswordTokenExpiresIn: 3600`, envoi Brevo, page `/mot-de-passe` |
| AUTH-05 | Profil : nom, photo, objectif, niveau, technos, profil académique UNCHK | P1 | ✅ `users` (`goal`, `level`, `technologies`, `academic`) |
| AUTH-06 | Préférences de notifications | P1 | ✅ `users.notifications` |
| AUTH-07 | Changer le mot de passe, exporter, supprimer son compte | P1 | ✅ Changement connecté via Better Auth `changePassword` (onglet « Compte et sécurité »), export JSON, suppression (`convex/lib/accountDeletion.ts`) |
| AUTH-08 | Connexion téléphone (OTP SMS) | P2 | ⬜ Hors périmètre V1 |

Critères AUTH-01 : e-mail déjà utilisé → erreur claire ; mot de passe haché par Better Auth ; arrivée au tableau de bord.

### 6.2 Catalogue

| ID | Exigence | Priorité | Statut |
| --- | --- | --- | --- |
| CAT-01 | Arbre domaine › technologie, libre, géré dans l'admin | P0 | ✅ `categories` + `CategoriesPanel` |
| CAT-02 | Liste des cours publiés, filtres domaine/niveau/format/accès/nouveautés ; carte « Bientôt » non cliquable | P0 | ✅ `/formations`, statuts `Publié/Brouillon/Bientôt/Archivé` |
| CAT-03 | Recherche plein texte | P1 | 🟡 Recherche catalogue ; pas d'index plein texte multi-entités (§11) |
| CAT-04 | Fiche cours : objectifs, prérequis, programme avec badges Aperçu/Premium, avis, 3 options d'accès, JSON-LD `Course` | P0 | ✅ |
| CAT-05 | URLs SEO `/cours/[slug]` canonique, `/formations` ; `/formation` → 308 | P0 | ✅ `proxy.ts` (`permanentRedirect`) |

### 6.3 Apprentissage

| ID | Exigence | Priorité | Statut |
| --- | --- | --- | --- |
| LRN-01 | Lecteur vidéo (upload Convex `_storage` ou URL) | P0 | 🟡 Progressif, pas de HLS adaptatif (§11) |
| LRN-02 | Leçon texte : titres, code coloré + « Copier », encadré « À retenir », surligneur | P0 | ✅ `LessonBlocksRenderer`, `shiki`, blocs structurés |
| LRN-03 | Programme latéral : terminé / en cours / verrouillé | P0 | ✅ |
| LRN-04 | Reprise vidéo à la position, reprise du cours | P0 | ✅ `progress.videoPositionSeconds`, `enrollments.lastLessonId` (payants uniquement, BR-13) |
| LRN-05 | « Marquer comme terminée » + leçon suivante | P0 | ✅ |
| LRN-06 | Onglet Ressources : PDF/ZIP/code si droit payant | P0 | ✅ `lessons.resources` (`_storage`) |
| LRN-07 | Questions sur une leçon, réponse de l'équipe notifiée | P1 | ✅ `lessonQuestions` |
| LRN-08 | Avis 1–5 étoiles après progression, modéré | P1 | ✅ `reviews` |
| LRN-09 | Favoris | P1 | ✅ `courseFavorites` |
| LRN-10 | Exercices pratiques : énoncé, indice, correction, « fait » | P1 | ✅ Voir aussi LAB-* |

### 6.4 Quiz

| ID | Exigence | Priorité | Statut |
| --- | --- | --- | --- |
| QZ-01 | Quiz de chapitre (choix unique/multiple/vrai-faux, code dans les énoncés) | P0 | ✅ `quizzes` + `questions` |
| QZ-02 | Validation question par question, correction expliquée après réponse | P0 | ✅ Score serveur (`quizAttempts`) ; la correction n'est pas dans le HTML initial |
| QZ-03 | Score final, réussi/échoué, XP, nouvelle tentative | P0 | ✅ |
| QZ-04 | Test final chronométré (`isFinalTest`, `durationSeconds`) | P1 | ✅ |
| QZ-05 | Historique des tentatives | P0 | ✅ `/mes-quiz` |
| QZ-06 | Clavier (A–D, Entrée), jamais la couleur seule | P0 | 🟡 À retester en accessibilité |

### 6.5 Pratique, IDE, projets et portfolio *(nouveau — déjà codé)*

| ID | Exigence | Priorité | Statut / implémentation |
| --- | --- | --- | --- |
| LAB-01 | Exercices guidés HTML/CSS/JS/TS/DOM/React/Next.js avec tests automatisés, checkpoints `scrimSteps` + audio, indices, solution commentée | P0 | ✅ `codingExercises`, `/pratique/[slug]`, `/pratique/sandbox/[template]`, Monaco + Sandpack/CodeSandbox |
| LAB-02 | Défis algorithmiques chronométrés, XP | P1 | ✅ `codingChallenges` |
| LAB-03 | IDE « Fil Rouge » par cours : workspace multi-fichiers persistant (≤ 20 fichiers, 48 Ko/fichier), mode split/plein écran, aperçu live, règle « zéro écrasement » avec snapshots | P0 | ✅ `courseWorkspaces`, `CourseProjectIde`, `useCourseWorkspace` |
| LAB-04 | Sandbox d'exécution isolée (jamais dans Convex) + certification Rouge/Vert admin | P0 | ✅ `/api/sandbox/execute` (`worker_threads` + `vm`, env vide, timeouts stricts, iframe `sandbox` + CSP) & `/api/admin/lab-certify` |
| LAB-05 | Projets guidés (5 projets de référence) publiables vers le portfolio | P1 | ✅ `projects` + `projectSubmissions`, `/projets` |
| LAB-06 | Portfolio étudiant : bio, liens GitHub/LinkedIn, compétences, formations | P1 | ✅ `studentPortfolios`, `/portfolio` |
| LAB-07 | Soumissions persistées (brouillons + résultats vérifiés) | P1 | ✅ `exerciseSubmissions` |

### 6.6 Intelligence artificielle pédagogique *(nouveau — déjà codé)*

| ID | Exigence | Priorité | Statut / implémentation |
| --- | --- | --- | --- |
| IA-01 | Tuteur contextualisé au cours/leçon, modes `explain/simplify/example/exercise/socratic` | P1 | ✅ `aiTutor`, `/tuteur-ia`, accès vérifié avant contexte (BR-IA-03) |
| IA-02 | Conversations privées, préférences (ton, niveau d'indice), archivage, quotas | P1 | ✅ `aiConversations`, `aiMessages`, `aiPreferences`, `aiUsageQuotas` |
| IA-03 | Assistant code dans l'IDE (expliquer erreur/code, indices 1–3 sans donner la solution) | P1 | ✅ `aiCodeAssistant`, onglet Code IA de Monaco |
| IA-04 | **Parcours d'apprentissage adaptatif** : étapes ordonnées (cours, leçon, quiz, exercice, projet) `todo/in_progress/done`, motifs et priorités | P1 | ✅ `aiLearningPaths`, `/parcours-ia` |
| IA-05 | Recommandations priorisées respectant les droits | P1 | ✅ `aiRecommendations` |
| IA-06 | Analyse étudiant : acquis, difficultés, leçons non comprises, risque de décrochage | P2 | ✅ `aiStudentAnalyses` |
| IA-07 | Génération de quiz IA avec **validation humaine obligatoire** | P1 | ✅ `aiQuizDrafts` (`pending_review` → publication bloquée sinon), `/admin/gestion?tab=quiz` |
| IA-08 | Quotas journaliers par palier free/premium/staff | P0 | ✅ `aiUsageQuotas`, `lib/core/ai-quota.ts` |

> Modèle IA : passerelle `lib/server/ai-gateway.ts` (Gemini via Interactions API, repli Groq si clé configurée). Les noms de modèles exacts vivent dans le code, pas dans ce PRD — `docs/CONVEX_ARCHITECTURE.md` est partiellement daté sur ce point.

### 6.7 Espace apprenant et gamification

| ID | Exigence | Priorité | Statut |
| --- | --- | --- | --- |
| STU-01 | Tableau de bord : reprendre, stats, bandeau abonnement | P0 | ✅ |
| STU-02 | Mes cours : en cours, terminés, achetés, favoris | P0 | ✅ |
| STU-03 | XP par événement (BR-07), total affiché, badges/achievements | P1 | ✅ `xpTransactions`, `badges`, `achievements` |
| STU-04 | Classement par cours / semaine / global | P1 | ✅ `/classement` |
| STU-05 | Page abonnement : statut, dates, renouvellement, achats à vie, reçus PDF | P0 | ✅ `/abonnement`, reçus `jspdf` |
| STU-09 | Série de jours consécutifs (heure de Dakar) | P1 | ✅ `streakDays` |
| STU-06 | Boutique d'articles contre XP | P2 | ⬜ Buy XP shop hors périmètre V1 |
| STU-07 | Certificat de réussite PDF vérifiable | P2→**fait** | ✅ `certificates`, `/certificats`, `/verifier/[certId]`, hash de vérification |
| STU-08 | Parcours métier (suite ordonnée de cours) | P2 | 🟡 Remplacé fonctionnellement par IA-04 (parcours adaptatif) ; parcours métier fixe = ⬜ |

### 6.8 Paiement et abonnements

| ID | Exigence | Priorité | Statut / implémentation |
| --- | --- | --- | --- |
| PAY-01 | Page Premium : Gratuit + Premium, comparatif, FAQ | P0 | ✅ `/premium` (canonique SEO → `/abonnement`) |
| PAY-11 | Section tarifs Renforcement : 3 offres, sans offre gratuite (BR-11) | P0 | ✅ `displayOn = reinforcement` |
| PAY-02 | Tunnel : offre, Wave / Orange Money / PayDunya / carte, redirection prestataire | P0 | ✅ + **WhatsApp manuel** (preuve envoyée, validation admin auditée) |
| PAY-03 | « Confirmation en cours » jusqu'au statut serveur | P0 | ✅ |
| PAY-04 | Webhook signé, idempotent, droits en une mutation | P0 | ✅ `convex/http.ts` (`/webhooks/paydunya|wave|orange-money|visa`) → `confirmVerifiedPaymentInternal` ; signature invalide → 401 ; payload brut stocké (`rawWebhookPayload`) |
| PAY-05 | Rapprochement des paiements en attente | P0 | ✅ Cron Convex toutes les 15 min (`convex/crons.ts` → `reconcilePendingPayments`) re-vérifiant PayDunya/Wave côté serveur ; OM/Visa restent webhook-dépendants |
| PAY-06 | Achat à vie d'un cours | P0 | ✅ scope `course` |
| PAY-07 | Cycle J‑3 / grâce / expiration | P0 | ✅ Cron Convex quotidien |
| PAY-08 | Reçu PDF par paiement réussi | P1 | ✅ `jspdf` |
| PAY-09 | Mode sandbox si clés absentes (équivalent `FakePaymentProvider`) | P0 | ✅ `ALLOW_DEMO_PAYMENT_SIMULATION` |
| PAY-10 | Codes promo | P2 | ⬜ |

Critères PAY-04 : un même webhook rejoué ne crée qu'un droit ; montant vérifié côté serveur.

### 6.9 Notifications et e-mails

| ID | Déclencheur | Canal | Priorité | Statut |
| --- | --- | --- | --- | --- |
| NTF-01 | Bienvenue + vérification e-mail | E-mail (Brevo) | P0 | ✅ Envoi câblé (`convex/lib/brevo.ts`, `sendWelcome`) |
| NTF-02 | Paiement confirmé (reçu) / certificat émis | E-mail (Brevo) + PDF | P0 | ✅ `sendPaymentConfirmed`, `sendCertificateIssued` + reçu PDF in-app |
| NTF-03 | Abonnement J‑3, échéance, fin de grâce | E-mail (Brevo) + in-app (`notifications`) | P0 | ✅ `sendSubscriptionReminder`, `sendSubscriptionStatus` + in-app |
| NTF-04 | Réponse à une question / formulaire de contact | E-mail + in-app | P1 | ✅ Contact (confirmation + notif admin Brevo) ; réponse leçon in-app (e-mail 🟡) |
| NTF-05 | Newsletter (accueil + désinscription) & conseil de la semaine | E-mail (Brevo) | P2 | 🟡 Accueil abonné + `/newsletter/desinscription` ✅ ; campagnes périodiques ⬜ |

### 6.10 Back-office admin (Admin Studio)

| ID | Exigence | Priorité | Statut |
| --- | --- | --- | --- |
| ADM-01 | Accès `Admin`/`SuperAdmin` (layout + chaque action serveur) | P0 | ✅ RBAC Convex (`roles`, `convex/lib/rbac.ts`) |
| ADM-02 | Indicateurs : inscrits, Premium actifs (dont grâce), revenus, expirations J‑3 | P0 | ✅ `/admin` |
| ADM-03 | CRUD cours : infos, prix à vie, statuts, checklist publication | P0 | ✅ Studio cours (`CourseQuickDrawer`, `course-health`) |
| ADM-04 | Éditeur de structure : chapitres/leçons réordonnables, `previewRank`, XP | P0 | ✅ `CourseStructureSidebar`, `LessonEditorPanel` |
| ADM-05 | Upload vidéo/PDF vers Convex `_storage` (+ métadonnées `storedFiles`) | P0 | ✅ |
| ADM-06 | Éditeur de leçon texte (blocs de code, encadrés, images + recadrage manuel) | P0 | ✅ `LessonContentEditor`, `ManualImageCropModal` |
| ADM-07 | Banque de questions/quiz + file de validation des quiz IA + flashcards IA | P0 | ✅ (BR-IA-04), `/api/admin/ai-flashcards` |
| ADM-08 | Arbre domaines/technologies, tags, offres & tarifs synchronisés | P0 | ✅ `categories`, `plans` (sync Convex) |
| ADM-09 | Apprenants : recherche, statut d'accès, prolonger/accorder un accès | P0 | ✅ `LearnersPanel` |
| ADM-10 | Paiements : filtres, revérifier, rembourser, valider le manuel WhatsApp, export CSV sécurisé | P0 | ✅ |
| ADM-11 | Modération avis, questions, communauté | P1 | ✅ `ModerationPanel`, `CommunityPanel` |
| ADM-12 | Journal d'audit des actions admin sensibles | P0 | ✅ `auditLogs` |
| ADM-13 | **Import de cours depuis PDF** (+ génération auto d'exercices) | P1 | ✅ `PdfCourseImportModal`, `/admin/import-pdf`, `/api/admin/import-pdf` (`unpdf`) |
| ADM-14 | **Panneau SEO dynamique** (méta par page/cours/article, aperçu SERP) | P1 | ✅ `SeoPanel`, `seoSettings` |
| ADM-15 | **Studio Blog IA temps réel** (streaming SSE, ghost-text `Tab`, aperçu en direct) | P1 | ✅ `blogPosts`, `/admin/blog/studio`, `/api/admin/ai-blog`, `BlogAuthoringStudio` |
| ADM-16 | **Unified Scrimba Studio** (labs plein écran, audio par étape, certification Rouge/Vert, génération IA/JSON) | P1 | ✅ `/admin/pratique`, `/api/admin/lab-audio`, `/api/admin/lab-certify`, `/api/admin/ai-lab` |

### 6.11 Site public

| ID | Exigence | Priorité | Statut |
| --- | --- | --- | --- |
| WEB-01 | Accueil : promesse, domaines, cours à la une, tarifs dynamiques, CTA | P0 | ✅ `HomeLanding` |
| WEB-02 | Blog de tutoriels filtrable, article avec code + cours associé | P1 | ✅ `/blog`, `/blog/[slug]` |
| WEB-03 | À propos, contact (+ `contactMessages` + e-mails Brevo), CGU, confidentialité | P0 | ✅ |
| WEB-04 | Mobile 390 px partout, mode clair/sombre (`next-themes`) & PWA installable | P0 | ✅ Sidebars refondues, `ThemeToggle`, `PwaInstallPrompt`, `public/sw.js` |
| WEB-05 | Newsletter (collecte `newsletterSubscribers`, bienvenue Brevo & désinscription) | P1 | 🟡 Collecte, e-mail de bienvenue & `/newsletter/desinscription` ✅ ; campagnes périodiques ⬜ |
| COM-01 | Communauté : discussions catégorisées, réponses, upvotes, statuts | P2→**fait** | ✅ `discussions`, `discussionReplies`, `/communaute` |

### 6.12 Renforcement universitaire (UNCHK)

| ID | Exigence | Priorité | Statut |
| --- | --- | --- | --- |
| REN-01 | Profil académique : université, filière, niveau L1–L3, semestre S1–S5 (S6 hors V1) | P0 | ✅ `users.academic` + tables `universities/filieres/semesters` |
| REN-02 | Rappel de mise à jour de semestre | P1 | 🟡 Dates configurables admin à confirmer |
| REN-03 | « Mon semestre » : UE du semestre de l'étudiant + progression | P0 | ✅ `/renforcement/mon-semestre` |
| REN-04 | Changer/consulter un autre semestre sans modifier le profil | P1 | 🟡 |
| REN-05 | Page UE : onglets Cours, Ressources, Quiz, Prépa examen, Séances live | P0 | ✅ `/renforcement/ue/[code]` (+ `/prepa`) |
| REN-06 | Contenus par UE : résumé, guide PDF, explications avec code, quiz | P0 | ✅ via moteur de cours |
| REN-07 | Examen blanc chronométré, corrigé à la fin, points faibles par chapitre | P0 | ✅ `weakChapters` sur `quizAttempts` |
| REN-08 | Questions probables + réponse modèle à dévoiler, « je sais / à revoir » | P0 | ✅ `probableQuestions`, `knownQuestionKeys/reviewQuestionKeys` |
| REN-09 | Flashcards de révision | P1 | ✅ `flashcards` |
| REN-10 | Check-list « prêt pour l'examen » par UE | P1 | ✅ `prepaChecklistKeys` |
| REN-11 | Séances live Google Meet, génération auto du lien, replay, rappel e-mail | P1 | ✅ `liveSessions` + Google Calendar API (`/api/admin/google-calendar`) ; rappel e-mail 🟡 |
| REN-12 | Bloc « Mon semestre » au tableau de bord | P0 | ✅ |
| REN-13 | Admin : référentiel universités/filières/semestres/UE (IDA S1–S5 au lancement) | P0 | ✅ Tables dédiées + `catalogEntities` |
| REN-14 | Admin : contenu de renforcement via l'éditeur de cours | P0 | ✅ |
| REN-15 | Admin : planifier les séances live, ajouter le replay | P1 | ✅ |
| REN-16 | Mention « Learnity est indépendant de l'UNCHK », contenus 100 % originaux | P0 | ✅ |
| REN-17 | Sans droit `reinforcement`, tout contenu mène aux tarifs de `/renforcement` | P0 | ✅ BR-02 |

Critères REN-03 : un étudiant L3·S5 ne voit que les UE de S5 de sa filière ; une UE sans contenu publié n'apparaît pas (ou « Bientôt » si annoncée).
Critères REN-07 : correction et score envoyés uniquement à la soumission ; temps contrôlé côté serveur.

## 7. Modèle de données (Convex — résumé)

Source normative : `convex/schema.ts` (**56 tables**, validation `v.*`, index explicites). Groupes :

| Groupe | Tables |
| --- | --- |
| Noyau LMS & RBAC | `users`, `roles`, `categories`, `courses`, `chapters`, `lessons`, `enrollments`, `progress`, `quizzes`, `questions`, `quizAttempts`, `subscriptions`, `payments`, `reviews`, `notifications`, `lessonQuestions`, `courseFavorites`, `userLearningState` |
| Offres & exploitation | `plans`, `auditLogs`, `storedFiles`, `newsletterSubscribers`, `contactMessages` |
| Renforcement UNCHK | `universities`, `filieres`, `semesters`, `ues`, `matieres`, `probableQuestions`, `flashcards`, `liveSessions` (+ miroir `catalogEntities`) |
| Pratique & portfolio | `codingExercises`, `codingChallenges`, `exerciseSubmissions`, `projects`, `projectSubmissions`, `studentPortfolios`, `courseWorkspaces` |
| IA | `aiPreferences`, `aiConversations`, `aiMessages`, `aiLearningPaths`, `aiQuizDrafts`, `aiRecommendations`, `aiStudentAnalyses`, `aiUsageQuotas` |
| Gamification & social | `xpTransactions`, `badges`, `achievements`, `certificates`, `discussions`, `discussionReplies` |
| Éditorial, SEO, catalogue | `blogPosts`, `seoSettings`, `courseCatalog` |
| Auth | Tables du composant `@convex-dev/better-auth` (gérées par la bibliothèque, hors `schema.ts`) |

## 8. Exigences non fonctionnelles

| ID | Exigence | Statut |
| --- | --- | --- |
| NFR-01 | LCP < 2,5 s en 4G mobile milieu de gamme ; < 200 Ko JS accueil | 🟡 À mesurer |
| NFR-02 | Vidéo adaptative, images optimisées, catalogue revalidé | 🟡 Images/SEO OK ; HLS manquant (§11) |
| NFR-03 | WCAG 2.1 AA (clavier, libellés, sous-titres) | 🟡 Audit à mener (QZ-06) |
| NFR-04 | Sécurité : sessions httpOnly Better Auth, rate-limit, CSP, secrets serveur, webhooks signés | ✅ Webhooks/origines vérifiées ; rate-limit distribué 🟡 |
| NFR-05 | Données personnelles : consentement, export, suppression ; loi sénégalaise 2008-12 (CDP) | 🟡 Suppression codée ; export à confirmer |
| NFR-06 | Sauvegarde quotidienne, Sentry, alerte paiement en attente > 1 h | ⬜ Observabilité à brancher (§11) |
| NFR-07 | SEO : métadonnées, sitemap, JSON-LD, URLs françaises | ✅ |
| NFR-08 | Interface en français, textes centralisés (i18n future) | ✅ FR |
| NFR-09 | TypeScript strict, CI verte, tests `core` (accès, abonnements, XP, webhooks) | 🟡 Tests unitaires existants ; pas d'E2E (§11) |

## 9. Hors périmètre

Formateurs externes et partage de revenus (V2/V3 — mais le rôle `Instructor` et `ownerId` existent déjà en code), application mobile native, boutique XP, connexion par téléphone (OTP), codes promo, forum public au-delà de la communauté intégrée. *(Certificats, communauté, blog et parcours IA, classés P2/hors périmètre en v1.4, sont désormais **dans** le périmètre car déjà livrés.)*

## 10. Décisions d'architecture (ce qui a changé depuis la v1.4)

| Décision v1.4 | Décision v2.0 (code réel) |
| --- | --- |
| Base + auth : « Better Auth + Drizzle sur Neon » (29/11/2026) | **Convex comme base de données réactive + Better Auth via `@convex-dev/better-auth`** — pas de Drizzle, pas de Neon, pas de Postgres applicatif |
| Vidéo via `VideoProvider` (Fake/Bunny/Mux) | Fichiers en Convex `_storage` ou URL externe ; pas de transcodage HLS à ce jour |
| Paiement : agrégateur à choisir, `FakePaymentProvider` en dev | PayDunya/Wave/Orange Money/Visa par webhooks signés dans `convex/http.ts`, mode sandbox sans clés, + validation manuelle WhatsApp |
| E-mails : fournisseur à choisir | **Brevo** (`convex/lib/brevo.ts`) pour vérification et reset |
| IA : absente du PRD v1.4 | Écosystème IA complet (§6.6) : tuteur, assistant code, parcours adaptatif, recommandations, analyse, quiz générés avec validation humaine |
| Pratique : exercices simples (LRN-10, P1) | Labo de code complet (§6.5) : Monaco, sandbox isolée, IDE Fil Rouge, défis, projets, portfolio |
| Certificats / communauté / blog : P2 | Livrés (§6.7, §6.11) |

## 11. Écarts constatés entre le code et la cible production (à résorber)

Vérifiés le 30/12/2026 dans le dépôt — ce sont les vrais chantiers restants, par ordre de priorité :

1. **AUTH-02 non appliquée** : `requireEmailVerification: false`, `sendOnSignUp: false` dans `convex/lib/auth/server.ts`. Trancher : activer la vérification à l'inscription et bloquer le paiement aux comptes non vérifiés, ou assumer le choix actuel dans le PRD.
2. **Checkout hébergé dans l'UI `/paiement`** : les webhooks signés (`convex/http.ts`), `initiateCheckout` et le cron de rapprochement 15 min (`reconcilePendingPayments`) existent côté serveur, mais l'écran `/paiement` reste sur le flux WhatsApp manuel et le mode sandbox tant que les clés marchands de production ne sont pas branchées.
3. **Vidéo non adaptative** : pas de HLS/DASH ni d'URLs signées courtes (BR-03) ; téléchargement progressif seulement. Décider Bunny/Mux/Cloudflare Stream et brancher derrière le contrôle d'accès.
4. **Documentation backend historique** : `docs/CONVEX_ARCHITECTURE.md` annonce encore 29 tables et un modèle IA provisoire (`gemini-4-hydrogen`), alors que `README.md` et ce PRD sont alignés sur les **56 tables** et `gemini-3.5-flash-lite`. Mettre à jour ou archiver `docs/CONVEX_ARCHITECTURE.md`.
5. **E-mails complémentaires** : Brevo couvre désormais 8 flux transactionnels (bienvenue, vérification, reset, paiement, certificats, rappels/statuts abonnement, accueil newsletter + désinscription, contact). Restent à brancher : les campagnes newsletter périodiques (NTF-05/WEB-05), les rappels avant séances live (REN-11) et la notif e-mail de réponse à une question de leçon (NTF-04).
6. **Observabilité & sécurité continue** : pas de Sentry ni d'alerte « paiement en attente > 1 h » (NFR-06) ; rate-limit distribué à compléter (NFR-04).
7. **Tests E2E & accessibilité** : 17 suites unitaires présentes dans `lib/core/`, mais pas encore de tests E2E Playwright du parcours inscription → paiement → leçon → IDE → certificat (NFR-09) ni d'audit WCAG 2.1 AA complet (QZ-06/NFR-03).
8. **Repli legacy** : quelques routes Next conservent un fallback vers le store local (`lib/server/store.ts`) ; toute nouvelle fonctionnalité doit viser Convex uniquement.

## 12. Indicateurs de succès

À mesurer dès le lancement (PostHog + base Convex) ; cibles fixées après la bêta. Nouveaux indicateurs IA/pratique ajoutés :

| Indicateur | Définition |
| --- | --- |
| Activation | % d'inscrits terminant ≥ 1 leçon dans les 7 jours |
| Conversion Premium | % de gratuits qui paient dans les 30 jours |
| Réussite paiement | % de paiements initiés confirmés |
| Renouvellement | % d'abonnements renouvelés avant la fin de la grâce |
| Engagement | Leçons terminées et quiz réussis par apprenant actif/semaine |
| Pratique | Exercices/défis/projets terminés par apprenant actif/semaine |
| IA | Requêtes tuteur/parcours par apprenant actif, taux de complétion des étapes de parcours |
| Risque | % d'analyses `aiStudentAnalyses` à risque `high` ayant repris sous 7 jours |

## 13. Jalons (réalignés sur l'existant)

Les sprints 0–6 de la v1.4 sont pour l'essentiel **déjà livrés en code** (catalogue, apprentissage, quiz/XP, renforcement, paiement, admin). Restent à planifier explicitement :

| Jalon | Livrable | Exigences |
| --- | --- | --- |
| A — Conformité auth/vidéo | Trancher AUTH-02 ; brancher la vidéo adaptative + URLs signées | AUTH-02, BR-03, LRN-01 |
| B — Fiabilité prod & paiements | Brancher le checkout hébergé dans `/paiement` + clés prod ; rappels live & campagnes newsletter ; Sentry + alertes ; CI complète | PAY-02..05, REN-11, NFR-04/06/09 |
| C — Qualité | E2E Playwright du parcours complet ; audit WCAG (QZ-06) ; mesure LCP/budget JS | NFR-01/03/09 |
| D — Documentation | Synchroniser ou archiver `docs/CONVEX_ARCHITECTURE.md` (56 tables, modèles IA réels) | §11.4 |
| E — Bêta & lancement | Bêta fermée (promotion UNCHK), validation d'un vrai paiement Wave/OM/PayDunya de bout en bout, lancement public | PAY-02..05 |

**Définition de « terminé »** : code relu, tests verts, critères d'acceptation vérifiés, écrans conformes desktop + mobile, pas de régression d'accessibilité, et — nouveauté v2 — toute fonctionnalité nouvelle passe par **Convex + Better Auth** (plus de repli store local).

## 14. Questions ouvertes

- AUTH-02 : vérification e-mail obligatoire avant paiement, oui ou non ? (§11.1)
- Hébergeur vidéo définitif (Bunny Stream, Mux, Cloudflare Stream) et stratégie anti-téléchargement.
- Liste des UE IDA S1–S5 (saisie admin) et liste des premiers cours web/mobile au lancement.
- Clés marchands de production PayDunya/Wave/Orange Money + jeu de tests sandbox réel avant lancement.
- Modèle IA par défaut facturé en production (le dépôt utilise une passerelle Gemini + repli Groq ; noms à figer dans le code uniquement).
- Textes juridiques (CGU, confidentialité) à faire relire — conformité CDP 2008-12.
- Grille de prix des achats à vie par cours.
