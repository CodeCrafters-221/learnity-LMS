# Studio Blog IA Temps Réel — Spécification de Design

**Date :** 2026-12-26  
**Projet :** Learnity LMS  
**Périmètre :** Administration Éditoriale (`/admin/gestion?tab=blog`, `/admin/blog/studio` & rendu public `/blog/[slug]`)

---

## 1. Objectif & Critères de Succès

Remplacer l'éditeur de blog manuel en modale (`components/admin/BlogPanel.tsx`) par un **Studio d'écriture assisté par IA en temps réel** permettant à l'équipe éditoriale et aux administrateurs Learnity de :

1. **Amorcer automatiquement un brouillon structuré** en streaming à partir d'un sujet libre, d'une formation ou d'un chapitre Learnity existant, ou de notes brutes.
2. **Co-écrire en temps réel** dans un Studio 2 colonnes (éditeur à gauche + aperçu fidèle `/blog/[slug]` à droite) avec :
   - **Streaming mot-à-mot** des générations et réécritures IA ;
   - **Autocomplétion Ghost-text (`Tab`)** pendant la frappe ;
   - **Actions IA rapides par section** (*Continuer*, *Développer*, *Clarifier / Ton Learnity*, *+ Exemple de code*, *+ Encadré Méthode*, consigne libre) avec bouton *Stop* et restauration instantanée (*Restaurer avant IA*).
3. **Automatiser les métadonnées éditoriales & SEO** (`excerpt`, `tags`, `readTime` calculé automatiquement, `associatedCourseSlug`, et `seo` : `metaTitle`, `metaDescription`, `keywords`).
4. **Sauvegarder automatiquement les brouillons** dans Convex (`blogPosts`) sans perte de travail ni surcharge d'écritures pendant les flux de streaming.

---

## 2. Architecture & Découpage des Unités

Le système sépare strictement :
- **Le flux IA éphémère à faible latence** : Route Handler Next.js (`POST /api/admin/ai-blog`) streamant en Server-Sent Events (`text/event-stream`) via Gemini (`generateContentStream`) avec bascule automatique sur Groq (`stream: true`) et propagation de l'`AbortSignal`.
- **La logique pure de parsing, thème & calcul** : Module TypeScript sans dépendance UI/serveur (`lib/core/blog-ai-stream.ts`), testable unitairement de bout en bout.
- **La persistance réactive & RBAC** : Queries et mutations Convex (`convex/blog.ts`) sur la table existante `blogPosts` (qui embarque déjà `seo: v.optional(seoFieldsValidator)`).
- **L'interface modulaire du Studio** : 5 composants ciblés sous `components/admin/blog/`, 2 routes App Router (`/admin/blog/studio` et `/admin/blog/studio/[postId]`), et l'harmonisation du rendu public (`app/blog/[slug]/page.tsx`).

### Cartographie des unités et interfaces

