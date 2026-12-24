<div align="center">
  <img src="public/assets/aistudio/learnity-symbole-orange_bec329c0.png" alt="Learnity" width="84" height="84" />
  <h1>Learnity LMS</h1>
  <p><strong>Le déclic qui lance ta carrière tech.</strong></p>
  <p>
    Plateforme d'apprentissage en ligne (LMS) en français dédiée aux formations tech (Web, Mobile, IA, Design, E-commerce)
    et au renforcement universitaire <strong>UNCHK</strong> (Sénégal / UEMOA).
  </p>

  <p>
    <img src="https://img.shields.io/badge/Next.js-16-141413?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16" />
    <img src="https://img.shields.io/badge/React-19.2-141413?style=flat-square&logo=react&logoColor=61DAFB" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5.9-141413?style=flat-square&logo=typescript&logoColor=3178C6" alt="TypeScript 5.9" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-v4-141413?style=flat-square&logo=tailwindcss&logoColor=06B6D4" alt="Tailwind CSS v4" />
    <img src="https://img.shields.io/badge/Convex-1.52-FF5218?style=flat-square" alt="Convex 1.52" />
    <img src="https://img.shields.io/badge/Better_Auth-1.7-141413?style=flat-square" alt="Better Auth" />
    <img src="https://img.shields.io/badge/AI-Gemini_%2B_Groq-FCE068?style=flat-square" alt="Gemini + Groq" />
  </p>

  <p>
    <a href="#1-présentation--historique-du-projet">Présentation & Historique</a> •
    <a href="#2-architecture-système">Architecture</a> •
    <a href="#3-design-system--identité-visuelle">Design System</a> •
    <a href="#4-fonctionnalités-intégrées">Fonctionnalités</a> •
    <a href="#5-modèle-de-données-convex-56-tables">Base de données</a> •
    <a href="#6-ce-qui-manque--limites-actuelles">Limites</a> •
    <a href="#7-futures-améliorations--feuille-de-route">Roadmap</a> •
    <a href="#8-installation--lancement">Installation</a>
  </p>
</div>

---

## 1. Présentation & Historique du projet

**Learnity** est né comme un prototype Google AI Studio puis a évolué en une plateforme LMS full-stack complète orientée **pratique**, **autonomie** et **contextualisation académique sénégalaise / UEMOA** (tarifs en FCFA, paiements Wave / Orange Money / PayDunya / Visa / WhatsApp manuel, et parcours de renforcement universitaire UNCHK L1–L3 / S1–S5).

### Frise chronologique des évolutions réalisées

```mermaid
flowchart LR
  P0["Phase 0\nPrototype AI Studio\n& Configuration TS"] --> P1["Phase 1\nNoyau LMS, RBAC,\nFreemium & Paiements"]
  P1 --> SEC["Durcissement Sécurité\nscrypt, HMAC, CSRF,\nAnti-escalade & OAuth"]
  SEC --> MIG["Migration Convex\nBetter Auth & Storage\n(vidéos/ressources)"]
  MIG --> P2["Phase 2\nLabo Code Monaco,\nSandbox & Portfolio"]
  P2 --> P3["Phase 3\nÉcosystème IA (7 modules)\nGemini + Failover Groq"]
  P3 --> P4["Phase 4\nGamification, Certificats,\nCommunauté & Blog"]
  P4 --> IDE["Évolutions récentes\nIDE Fil Rouge, Import PDF,\nAdmin Studio & Vercel"]
```