| Unité (Fichier) | Responsabilité unique | Interface publique / Dépendances |
|---|---|---|
| `lib/core/blog-ai-stream.ts` | Parseur incrémental du flux balisé d'article, parseur d'actions de section (`add_code` / `add_callout` avec nettoyage d'éventuelles fences Markdown), calcul `computeBlogReadTime`, helper `mergeGhostSuggestion`, palette partagée `BLOG_ACCENT_STYLES` (`orange`, `yellow`, `cream`, `dark`, `peach`) et clé `BLOG_STUDIO_AUTORUN_STORAGE_KEY`. | Fonctions pures : `createArticleStreamParser()`, `parseSectionCodeStream(raw)`, `parseSectionCalloutStream(raw)`, `computeBlogReadTime(sections)`, `mergeGhostSuggestion(text, suggestion)`. Aucune dépendance externe. |
| `lib/server/ai-gateway.ts` | Ajout de `streamAiWithFailover(params)` acceptant `abortSignal?: AbortSignal` et retournant un `AsyncGenerator<string>` de chunks texte depuis Gemini (`ai.models.generateContentStream` avec `config.abortSignal`) avec bascule sur Groq SSE (`stream: true` et `fetch(..., { signal })`). | Étend la passerelle existante sans modifier `callAiWithFailover`. |
| `app/api/admin/ai-blog/route.ts` | Endpoint `POST` sécurisé (CSRF `verifySameOriginRequest(req)` + `loadStoreAsync()` + `getSessionUser(store)` + `isStaffRole`). Hydrate les cours Convex à la demande, applique les quotas de manière adaptée au temps réel, et streame des événements SSE (`delta`, `done`, `error`) ou renvoie le JSON de métadonnées (`generate_metadata`). | Dépend de `lib/server/ai-gateway.ts`, `lib/server/security.ts`, `lib/server/session.ts`, `lib/server/store.ts`, `lib/server/course-catalog-sync.ts`, `lib/server/gemini-quiz.ts`. |
| `convex/blog.ts` | Lecture admin par ID (`getPostForAdmin`), création/mise à jour avec `seo`, validation sur le document fusionné (`{ ...post, ...patch }`), tolérance aux champs partiels en `status: 'draft'`, dédoublonnage automatique du slug en mode `draft`, validation stricte en `status: 'published'`. | Mutations/queries Convex protégées par `requirePermission(ctx, 'course:publish', ...)` et syntaxe explicite `ctx.db.get('blogPosts', id)`. |
| `components/admin/blog/GhostTextarea.tsx` | Champ `textarea` contrôlé avec calque miroir superposé affichant une suggestion ghost-text grise après le curseur. Gère le debounce (700 ms), `AbortController`, acceptation (`Tab` / bouton mobile) et rejet (`Escape` / frappe). | Props : `value`, `onChange`, `onRequestSuggestion`, `ghostEnabled`, `disabled`, `placeholder`, `rows`. Indépendant de Convex. |
| `components/admin/blog/BlogSectionCard.tsx` | Carte d'édition d'une section (`heading`, `body` via `GhostTextarea`, `codeLanguage` + `code`, `calloutTitle` + `calloutBody`) + barre d'actions IA de section + boutons monter/descendre/supprimer + bouton *Restaurer avant IA*. | Props : `index`, `total`, `section`, `isStreaming`, `canRestore`, `ghostEnabled`, callbacks `onChange`, `onRunAiAction`, `onStopStream`, `onRestoreSnapshot`, `onRequestAutocomplete`, `onMove`, `onRemove`. |
| `components/admin/blog/BlogLivePreview.tsx` & `app/blog/[slug]/page.tsx` | `BlogLivePreview.tsx` reproduit fidèlement `app/blog/[slug]/page.tsx`. `app/blog/[slug]/page.tsx` est mis à jour pour utiliser la palette `BLOG_ACCENT_STYLES[post.accentVariant]`, afficher `post.iconText` (au lieu du `'3'` codé en dur si `featured`) et appliquer `whitespace-pre-line` sur `{sec.body}` afin de respecter les sauts de paragraphe rédigés dans le Studio. | `BlogLivePreview` est en lecture seule (`draft`, `associatedCourse`, `isStreaming`) et partage `BLOG_ACCENT_STYLES` avec la page publique. |
| `components/admin/blog/BlogAutomationModal.tsx` | Modale d'amorçage IA (sources : *Sujet libre*, *Formation / Chapitre Learnity*, *Notes brutes* ; options : nombre de sections 3–6, ton, inclusion d'exemples de code). | Props : `open`, `onOpenChange`, `courses`, `onStartGeneration(config)`. Utilisable depuis `BlogPanel` (handoff `sessionStorage`) et depuis le Studio (appel direct). |
| `components/admin/blog/BlogAuthoringStudio.tsx` | Orchestrateur du Studio 2 colonnes : état `BlogDraftState`, consommation SSE `/api/admin/ai-blog`, snapshots d'annulation, autosave Convex debouncé (1,5 s hors streaming), barre d'outils supérieure et onglets responsives *Éditeur / Aperçu*. | Props : `postId?: Id<'blogPosts'>`, `initialAutoConfig?: BlogAutomationStartConfig | null`. |
| `app/admin/blog/studio/page.tsx` & `app/admin/blog/studio/[postId]/page.tsx` | Pages App Router du Studio (création & édition), enveloppées par `app/admin/layout.tsx` et vérifiant l'accès staff. Sur `/admin/blog/studio?autorun=1`, lit et efface `sessionStorage.getItem(BLOG_STUDIO_AUTORUN_STORAGE_KEY)` au montage pour passer `initialAutoConfig` à `BlogAuthoringStudio`. | Montent `BlogAuthoringStudio`. |
| `components/admin/BlogPanel.tsx`, `lib/navigation/admin-nav.ts` & `lib/navigation/matcher.ts` | `BlogPanel` remplace l'ancienne modale par des liens vers `/admin/blog/studio` / `/admin/blog/studio/[id]` et un bouton « Automatiser avec l'IA » qui enregistre la config dans `sessionStorage` sous `BLOG_STUDIO_AUTORUN_STORAGE_KEY` puis appelle `router.push('/admin/blog/studio?autorun=1')`. `admin-nav.ts` ajoute `matchPrefixes: ['/admin/blog']` à l'entrée Blog, et `isSidebarLinkActive` dans `matcher.ts` vérifie `matchPrefixes` en fallback lorsque `matchTab` ne matche pas le `pathname` courant. | Couvert par `lib/navigation/matcher.test.ts`. |

---

## 3. Modèle de Données & Règles Convex (`convex/blog.ts`)

### 3.1 Schéma existant (`convex/schema.ts`)
Aucune modification destructive du schéma n'est requise : la table `blogPosts` supporte déjà tous les champs nécessaires, y compris `seo: v.optional(seoFieldsValidator)` (`metaTitle`, `metaDescription`, `ogImageUrl`, `canonicalUrl`, `noIndex`, `keywords`).

### 3.2 Évolutions de `convex/blog.ts`
Toutes les opérations utilisent la convention Convex 1.31+ avec nom de table explicite (`ctx.db.get('blogPosts', id)`, `ctx.db.insert('blogPosts', doc)`, `ctx.db.patch('blogPosts', id, patch)`, `ctx.db.delete('blogPosts', id)`).

1. **`getPostForAdmin` (`query`)** :
   - Args : `{ postId: v.id('blogPosts') }`.
   - Vérifie `requirePermission(ctx, 'course:publish', ...)`.
   - Retourne `await ctx.db.get('blogPosts', args.postId)` quel que soit son statut (`draft` ou `published`), ou `null` si introuvable.
2. **Support de `seo` dans `createPost` et `updatePost`** :
   - Importe `seoFieldsValidator` depuis `./schema` et accepte `seo: v.optional(seoFieldsValidator)`.
   - Nettoie les champs texte de `seo` (`trim()`, filtre les mots-clés vides, omet les chaînes vides).
3. **Validation différenciée `draft` vs `published` évaluée sur le document effectif** :
   - **Dans `createPost`** :
     - Si `args.status === 'draft'` :
       - `title = args.title.trim() || 'Brouillon sans titre'`.
       - `category = args.category.trim() || 'Tutoriels'`.
       - `excerpt = args.excerpt.trim()` (autorisé vide `''`).
       - `sections` : conserve toute section ayant au moins un champ non vide (`heading`, `body`, `code` ou `calloutBody`) ; tableau vide `[]` autorisé.
       - **Dédoublonnage automatique du slug** : si `baseSlug` (calculé depuis `args.slug || title`) est déjà pris dans l'index `by_slug`, suffixe avec `-${now.toString(36).slice(-4)}` (et vérifie l'unicité) au lieu d'échouer en `CONFLICT`.
     - Si `args.status === 'published'` :
       - Exige `title.trim()`, `category.trim()`, `excerpt.trim()` non vides et au moins **1 section** avec `body.trim().length > 0`, sinon lève `VALIDATION_ERROR`. En cas de collision de slug, lève `CONFLICT`.
   - **Dans `updatePost` et `togglePublishStatus`** :
     - Construit d'abord `patch` à partir des champs explicitement fournis dans `args`, en appliquant le fallback `'Brouillon sans titre'` uniquement si `args.title !== undefined && !args.title.trim()` et que le statut effectif (`args.status ?? post.status`) est `'draft'`.
     - Calcule le **document effectif fusionné** `effective = { ...post, ...patch }`.
     - Ainsi, une mutation partielle depuis `BlogPanel` (ex. `updatePost({ postId, featured: true })`) continue de fonctionner sans envoyer `title` ni `sections`.
     - Si `effective.status === 'published'` (que ce soit via `updatePost` ou `togglePublishStatus`), vérifie que `effective.title.trim()` (et différent de `'Brouillon sans titre'` si aucun contenu réel), `effective.category.trim()`, `effective.excerpt.trim()` sont non vides et que `effective.sections` contient au moins **1 section** avec `body.trim().length > 0` ; sinon lève `VALIDATION_ERROR` avec un message explicite en français indiquant les champs manquants avant publication.