| Étape | Jalons majeurs réalisés (synthèse de l'historique Git) |
| --- | --- |
| **Phase 0 — Socle** | Import de la maquette V1 (`public/assets/aistudio/`), configuration Next.js 16, alias TypeScript, ESLint, Tailwind CSS v4. |
| **Phase 1 — Noyau LMS** | Catalogue formations & renforcement UNCHK, chapitres/leçons vidéo & texte, inscriptions, progression atomique, quiz scorés côté serveur, abonnements & paiements FCFA. |
| **Sécurité** | Audit & correction de 7 vulnérabilités (voir [walkthrough.md](./walkthrough.md)) : hash `scrypt` + `timingSafeEqual`, cookies signés HMAC-SHA256, contrôle `Origin`/`Host`, RBAC strict, protection CSV, validation `state` OAuth, échappement JSON-LD. |
| **Convex & Auth** | Migration des fichiers vers Convex `_storage`, intégration `better-auth` + `@convex-dev/better-auth`, cron quotidien de facturation (`convex/crons.ts`). |
| **Phase 2 — Pratique** | IDE interactif `@monaco-editor/react`, sandbox Node isolée (`worker_threads` + `vm`) + iframe CSP, défis algorithmiques, 5 projets guidés et portfolio étudiant. |
| **Phase 3 — IA** | Tuteur IA contextualisé, fils privés & quotas journaliers, parcours adaptatif, assistant code dans Monaco, générateur de quiz IA **avec validation humaine obligatoire**, recommandations et détection du risque de décrochage. |
| **Phase 4 — Engagement** | Système XP, niveaux, séries (streaks), badges & achievements, classement, certificats vérifiables (`/verifier/[certId]`) + génération PDF (`jspdf`), communauté (discussions/réponses/upvotes), blog éditorial administrable. |
| **Évolutions récentes** | **IDE Fil Rouge** (`CourseProjectIde` + table `courseWorkspaces` multi-fichiers), import de cours depuis PDF (`PdfCourseImportModal`), refonte **Admin Studio** (`AdminShell`, `CourseQuickDrawer`, `CategoriesPanel`, `BlogPanel`, `CommunityPanel`, `LearnersPanel`, `ModerationPanel`, `SeoPanel`), **SEO Dynamique complet** (`sitemap.ts`, `robots.ts`, `manifest.ts`, `opengraph-image.tsx`, JSON-LD SSR, `seoSettings` + `public/favicon.svg`), lien de déploiement Vercel. |

---

## 2. Architecture système

Learnity repose sur une architecture **double mode** permettant à la fois :
- **Mode Production / Temps réel (Convex configuré)** : `ConvexAppProvider` fournit des données réactives en direct via `convex/` (56 tables dans `convex/schema.ts`, + tables du composant Better Auth) + authentification **Better Auth**.
- **Mode Démo local (Convex non configuré)** : repli automatique vers `AppProvider` et un store JSON côté serveur (`lib/server/store.ts`) avec cookies signés HMAC.

```mermaid
flowchart TB
  subgraph Client["Navigateur (Next.js App Router + React 19)"]
    UI["Pages Publiques / LearnerShell / AdminShell"]
    Monaco["IDE Monaco + PracticeStudio\n+ CourseProjectIde (Fil Rouge)"]
    Iframe["Aperçu Live Server isolé\n<iframe sandbox='allow-scripts'>"]
  end

  subgraph NextServer["Serveur Next.js 16 (API Routes)"]
    AuthAPI["/api/better-auth/[...all]\n/api/auth & /api/auth/google/*"]
    SandboxAPI["/api/sandbox/execute\nworker_threads + vm (48 Ko, 750ms)"]
    AiAPI["/api/ai/* & /api/admin/ai-quiz\nai-gateway.ts (failover)"]
    PayAPI["/api/payments/*\n& /api/payments/webhook/[provider]"]
    ImportAPI["/api/admin/import-pdf\n/api/admin/payments/export"]
  end

  subgraph Convex["Backend Convex (56 tables + Crons + Storage)"]
    DB[("Base de données réactive\n56 tables · validation v.* & index")]
    Storage[("Convex File Storage\nVidéos & Ressources PDF/ZIP")]
    Cron["crons.daily (07:00 UTC)\nCycle de vie abonnements"]
    BetterAuth["@convex-dev/better-auth"]
  end

  subgraph External["Services externes (optionnels)"]
    Gemini["Google Gemini\ngemini-3.5-flash-lite"]
    Groq["Groq API\n(Failover IA)"]
    Providers["Wave / Orange Money /\nPayDunya / Visa / WhatsApp"]
    OAuth["Google OAuth 2.0"]
  end

  UI --> NextServer
  UI <--> DB
  Monaco --> SandboxAPI
  Monaco --> Iframe
  AuthAPI --> BetterAuth
  AuthAPI --> OAuth
  AiAPI --> Gemini
  Gemini -.->|failover| Groq
  PayAPI --> Providers
  NextServer <--> DB
  Storage --> UI
  Cron --> DB
```

### Stack technique

| Couche | Technologies utilisées |
| --- | --- |
| **Framework & UI** | Next.js `16` (App Router, Turbopack, `output: 'standalone'`), React `19.2`, TypeScript `5.9` |
| **Styles & Animation** | Tailwind CSS `v4` (`@tailwindcss/postcss`), `tw-animate-css`, `@tailwindcss/typography`, `motion` (`12.23`), `lucide-react` |
| **Composants UI** | `@base-ui/react`, `class-variance-authority`, `clsx`, `tailwind-merge`, `sonner` |
| **Backend & BDD** | Convex `1.52` (56 tables, fonctions réactives, crons, `_storage`) |
| **Authentification** | `better-auth` `1.7` + `@convex-dev/better-auth` `0.13` + Google OAuth + fallback `scrypt`/HMAC |
| **Éditeur & Code** | `@monaco-editor/react` `4.7`, `shiki` `4.6` (coloration syntaxique) |
| **IA Pédagogique** | `@google/genai` `2.4` (`gemini-3.5-flash-lite`) + failover Groq (`lib/server/ai-gateway.ts`) |
| **Export & Documents** | `jspdf` `4.2` (reçus & certificats PDF), importeur de cours PDF (`lib/server/pdf-course-importer.ts`) |
| **Tests** | `node:test` via `tsx` (`lib/core/*.test.ts`), `convex-test` |

### Arborescence synthétique du dépôt

```text
learnity-LMS/
├── app/                          # Routes App Router Next.js 16 (Pages + API)
│   ├── page.tsx                  # Accueil (HomeLanding) + generateMetadata dynamique
│   ├── robots.ts, sitemap.ts, manifest.ts, opengraph-image.tsx  # SEO technique & OG dynamiques
│   ├── formations/, cours/       # Catalogue public, fiche cours (+ OG & JSON-LD), lecteur leçon & IDE exercice
│   ├── renforcement/             # Espace universitaire UNCHK (UE, semestres, prépa examen)
│   ├── pratique/, projets/       # Labo de code, défis algorithmiques & projets guidés
│   ├── portfolio/, certificats/  # Portfolio étudiant & certificats PDF vérifiables
│   ├── tuteur-ia/, parcours-ia/  # Espace IA (tuteur contextualisé, parcours, analyse)
│   ├── tableau-de-bord/          # Hub apprenant (progression, XP, reprises)
│   ├── classement/, communaute/  # Leaderboard & forum d'entraide
│   ├── blog/, abonnement/, premium/, paiement/
│   ├── connexion/, inscription/, mot-de-passe/, profil/
│   ├── admin/                    # Back-office (Indicateurs, Formations, Studio Cours, Renforcement, Gestion)
│   └── api/                      # Routes serveur (Auth, AI, Sandbox, Payments, Admin, Resources, Videos)
├── components/
│   ├── admin/                    # Panels admin (Categories, Blog, Community, Learners, Moderation, SeoPanel, PDF import)
│   │   ├── formations/           # CourseCard, CourseQuickDrawer, course-health
│   │   └── studio/               # CourseStructureSidebar, LessonEditorPanel, CourseQuizzesTab, CourseSettingsTab
│   ├── seo/                      # JsonLd (injection sécurisée Schema.org SSR)
│   ├── ai/                       # AiTutorWorkspace, AiRichResponse
│   ├── auth/                     # AuthSplitView (server/client)
│   ├── course/                   # LessonBlocksRenderer
│   ├── home/                     # HomeLanding
│   ├── lab/                      # PracticeStudio, CoursePracticeStudio, CourseProjectIde, CheckpointTimeline
│   ├── layout/                   # Navbar, Footer, LearnerShell, AdminShell
│   ├── providers/                # ConvexClientProvider, ConvexAppProvider, AppProvider
│   ├── shared/                   # BrandLogo, CodeBlock, CourseArtwork, VideoPlayer, LessonCodeSandbox
│   └── ui/                       # Primitives UI (@base-ui/react + Tailwind v4)
├── convex/                       # Backend réactif Convex (56 tables + auth + seo + crons + actions + seed)
├── hooks/                        # use-course-workspace, use-highlighted-code, use-mobile
├── lib/
│   ├── core/                     # Logique métier pure & tests unitaires (RBAC, plans, paiements, IA, XP, workspace)
│   ├── seo/                      # Config SEO, builder Metadata, Schema.org JSON-LD & requêtes SSR Convex/fallback
│   ├── server/                   # Sandbox code, AI gateway, PDF importer, session, security, storage, store
│   ├── client/                   # Génération PDF reçus/certificats côté client
│   ├── convex/                   # Config & helpers SSR Convex
│   └── data/                     # Seeds catalogue & laboratoire
├── public/favicon.svg            # Favicon SVG officiel Learnity
├── public/assets/aistudio/       # Logos officiels Learnity (orange, encre, blanc, noir) & maquette V1 PDF
└── docs/                         # Documentation interne & specs IDE Fil Rouge
```

---

## 3. Design System & Identité visuelle

Learnity adopte une esthétique éditoriale **chaleureuse, lisible et orientée développeurs**, construite autour d'un fond crème papier, d'une encre noire profonde et d'accents orange vif et jaune surligneur.

### Palette de couleurs (tokens `app/globals.css`)

| Rôle | Token CSS | Mode Clair (`:root`) | Mode Sombre (`.dark`) | Usage principal |
| --- | --- | --- | --- | --- |
| **Fond global** | `--background` / `--color-cream` | `#FAF8F5` | `#141413` | Toile de fond principale, navbar, sidebars |
| **Surface / Carte** | `--card` | `#FFFFFF` | `#1E1D1B` | Cartes cours, panneaux éditeur, formulaires |
| **Encre principale** | `--foreground` / `--color-ink` | `#141413` | `#FAF8F5` | Titres, texte principal, boutons primaires |
| **Texte secondaire** | `--muted-foreground` | `#6E6B65` | `#A6A199` | Descriptions, métadonnées, labels discrets |
| **Accent / Marque** | `--ring` / `--chart-1` | `#FF5218` | `#FF5218` | Focus, états actifs, indicateurs XP, marque Learnity |
| **Fond accent doux** | `--accent` | `#FFEFE8` | `#382219` | Badges orange clair, survols destructifs doux |
| **Surligneur** | `--color-highlight` | `#FCE068` | `#FCE068` | Effet `.highlight-yellow`, cartes IA |
| **Succès** | `--chart-4` | `#1D9A56` | `#1D9A56` | Tests réussis, badges validés, paiements payés |
| **Bordure** | `--border` | `#E8E5DE` | `#2E2C29` | Séparateurs, contours de cartes |
| **Erreur** | `--destructive` | `#D9383A` | `#E5484D` | Alertes, validations échouées |

Aperçu visuel des variantes de cartes de cours (`accentVariant` dans le schéma) : `dark`, `orange`, `cream`, `yellow`, `peach`.

### Typographie

- **Sans-serif (`--font-sans`)** : `Plus Jakarta Sans` (graisses `400`, `500`, `600`, `700`, `800`) chargée via `next/font/google`.
- **Monospace (`--font-mono`)** : `JetBrains Mono` (graisses `400`, `500`, `600`, `700`) pour les blocs de code, l'éditeur Monaco, les références de paiement et les compteurs tabulaires (`.tabular-nums`).

### Identité & Logo adaptatif (`components/shared/BrandLogo.tsx`)

Les 4 déclinaisons officielles du symbole sont stockées dans `public/assets/aistudio/` (et le favicon vectoriel officiel dans `public/favicon.svg`) :
- **Favicon SVG** (`public/favicon.svg`) : icône principale du navigateur et du manifeste PWA (`app/layout.tsx`, `app/manifest.ts`).
- **Orange** (`learnity-symbole-orange_bec329c0.png`) : état scrollé & icône PNG 512×512.
- **Encre** (`learnity-symbole-encre_d6a72ff1.png`) : état initial clair.
- **Blanc** (`learnity-symbole-blanc_c5deaeab.png`) : thème sombre.
- **Noir** (`learnity-symbole-noir_e24863af.png`) : variante monochrome.

Dans la barre de navigation publique (`Navbar.tsx`), le logo effectue une **transition animée au scroll** (`motion/react` : `useScroll` + `useSpring` + `useTransform`) du symbole encre vers le symbole orange entre `12px` et `96px`.

### Utilitaires visuels & Layout Shells

```mermaid
flowchart TB
  subgraph Public["Layout Public"]
    N["Navbar sticky (scroll-aware)\nFormations · Renforcement UNCHK · Pratique · Blog · Premium"]
    H["HomeLanding / Catalogue / Blog / Info / Tarifs"]
    F["Footer complet + Newsletter"]
  end

  subgraph Learner["LearnerShell (sidebar rétractable persistée)"]
    LS1["Apprendre\nTableau de bord · Mes cours · Mes quiz · Tuteur IA · Parcours & Analyse"]
    LS2["Pratique & Carrière\nPratique & Code · Projets guidés · Portfolio · Certificats"]
    LS3["Communauté & Compte\nClassement · Communauté · Abonnement · Profil"]
  end

  subgraph Admin["AdminShell (sidebar rétractable + gate sécurité)"]
    AS1["Vue d'ensemble\nIndicateurs · Formations · Renforcement"]
    AS2["Catalogue & Contenu\nQuiz · Catégories · Offres & tarifs · Blog"]
    AS3["Suivi & Communauté\nApprenants · Paiements · Modération · Communauté"]
  end
```

Classes utilitaires notables (`app/globals.css`) :
- `.highlight-yellow` : surlignage éditorial façon marqueur sur les mots-clés.
- `.highlight-white` : pilule blanche de mise en valeur.
- `.studio-line-diff` & `.studio-gutter-diff` : surlignage orange des lignes modifiées dans Monaco (style Scrimba).
- `.tabular-nums` : alignement vertical des chiffres (XP, prix FCFA, compteurs).
- `.no-scrollbar` : défilement fluide sans barre native.

---

## 4. Fonctionnalités intégrées

### 4.1. Catalogue, Cours & Renforcement UNCHK
- Catalogue filtrable (`/formations`, `/formation`) par domaine, technologie, niveau (`Débutant`, `Intermédiaire`, `Avancé`), format (`Vidéo`, `Texte`) et accès (`free`, `freemium`, `premium`).
- Espace **Renforcement UNCHK** (`/renforcement`, `/renforcement/mon-semestre`, `/renforcement/ue/[code]`, `/renforcement/ue/[code]/prepa`) organisé par filière (ex. IDA), niveau (`L1`–`L3`), semestre (`S1`–`S5`) et UE avec prépa examen.
- Lecteur de leçon (`/cours/[slug]/lecons/[lessonId]`) avec blocs structurés (`LessonBlocksRenderer`), lecteur vidéo (`VideoPlayer`), coloration syntaxique (`shiki`), ressources téléchargeables (PDF/ZIP/Code) et suivi atomique de la progression.
- Avis étudiants modérables et SEO structuré (JSON-LD échappé).
- Sécurité du compte (`/profil`, onglet « Compte et sécurité ») : changement de mot de passe connecté via Better Auth `changePassword` (mot de passe actuel vérifié, autres sessions révoquées), réinitialisation par e-mail Brevo (lien 1 h), export JSON des données et suppression de compte.

### 4.2. Environnement de programmation interactif & « IDE Fil Rouge »

```mermaid
sequenceDiagram
  actor E as Étudiant
  participant IDE as CourseProjectIde (Monaco)
  participant LS as localStorage (sync instantané)
  participant API as /api/lab & Convex courseWorkspaces
  participant SB as /api/sandbox/execute
  participant IF as iframe sandbox (CSP strict)

  E->>IDE: Édite index.html / style.css / app.js
  IDE->>LS: Sauvegarde immédiate
  IDE->>API: Auto-save debouncé (800 ms) ou Ctrl+S
  E->>IDE: Exécuter / Lancer les tests
  IDE->>SB: POST code (max 48 Ko / fichier)
  SB->>SB: Transpilation TS → worker_threads → vm (750 ms)
  SB-->>IDE: Résultats tests + logs console
  IDE->>IF: Injection inline HTML/CSS/JS + navigation relative
```

- **Labo d'exercices & défis** (`/pratique`, `/pratique/[slug]`) avec Monaco Editor, tests automatisés (`js_eval`, `html_contains`, `css_contains`, `console_includes`), indices et solution commentée.
- **IDE Fil Rouge par cours** (`CourseProjectIde` + `useCourseWorkspace` + table `courseWorkspaces`) :
  - Dossier virtuel persistant par couple `{étudiant × cours}` (jusqu'à **20 fichiers**, 48 Ko/fichier).
  - Règle **« Zéro écrasement »** entre sections avec panneau d'extraits (`Insérer`, `Créer le fichier`, `Copier`, `Remplacer avec snapshot de sécurité`).
  - Double mode : **Split-Screen** directement dans la leçon et **Plein écran** sur `/cours/[slug]/lecons/[lessonId]/exercice`.
  - Live Server multi-fichiers avec navigation interne entre pages HTML.
- **5 projets guidés** (`/projets`, `/projets/[slug]`) publiables en un clic vers le **portfolio étudiant** (`/portfolio`).
- **Sécurité sandbox** : aucun code étudiant n'est jamais exécuté dans Convex. L'exécution serveur passe par `node:worker_threads` (env vide, mémoire plafonnée) + `node:vm` (timeout strict 750 ms) + aperçu `<iframe sandbox="allow-scripts">`.

### 4.3. Écosystème IA pédagogique (7 modules + failover)

La passerelle serveur `lib/server/ai-gateway.ts` utilise **Google Gemini (`gemini-3.5-flash-lite`)** via l'Interactions API (avec repli vers `models.generateContent`), puis **bascule automatiquement sur Groq** si `GROQ_API_KEY` est configuré.

| Module | Rôle | Garde-fous |
| --- | --- | --- |
| `aiTutor` | Tuteur contextualisé à une leçon (`/tuteur-ia`) avec modes `explain`, `simplify`, `example`, `exercise`, `socratic` | Vérifie les droits d'accès au cours avant d'injecter le contexte |
| `aiConversations` | Fils privés, préférences (`tutorTone`, `defaultHintLevel`), archivage & quotas journaliers | Propriété stricte `conversation.userId === auth.appUser._id` |
| `aiLearningPaths` | Parcours adaptatif ordonné (`/parcours-ia`) avec étapes `todo` / `in_progress` / `done` | Adapté aux quiz, exercices et objectifs |
| `aiCodeAssistant` | Aide code intégrée à Monaco (`explain_error`, `explain_code`, `improve_code`, `hint` niveaux 1–3) | Pédagogie progressive sans donner la solution d'emblée |
| `aiQuizGenerator` | Génération de brouillons de quiz pour les formateurs/admins | **Validation humaine obligatoire** question par question avant publication |
| `aiRecommendations` | Suggestions priorisées selon progression et accès | Respecte strictement Freemium / Premium / UNCHK |
| `aiStudentAnalysis` | Compétences maîtrisées, difficultés récurrentes et score de risque de décrochage (`low`/`medium`/`high`) | Données agrégées côté serveur |

**Quotas journaliers IA (`lib/core/ai-quota.ts`) :**

| Palier | Requêtes / jour | Jetons / jour | Taille max du prompt |
| --- | ---: | ---: | ---: |
| `free` | 15 | 30 000 | 2 000 caractères |
| `premium` | 80 | 150 000 | 6 000 caractères |
| `staff` | 200 | 400 000 | 12 000 caractères |

### 4.4. Abonnements, Paiements FCFA & Monétisation

Plans définis côté serveur dans `lib/core/plans.ts` (le client ne fixe jamais le prix) :

| Plan | Prix (FCFA) | Durée | Portée |
| --- | ---: | --- | --- |
| **Gratuit** | 0 | Illimité | 3 premières leçons / cours, fiches & avis |
| **Premium mensuel** | 3 500 | 30 jours | `all_courses` |
| **Premium annuel** | 29 000 (−31 %) | 365 jours | `all_courses` |
| **Pass Renforcement** | 3 000 | 30 jours | `reinforcement` |
| **Pass Renforcement annuel** | 28 800 (−20 %) | 365 jours | `reinforcement` |
| **Premium + Renforcement** | 5 900 | 30 jours | `all_courses` + `reinforcement` |

Moyens de paiement supportés (`convex/schema.ts` + `lib/core/payment.ts`) :
- **PayDunya** (vérification SHA-512), **Wave**, **Orange Money**, **Visa** (vérification HMAC-SHA256 à temps constant).
- **WhatsApp manuel** (`buildWhatsAppPaymentUrl`) : l'apprenant envoie la preuve Wave / Orange Money, puis un administrateur valide ou rejette avec champs d'audit (`validatedBy`, `validatedAt`, `receivedAmountFcfa`, `operatorTxId`, `rejectedReason`).
- **Mode bac à sable optionnel** si les clés API externes ne sont pas définies (`ALLOW_DEMO_PAYMENT_SIMULATION`).
- **Cycle de vie automatisé** via `convex/crons.ts` (tous les jours à 07:00 UTC) + période de grâce de 5 jours.
- **Statut du branchement** : l'action Convex `initiateCheckout` / `verifyProviderTransaction` et les webhooks signés existent côté serveur, mais l'UI `/paiement` utilise encore le flux WhatsApp manuel ci-dessus. Le branchement du checkout hébergé (sélection du prestataire, redirection, écran de retour) et le choix d'un agrégateur unique restent à faire avant les clés de production — voir `docs/PRD.md` §11.

### 4.5. Gamification, Certificats, Communauté & Blog
- **XP & Classement** (`/classement`) : journal atomique `xpTransactions` (leçon, quiz réussi/parfait, exercice, projet, défi, contribution, bonus admin) et séries de jours (`streakDays`).
- **Badges & Achievements** : catalogue `badges` et déblocages `achievements` par catégorie (`consistency`, `achievement`, `progression`, `tech_mastery`, `project`).
- **Certificats vérifiables** (`/certificats`, `/verifier/[certId]`) : numéro unique, score final, hash de vérification et export PDF (`jspdf`).
- **Communauté** (`/communaute`) : discussions catégorisées (`Général`, `Entraide`, `Projet`, `Bug`, `Ressources`), réponses, upvotes et statuts (`published`, `pinned`, `locked`).
- **Blog éditorial** (`/blog`, `/blog/[slug]`) : articles multi-sections avec extraits de code et callouts, gérés depuis le back-office.

### 4.6. Back-office Admin Studio (`/admin`)
- **Tableau de bord** (`/admin`) : indicateurs clés, raccourcis d'actions.
- **Formations & Studio de cours** (`/admin/formations`, `/admin/cours/[id]`) : `CourseQuickDrawer`, indicateur de santé du cours (`course-health.ts`), éditeur de chapitres/leçons/blocs, onglets Quiz & Paramètres, **import de cours depuis PDF** (`PdfCourseImportModal`).
- **Renforcement UNCHK** (`/admin/renforcement`) : gestion des filières, semestres, UE, sessions live et prépas examen.
- **Gestion unifiée** (`/admin/gestion?tab=...`) : quiz (dont file de validation IA), catégories (`CategoriesPanel`), offres & tarifs, blog (`BlogPanel`), **SEO dynamique (`SeoPanel`)**, apprenants (`LearnersPanel`), paiements (validation WhatsApp & export CSV sécurisé), modération (`ModerationPanel`), communauté (`CommunityPanel`).
- **Sécurité admin** : 4 rôles RBAC (`Student`, `Instructor`, `Admin`, `SuperAdmin`), bootstrap premier `SuperAdmin` ou déverrouillage par passcode (`ADMIN_ACCESS_PASSCODE`).

### 4.7. SEO Dynamique, Données Structurées & OpenGraph

Learnity dispose d'une architecture SEO complète côté serveur (Next.js 16 App Router + Convex) combinant **génération automatique** et **personnalisation en direct depuis l'Admin** sans redéploiement :

- **Fondations & routage SEO** :
  - `lib/seo/config.ts`, `lib/seo/metadata.ts`, `lib/seo/jsonld.ts`, `lib/seo/server.ts` : centralisation de `NEXT_PUBLIC_SITE_URL`, URLs canoniques, `title.template` (`%s | Learnity`), locale `fr_SN`, mots-clés et fallback automatique en mode démo.
  - `app/robots.ts` : autorise les pages publiques et bloque les espaces privés/admin (`/admin`, `/api`, `/tableau-de-bord`, `/mes-cours`, `/paiement`, `/tuteur-ia`, etc.).
  - `app/sitemap.ts` : génère dynamiquement `/sitemap.xml` depuis `convex/seo.ts -> getSitemapData` (pages vitrines, cours publiés, UE UNCHK, articles de blog, exercices et projets publiés ; exclut automatiquement les pages marquées `noIndex`).
  - `app/manifest.ts` + `public/favicon.svg` : manifeste PWA et favicon vectoriel.
  - `proxy.ts` : autorise les bots sur les routes publiques indexables (`/pratique`, `/projets`, `/verifier`, `/premium`, `/opengraph-image`, `/manifest.webmanifest`, `/favicon.svg`) ; les anciennes routes `/formation` redirigent en **308 (`permanentRedirect`)**.
- **Pattern Server Wrapper + Client View (`generateMetadata` SSR)** :
  - Chaque page publique dynamique (`/cours/[slug]`, `/blog/[slug]`, `/cours/[slug]/lecons/[lessonId]`, `/renforcement/ue/[code]`, `/pratique/[slug]`, `/projets/[slug]`, `/verifier/[certId]`) et chaque page vitrine (`/`, `/formations`, `/blog`, `/renforcement`, `/abonnement`, `/premium`, `/pratique`, `/projets`, `/a-propos`, `/contact`, `/cgu`, `/confidentialite`) exporte `generateMetadata()` côté serveur.
  - **Indexation intelligente** : les leçons ne sont indexées que si `isFreePreview` est actif (les leçons paywallées reçoivent `noindex, follow`) ; `/premium` pointe sa balise canonique vers `/abonnement` ; `/admin/**` et les espaces privés apprenants appliquent `noindex, nofollow` via des `layout.tsx` dédiés.
- **Données structurées JSON-LD (SSR)** via `components/seo/JsonLd.tsx` :
  - `EducationalOrganization` + `WebSite` (`SearchAction` vers `/formations?q=...`) dans `app/layout.tsx`.
  - `Course` (prix en `XOF`, niveau, durée, `AggregateRating` basé sur les avis publiés) sur `/cours/[slug]` et `/renforcement/ue/[code]`.
  - `BlogPosting` sur `/blog/[slug]`, `FAQPage` sur `/abonnement`, et `BreadcrumbList` sur l'ensemble des pages publiques.
- **Images OpenGraph dynamiques (`next/og`)** :
  - Cartes sociales 1200×630 générées à la volée aux couleurs Learnity pour le site (`app/opengraph-image.tsx`), chaque cours (`app/cours/[slug]/opengraph-image.tsx`) et chaque article (`app/blog/[slug]/opengraph-image.tsx`).
- **Pilotage Admin en temps réel (`/admin/gestion?tab=seo`)** :
  - `components/admin/SeoPanel.tsx` permet d'éditer les paramètres SEO globaux, chaque page vitrine, chaque cours/UE et chaque article de blog (`metaTitle`, `metaDescription`, `ogImageUrl`, `canonicalUrl`, `keywords`, `noIndex`) avec **aperçu Google SERP en direct**, compteurs de caractères (60 / 155) et accès direct à `/sitemap.xml` et `/robots.txt`.

---

## 5. Modèle de données Convex (56 tables)

```mermaid
erDiagram
  users ||--o{ enrollments : "s'inscrit"
  users ||--o{ progress : "complète"
  users ||--o{ subscriptions : "détient"
  users ||--o{ payments : "effectue"
  users ||--o{ quizAttempts : "tente"
  users ||--o{ exerciseSubmissions : "soumet"
  users ||--o{ projectSubmissions : "publie"
  users ||--o| studentPortfolios : "possède"
  users ||--o{ courseWorkspaces : "code dans"
  users ||--o{ aiConversations : "discute"
  users ||--o{ xpTransactions : "gagne"
  users ||--o{ certificates : "obtient"

  roles ||--o{ users : "définit"
  categories ||--o{ courses : "classe"
  courses ||--o{ chapters : "contient"
  chapters ||--o{ lessons : "regroupe"
  courses ||--o{ quizzes : "évalue"
  quizzes ||--o{ questions : "compose"
  courses ||--o{ reviews : "reçoit"
  aiConversations ||--o{ aiMessages : "contient"
  projects ||--o{ projectSubmissions : "instancie"
  discussions ||--o{ discussionReplies : "reçoit"
```

| Groupe | Nombre | Tables Convex (`convex/schema.ts`) |
| --- | ---: | --- |
| **Noyau LMS & RBAC** | 15 | `users`, `roles`, `categories`, `courses`, `chapters`, `lessons`, `enrollments`, `progress`, `quizzes`, `questions`, `quizAttempts`, `subscriptions`, `payments`, `reviews`, `notifications` |
| **Pratique & Portfolio** | 6 | `codingExercises`, `codingChallenges`, `exerciseSubmissions`, `projects`, `projectSubmissions`, `studentPortfolios` |
| **Écosystème IA** | 8 | `aiPreferences`, `aiConversations`, `aiMessages`, `aiLearningPaths`, `aiQuizDrafts`, `aiRecommendations`, `aiStudentAnalyses`, `aiUsageQuotas` |
| **Gamification & Social** | 6 | `xpTransactions`, `badges`, `achievements`, `certificates`, `discussions`, `discussionReplies` |
| **Workspace, Éditorial & SEO** | 3 | `courseWorkspaces` (IDE Fil Rouge), `blogPosts`, `seoSettings` (+ champ `seo` sur `courses`, `blogPosts`, `categories`, `codingExercises`, `projects`) |
| **Renforcement UNCHK** | 8 | `universities`, `filieres`, `semesters`, `ues`, `matieres`, `probableQuestions`, `flashcards`, `liveSessions` |
| **Offres, exploitation & miroirs** | 10 | `plans`, `auditLogs`, `storedFiles`, `newsletterSubscribers`, `contactMessages`, `courseCatalog`, `catalogEntities`, `courseFavorites`, `userLearningState`, `lessonQuestions` |
| **Total** | **56** | Validation stricte `v.*` + index multi-critères (+ tables du composant Better Auth) |

---

## 6. Ce qui manque & limites actuelles

Analyse objective basée sur l'état réel du code :

1. **E-mails transactionnels branchés via Brevo (partiel)**
   - Intégré : vérification e-mail et réinitialisation de mot de passe (`convex/lib/brevo.ts`), confirmation de paiement et rappels/statuts d'abonnement (`convex/actions/emails.ts`, planifiés côté serveur).
   - Reste à brancher : l'envoi réel de la newsletter et les accusés automatiques du formulaire de contact.
2. **Mode démo local (`/tmp` JSON) non persistant en production serverless**
   - Tant que Convex n'est pas provisionné, le fallback `lib/server/store.ts` écrit sur disque local ; en environnement serverless (Vercel), ces données sont éphémères. La migration complète des routes legacy (`/api/newsletter`, `/api/payments/webhook/[provider]`) vers Convex doit être finalisée.
3. **Clés externes paiements & IA optionnelles / non activées par défaut**
   - Les webhooks PayDunya / Wave / Orange Money / Visa sont codés et vérifiés cryptographiquement, mais restent en mode sandbox sans les clés marchands de production.
4. **Streaming vidéo adaptatif & médias avancés**
   - Les vidéos sont servies en téléchargement progressif (URL ou Convex `_storage`). Il manque le transcodage adaptatif **HLS/DASH**, les sous-titres/transcriptions VTT et la protection anti-téléchargement / filigrane.
5. **Thème sombre défini en CSS mais sans bascule UI globale**
   - Les variables `.dark` existent dans `app/globals.css`, mais `RootLayout` fixe `<Toaster theme="light" />` et la plupart des écrans utilisent encore des couleurs hexadécimales claires en dur (`#FAF8F5`, `#141413`), sans bouton de bascule clair/sombre unifié.
6. **Tests automatisés partiels (absence d'E2E)**
   - 10 fichiers de tests unitaires existent dans `lib/core/*.test.ts`, mais il n'y a pas encore de tests d'intégration Convex systématiques ni de tests E2E (Playwright) couvrant le parcours inscription → paiement → cours → IDE → certificat.
7. **Cohérence documentaire & de nommage**
   - L'ancien fichier `docs/CONVEX_ARCHITECTURE.md` mentionne encore 29 tables et `gemini-4-hydrogen`, alors que le code actuel compte **56 tables** et utilise `FREE_GEMINI_MODEL = 'gemini-3.5-flash-lite'`.
8. **Recherche & observabilité production**
   - Pas encore de recherche plein texte indexée multi-entités (cours, leçons, blog, communauté), ni d'outil d'observabilité erreurs/performance (ex. Sentry / alertes).
9. **Support d'exécution multi-langages dans la sandbox**
   - La sandbox actuelle exécute HTML, CSS, JavaScript et TypeScript ; les parcours Python, SQL, PHP ou Flutter/Dart n'ont pas encore d'environnement d'exécution isolé.

---

## 7. Futures améliorations & Feuille de route

### Priorité P0 — Production & Fiabilité
- **Brancher le checkout hébergé dans l'UI** (`initiateCheckout` existe côté Convex, `/paiement` est encore en WhatsApp manuel) avec un agrégateur unique en v1, un cron de rapprochement des paiements en attente et les clés de production dans l'environnement Convex — voir `docs/PRD.md` §11. Côté e-mail, Brevo est déjà branché (vérification, reset, confirmation paiement, rappels) ; reste l'envoi de la newsletter.
- **Unifier la persistance sur Convex** : basculer les derniers endpoints qui lisent encore `lib/server/store.ts` (newsletter, contact, webhooks paiements) vers des mutations/actions HTTP Convex dédiées.
- **Activer les clés de production paiements** (PayDunya / Wave / Orange Money) avec un jeu de tests bout-en-bout en mode sandbox réel.
- **Observabilité & sécurité continue** : intégrer un suivi d'erreurs (Sentry), un rate-limiting distribué sur les routes sensibles (`/api/auth`, `/api/sandbox/execute`, `/api/ai/*`) et un pipeline CI (GitHub Actions : `tsc`, `lint`, `tsx --test`, `build`).

### Priorité P1 — Pédagogie & Expérience Apprenant
- **Mode sombre complet (Dark Mode)** : remplacer les couleurs en dur par des tokens sémantiques Tailwind (`bg-background`, `text-foreground`, etc.) et ajouter un sélecteur de thème.
- **Lecteur vidéo avancé** : streaming HLS (Mux / Cloudflare Stream), chapitrage vidéo, sous-titres FR/EN générés, vitesse de lecture mémorisée et résumé IA horodaté.
- **Extensions de l'IDE Fil Rouge** :
  - Support de **Python** (via Pyodide côté client) et **SQL** (SQLite WASM) pour les parcours Data / UNCHK.
  - Export/import ZIP du projet étudiant et déploiement direct vers GitHub / Vercel.
  - Diff visuel entre le code de l'étudiant et le checkpoint de la section.
- **Tests E2E Playwright** : automatiser les parcours critiques (auth, déblocage leçon, validation quiz, paiement WhatsApp, IDE, certificat PDF).

### Priorité P2 — Communauté, Mobile & Croissance
- **PWA / Application mobile** (manifest, mode hors-ligne pour les leçons texte & fiches PDF, notifications push pour les streaks et lives UNCHK).
- **Recherche globale instantanée (`Cmd+K`)** sur les formations, UE UNCHK, leçons, exercices, articles de blog et discussions.
- **Espace Formateur dédié** : tableau de bord revenus/élèves pour le rôle `Instructor`, commentaires contextualisés sur les soumissions de projets.
- **Parrainage & Codes promo** : réductions campagnes de rentrée UNCHK, partage social des certificats (Open Graph dynamique / LinkedIn en 1 clic).

### Priorité P3 — Architecture & Scale
- **Pagination serveur par curseur** et caches agrégés pour le classement (`leaderboard`) et les tableaux de bord admin lorsque le nombre d'apprenants augmente.
- **Internationalisation (FR / EN)** si ouverture au-delà de l'espace francophone UEMOA.
- **Synchronisation docs** : mettre à jour `docs/CONVEX_ARCHITECTURE.md` ou en faire un lien vers ce `README.md` comme source unique de vérité.

---

## 8. Installation & lancement

### Prérequis
- **Node.js** `>= 20`
- **npm**
- Optionnel : un compte [Convex](https://convex.dev) pour le backend temps réel (sans Convex, l'application démarre en mode démo local)
- Optionnel : une clé `GEMINI_API_KEY` et/ou `GROQ_API_KEY` pour les fonctionnalités IA

### 1. Installer les dépendances

```bash
npm install
```

### 2. Configurer l'environnement

Copier `.env.example` vers `.env.local` et renseigner les variables nécessaires :

| Variable | Obligatoire ? | Rôle |
| --- | :---: | --- |
| `SITE_URL` / `APP_URL` | Oui | URL de l'application (ex. `http://localhost:3000`) |
| `NEXT_PUBLIC_SITE_URL` | Prod (SEO) | Domaine canonique utilisé pour `metadataBase`, `canonical`, `sitemap.xml`, `robots.txt` et JSON-LD (ex. `https://learnity.sn`) |
| `CONVEX_DEPLOYMENT` | Prod | Identifiant du déploiement Convex |
| `NEXT_PUBLIC_CONVEX_URL` | Prod | URL publique de l'API Convex |
| `NEXT_PUBLIC_CONVEX_SITE_URL` | Prod | URL publique des routes HTTP Convex (Better Auth) |
| `BETTER_AUTH_SECRET` | Prod | Secret de signature Better Auth |
| `ADMIN_ACCESS_PASSCODE` | Optionnel | Passcode serveur de déverrouillage `/admin` |
| `GEMINI_API_KEY` | IA | Clé serveur Google Gemini (`gemini-3.5-flash-lite`) |
| `GROQ_API_KEY` | IA (failover) | Clé serveur Groq utilisée en repli |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | OAuth | Connexion Google OAuth 2.0 |
| `NEXT_PUBLIC_WHATSAPP_NUMBER` | Optionnel | Numéro international (sans `+`) pour le paiement manuel WhatsApp |
| `PAYDUNYA_*`, `WAVE_*`, `ORANGE_MONEY_*`, `VISA_*` | Optionnel | Clés marchands et secrets webhook (sinon mode sandbox) |
| `ALLOW_DEMO_PAYMENT_SIMULATION` | Optionnel | `true` par défaut tant que les APIs marchands ne sont pas connectées |

### 3. Lancer en développement

```bash
# Terminal 1 — Backend Convex (si configuré)
npx convex dev

# Terminal 2 — Application Next.js
npm run dev
```

Ouvrir ensuite [http://localhost:3000](http://localhost:3000).

### 4. Commandes de vérification & tests

```bash
# Lancer les 10 suites de tests unitaires (RBAC, IA, Sandbox, Paiements, Vidéo, Workspace...)
npx tsx --test lib/core/*.test.ts

# Vérifier les types TypeScript (Next.js + Convex)
npx tsc --noEmit
npx tsc -p convex/tsconfig.json --noEmit

# Linter & Build de production
npm run lint
npm run build
```

---

## 9. Documentation complémentaire

- [`docs/PRD.md`](./docs/PRD.md) — PRD v2.0 aligné sur le code : **Convex comme base de données, Better Auth pour l'authentification**, parcours apprenant complet et écarts restants avant le paiement réel (§11).
- [`docs/CONVEX_ARCHITECTURE.md`](./docs/CONVEX_ARCHITECTURE.md) — Notes d'architecture backend Phases 1–3 (partiellement datées : 29 tables annoncées contre 56 réelles).
- [`docs/superpowers/specs/2026-12-18-course-project-workspace-design.md`](./docs/superpowers/specs/2026-12-18-course-project-workspace-design.md) — Spécification détaillée de l'**IDE Fil Rouge** (`CourseProjectWorkspace`).
- [`walkthrough.md`](./walkthrough.md) — Rapport d'audit et de correction des 7 vulnérabilités de sécurité.
- [`public/assets/aistudio/Learnity___Maquette_V1_1889180d.pdf`](./public/assets/aistudio/Learnity___Maquette_V1_1889180d.pdf) — Maquette graphique initiale V1.

---

<div align="center">
  <img src="public/assets/aistudio/learnity-symbole-encre_d6a72ff1.png" alt="Learnity" width="28" height="28" />
  <br />
  <sub><strong>Learnity LMS</strong> — Documentation mise à jour le 24 décembre 2026.</sub>
</div>