---

## 4. Protocole IA & Flux Temps Réel (`/api/admin/ai-blog`)

### 4.1 Authentification, Hydratation Convex & Politique de Quotas
1. **Authentification & CSRF** :
   - `if (!verifySameOriginRequest(req))` → `403`.
   - `const store = await loadStoreAsync(); const actor = await getSessionUser(store);`
   - Si `!actor` → `401` ; si `!isStaffRole(actor.role)` → `403`.
2. **Hydratation des formations Convex** :
   - Uniquement lorsque `courseId` est fourni (`generate_article` avec `sourceType === 'course'`) ou pour `generate_metadata`, exécute `await hydrateStoreCoursesFromConvex(store, { isStaff: true })` avant de résoudre le cours dans `[...store.courses, ...store.renforcementCourses]`.
   - Les requêtes `autocomplete` et `section_assist` n'appellent **pas** `hydrateStoreCoursesFromConvex` afin de minimiser la latence (< 50 ms d'overhead serveur avant appel LLM).
3. **Quotas IA adaptés au temps réel** :
   - **`autocomplete`** : exempté de `consumeAiQuotaUsage` et de `saveStoreAsync` (micro-complétions réservées au staff, plafonnées à `maxOutputTokens: 60`, sans écriture disque/store à chaque pause de 700 ms qui épuiserait la limite quotidienne de 200 requêtes et créerait de la contention).
   - **`generate_article`, `section_assist`, `generate_metadata`** : vérifient `checkAiQuotaAllowance(store.aiUsage, actor.id, 'staff', estimateTokens(prompt))` avant l'appel (429 si dépassé), et enregistrent la consommation (`consumeAiQuotaUsage` + `saveStoreAsync(store)`) **une seule fois en fin de stream** (dans le bloc `finally` après agrégation du texte généré, uniquement si au moins un chunk non vide a été produit).

### 4.2 Format SSE unifié
Pour les modes streamés (`generate_article`, `section_assist`, `autocomplete`), la route répond en `Content-Type: text/event-stream; charset=utf-8`, `Cache-Control: no-cache, no-transform`, `Connection: keep-alive`.
L'`AbortSignal` de la requête HTTP (`req.signal`) est transmis à `streamAiWithFailover` pour interrompre immédiatement la génération amont chez Gemini ou Groq si le client coupe la connexion.

Chaque message SSE est une ligne JSON :
- `data: {"type":"delta","text":"..."}\n\n`
- `data: {"type":"done"}\n\n`
- `data: {"type":"error","message":"..."}\n\n`

### 4.3 Modes supportés par `POST /api/admin/ai-blog`

1. **`mode: 'generate_article'` (SSE)** :
   - **Entrées** : `sourceType: 'topic' | 'course' | 'notes'`, `prompt?: string`, `courseId?: string`, `chapterId?: string`, `sectionCount?: number` (défaut `4`, borné 2–6), `includeCode?: boolean` (défaut `true`), `tone?: 'pedagogique' | 'pratique' | 'carriere'`.
   - **Pré-association du cours** : lorsque `sourceType === 'course'`, `associatedCourseSlug` est pré-rempli côté client dès l'amorçage avec le `slug` de la formation choisie, et le contexte pédagogique du cours/chapitre (`buildCourseQuizContext`) est injecté dans le prompt serveur.
   - **Format balisé streamé par le LLM** (robuste aux guillemets et blocs de code sur Gemini et Groq) :
     ```text
     @@TITLE: Titre accrocheur de l'article
     @@CATEGORY: React
     @@ICON: ⚛
     @@EXCERPT: Résumé clair en 1 à 2 phrases.
     @@TAGS: React, Hooks, Débutant
     @@SEO_TITLE: Titre SEO optimisé (max 60 caractères)
     @@SEO_DESC: Meta description engageante (max 155 caractères)
     @@SEO_KEYWORDS: react hooks, apprendre react, tutoriel react français
     @@SECTION: 1. Comprendre le problème
     @@BODY:
     Paragraphe streamé mot à mot...
     @@CODE: tsx
     function Counter() { ... }
     @@END_CODE
     @@CALLOUT: MÉTHODE LEARNITY
     Conseil pédagogique clé à retenir...
     @@END_CALLOUT
     ```
   - **Parsing client incrémental (`createArticleStreamParser`)** :
     - Consomme des chunks arbitraires (même coupés au milieu d'un marqueur `@@...`).
     - Normalise `@@CATEGORY` vers l'une des catégories connues (`Tutoriels`, `JavaScript`, `React`, `Mobile`, `IA`, `Carrière`) avec repli sur `'Tutoriels'`.
     - Nettoie d'éventuelles fences Markdown (` ``` `) si un modèle Groq en ajoute malgré la consigne dans `@@CODE`.
     - Émet à chaque chunk un état `Partial<BlogDraftState>` mettant à jour immédiatement l'éditeur (colonne gauche) et l'aperçu live (colonne droite), et recalcule `readTime` via `computeBlogReadTime(sections)`.

2. **`mode: 'section_assist'` (SSE)** :
   - **Entrées** : `action: 'continue' | 'expand' | 'rewrite' | 'add_code' | 'add_callout' | 'custom'`, `customInstruction?: string`, `articleTitle: string`, `category: string`, `section: BlogSectionDraft`, `previousSectionsSummary?: string`.
   - **Comportement** :
     - Sauvegarde un snapshot de la section avant toute mutation IA pour activer le bouton *Restaurer avant IA*.
     - `continue` : streame uniquement la suite naturelle du `body` existant (concaténée proprement en fin de `body`).
     - `expand` / `rewrite` / `custom` : remplace `body` en streaming mot-à-mot.
     - `add_code` : streame une première ligne `@@LANG: <langage>` suivie du code ; `parseSectionCodeStream` extrait `codeLanguage` et retire d'éventuelles fences Markdown ` ``` ` en temps réel.
     - `add_callout` : streame `@@TITLE: <titre court>` suivi du texte ; `parseSectionCalloutStream` extrait `calloutTitle` et `calloutBody` en temps réel.

3. **`mode: 'autocomplete'` (SSE rapide annulable)** :
   - **Entrées** : `articleTitle: string`, `sectionHeading?: string`, `textBeforeCursor: string` (les ~600 derniers caractères avant le curseur).
   - **Comportement serveur** : `temperature: 0.3`, `maxOutputTokens: 60`, consigne stricte de ne renvoyer **que** la suite immédiate de la phrase (max ~25 mots, sans répéter la fin de `textBeforeCursor`, sans préambule ni guillemets).
   - **Règles UX `GhostTextarea`** :
     - Ne se déclenche que si `ghostEnabled === true`, le focus est actif, le curseur est en fin de texte (`selectionStart === value.length`), `value.trim().length >= 20`, et l'utilisateur marque une pause de **700 ms**.
     - Toute frappe clavier, clic ou perte de focus appelle `abortController.abort()` et efface instantanément la suggestion.
     - `Tab` insère la suggestion via `mergeGhostSuggestion(value, suggestion)` (qui gère proprement l'espace séparateur et élimine tout chevauchement du dernier mot) ; `Escape` masque la suggestion jusqu'à la prochaine frappe.

4. **`mode: 'generate_metadata'` (JSON synchrone via `callAiWithFailover`)** :
   - **Entrées** : `title`, `category`, `sections`.
   - **Sortie JSON validée** : `{ excerpt, tags, iconText, suggestedCourseSlug, seo: { metaTitle, metaDescription, keywords } }` en confrontant l'article à la liste réelle des formations publiées.

---

## 5. Gestion des Erreurs & Cas Limites

1. **Failover IA & Interruption de Stream** :
   - `streamAiWithFailover` tente d'abord Gemini (`FREE_GEMINI_MODEL` via `ai.models.generateContentStream`). Si Gemini échoue avant le premier chunk émis (clé absente, quota, erreur HTTP), il bascule automatiquement sur les modèles Groq (`llama-3.1-8b-instant`, `openai/gpt-oss-120b`, `qwen/qwen3.8-27b`) en mode `stream: true`.
   - Si une coupure réseau survient *pendant* le streaming après réception partielle, le client conserve l'intégralité du texte déjà reçu, réactive l'autosave, maintient le bouton *Restaurer avant IA* disponible, et affiche un toast d'avertissement non destructif.
   - Pour `autocomplete`, toute erreur API, `AbortError` ou timeout (> 3 500 ms) échoue silencieusement sans toast.
2. **Coordination Streaming vs Autosave Convex** :
   - Tant que `isStreaming === true`, le timer d'autosave est suspendu.
   - Dès que le stream se termine (`done`, `stop` utilisateur ou `error`), un autosave Convex est planifié (debounce 600 ms). Pour un nouvel article non encore persisté, le premier autosave exécute `createPost({ ..., status: 'draft' })`, stocke le `postId` retourné dans l'état du Studio et synchronise l'URL via `window.history.replaceState(null, '', '/admin/blog/studio/' + newId)` sans remonter l'arbre React ; les autosaves suivants appellent `updatePost`.
   - Un écouteur `beforeunload` protège contre la fermeture accidentelle de l'onglet tant que `isDirty || isStreaming`.

---

## 6. Stratégie de Tests

1. **Tests unitaires purs (`lib/core/blog-ai-stream.test.ts` via `node:test`)** :
   - Parsing incrémental chunk par chunk (y compris découpage caractère par caractère au milieu des balises `@@SECTION:`, `@@CODE:`, `@@CALLOUT:`).
   - Nettoyage automatique des fences Markdown éventuelles dans `@@CODE` et `parseSectionCodeStream`.
   - Extraction SEO (`metaTitle`, `metaDescription`, `keywords`), normalisation de catégorie, et conservation de l'état partiel sur flux interrompu.
   - Calcul déterministe de `computeBlogReadTime` et fusion propre via `mergeGhostSuggestion`.
2. **Tests unitaires navigation (`lib/navigation/matcher.test.ts` via `node:test`)** :
   - Vérifie que l'entrée `blog` (`href: '/admin/gestion?tab=blog'`, `matchTab: 'blog'`, `matchPrefixes: ['/admin/blog']`) est active à la fois sur `/admin/gestion` avec `activeTab === 'blog'` ET sur `/admin/blog/studio` / `/admin/blog/studio/123` (sans activer les autres onglets de `/admin/gestion`).
3. **Tests d'intégration Convex (`lib/core/blog-convex.test.ts` via `convex-test` & `node:test`)** :
   - Utilise une map explicite `rootModules` enregistrant `../../convex/blog.ts`, `../../convex/roles.ts`, `../../convex/users.ts` et le composant `betterAuth` sur le modèle exact de `lib/core/convex-db.test.ts` (compatible avec le runner natif Node sans Vite `import.meta.glob`).
   - Teste : création/autosave d'un brouillon partiel avec `seo`, fallback `'Brouillon sans titre'` sur `createPost` et `updatePost` en mode `draft`, dédoublonnage automatique du slug en mode `draft`, mutations partielles (`featured` seul), contrôle RBAC de `getPostForAdmin`, et refus puis succès de `status: 'published'` selon la complétude du document effectif.
4. **Vérification Build & Typage** :
   - `npx tsc --noEmit` et `npm run lint` sans erreur sur l'ensemble du projet.
