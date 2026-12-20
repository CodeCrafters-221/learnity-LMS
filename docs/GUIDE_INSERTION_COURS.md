# Guide d'insertion des cours — Renforcements UNCHK & Formations

Ce document explique comment créer, importer (PDF + IA) et synchroniser les cours **Formations** et **Renforcements UNCHK** sur Learnity LMS, ainsi que ce qui est actuellement lié à la base de données **Convex**.

---

## 1. État actuel de la liaison avec la base de données (Convex)

L'application utilise une architecture **hybride** : le store JSON serveur (`lib/server/store.ts`) + deux tables Convex :
- `courseCatalog` (`convex/courseCatalog.ts`) pour les **cours** (Formations & Renforcements UNCHK),
- `catalogEntities` (`convex/catalogEntities.ts`) pour les **quiz, filières, UE, questions probables, flashcards et sessions live**.

### Ce qui EST lié à Convex

| Opération | Table Convex | Synchronisation Convex |
| --- | --- | --- |
| Création manuelle (`create_course` / `create_renforcement_course`) | `courseCatalog` (+ `catalogEntities` pour `ue.courseSlug`) | `persistCourseToConvex()` + `persistCatalogEntityToConvex()` |
| Import PDF via IA (`POST /api/admin/import-pdf`) + quiz générés | `courseCatalog` + `catalogEntities` | `persistCourseToConvex()` + `persistCatalogEntityToConvex()` |
| Ajout d'un tome PDF dans un cours existant (`targetCourseId`) | `courseCatalog` + `catalogEntities` | `persistCourseToConvex()` + `persistCatalogEntityToConvex()` |
| Duplication / suppression de cours (avec suppression des quiz liés) | `courseCatalog` + `catalogEntities` | `persistCourseToConvex()` / `deleteCourseFromConvex()` + `deleteCatalogEntityFromConvex()` |
| Statut / visibilité / paramètres / chapitres / leçons / ressources | `courseCatalog` | `persistCourseToConvex()` |
| Quiz (création, modif, suppression, questions, lots IA) | `catalogEntities` (`quiz`) | `persistCatalogEntityToConvex()` / `deleteCatalogEntityFromConvex()` |
| Filières & Répertoire des UE UNCHK | `catalogEntities` (`filiere`, `ue`) | `persistCatalogEntityToConvex()` / `deleteCatalogEntityFromConvex()` |
| Prépa examen UNCHK (questions probables, flashcards, sessions live) | `catalogEntities` (`probable_question`, `flashcard`, `live_session`) | `persistCatalogEntityToConvex()` / `deleteCatalogEntityFromConvex()` |
| Synchronisation en masse (`sync_courses_to_convex`) | `courseCatalog` + `catalogEntities` | `persistCoursesBulkToConvex()` + `persistCatalogEntitiesBulkToConvex()` |
| Lecture / hydratation (`GET /api/state`, pages cours, formations, UE, blog, lab) | `courseCatalog` + `catalogEntities` | `hydrateStoreCoursesFromConvex()` (TTL 5 s) |

### Point d'architecture à noter

- **Tables documentaires vs relationnelles** : la persistance du catalogue passe par `courseCatalog` et `catalogEntities` (JSON sérialisé, limite **950 Ko** par document Convex), pas encore par les tables relationnelles `courses` / `chapters` / `lessons`.
- **Déploiement** : après ajout ou mise à jour du schéma, pensez à déployer Convex (`npx convex dev` ou `npx convex deploy`) pour que la table `catalogEntities` et ses index soient actifs.
- **Tolérance aux pannes** : en cas d'absence de configuration Convex ou si une table n'est pas encore déployée, l'écriture continue de fonctionner localement (`convexSynced: false` pour l'import PDF, avertissement `[course-catalog-sync]` dans les logs serveur).

---

## 2. Prérequis

1. Être connecté avec un compte **staff** (`Instructor`, `Admin` ou `SuperAdmin`).
2. Variables d'environnement actives dans `.env.local` pour la persistance Convex (`NEXT_PUBLIC_CONVEX_URL` et configuration Convex Auth).
3. Clé **Gemini** configurée sur le serveur pour utiliser l'import PDF par IA (`/api/admin/import-pdf`).
4. Avoir un fichier PDF valide (signature `%PDF`, taille max **25 Mo**) pour l'import automatique.

---

## 3. Insérer une **Formation** (`kind: "training"`)

### Option A — Création manuelle depuis l'interface Admin

1. Aller sur **`/admin/formations`**.
2. Cliquer sur le bouton de création de cours.
3. Renseigner :
   - **Titre** (obligatoire) et sous-titre
   - **Domaine** (ex. `Développement web`, `IA`, `Web design`, `E-commerce`)
   - **Technologie** (ex. `JavaScript`, `HTML & CSS`, `Python`)
   - **Niveau** (`Débutant`, `Intermédiaire`, `Avancé`)
   - **Format** (`Vidéo` ou `Texte`)
   - **Statut** (`Brouillon`, `Publié`, `Bientôt`, `Archivé`)
   - **Prix à vie (FCFA)** (ex. `15000`)
4. Valider : le cours est créé avec un chapitre `Introduction` et une première leçon, sauvegardé dans le store local **et** envoyé dans Convex (`courseCatalog`).
5. Ouvrir ensuite **`/admin/cours/<id>`** pour ajouter les chapitres, leçons, vidéos, ressources et quiz.

### Option B — Import d'un support PDF par IA

1. Aller sur **`/admin/formations`**.
2. Cliquer sur **« Importer un PDF »**.
3. Sélectionner le fichier PDF (max **25 Mo**) :
   - **Étape 1 (Analyse)** : le serveur stocke le PDF et génère un plan structuré (`title`, `subtitle`, `domain`, `technology`, `level`, `chapters`, `objectives`, `tags`).
4. Vérifier / ajuster le plan proposé par l'IA :
   - Choisir le mode de découpage : `two_lessons` (par défaut) ou `one_lesson`.
   - Optionnel : sélectionner un **cours cible** (`targetCourseId`) pour ajouter le PDF comme **nouveau tome** à la suite des chapitres existants.
5. Lancer l'import :
   - Le cours est créé en statut `Brouillon` avec ses chapitres, leçons texte/exercices, le PDF original attaché à la 1re leçon, et sauvegardé dans Convex (`convexSynced: true` si réussi).
6. Relire le contenu dans **`/admin/cours/<id>`** puis passer le statut à **`Publié`**.

---

## 4. Insérer un cours de **Renforcement UNCHK** (`kind: "reinforcement"`)

### Option A — Création manuelle depuis l'interface Admin

1. Aller sur **`/admin/renforcement`**.
2. (Si nécessaire) Créer d'abord la **filière** et l'**UE** correspondante (ex. `INF351`).
3. Créer un cours de renforcement en renseignant :
   - **Titre** (obligatoire)
   - **Code UE** (`ueCode`, obligatoire, ex. `INF351` — automatiquement mis en majuscules)
   - **Semestre** (`semester`, ex. `S5`)
   - **Niveau** (`Débutant`, `Intermédiaire`, `Avancé`)
   - **Crédits** (défaut `5`)
   - **Technologie / discipline** (défaut `Informatique / Web`)
   - **Première leçon** : titre, durée et éventuellement URL vidéo (ou `/api/videos/...`)
   - **Statut** (`Brouillon` ou `Publié`)
4. Valider :
   - Le cours est ajouté dans `store.renforcementCourses` avec `kind: "reinforcement"` et `lifetimePriceFcfa: 0`.
   - Si l'UE existe dans `ueDirectory`, son champ `courseSlug` est automatiquement lié au nouveau cours.
   - Le cours est sauvegardé dans Convex (`courseCatalog`).

### Option B — Import d'un support PDF par IA

1. Aller sur **`/admin/renforcement`**.
2. Cliquer sur **« Importer un PDF »**.
3. Importer le PDF du cours / polycopié UNCHK (max **25 Mo**).
4. Vérifier le plan généré par l'IA et renseigner les métadonnées UNCHK :
   - `ueCode` (ex. `INF351`)
   - `semester` (ex. `S5`)
   - Optionnel : `targetCourseId` pour ajouter un tome (ex. Tome 2 / TD corrigés) à un cours de renforcement déjà existant.
5. Lancer l'import :
   - Le cours est créé en `Brouillon` avec `kind: "reinforcement"`, `credits: 4`, `examPrepReady: true`, `lifetimePriceFcfa: 0`.
   - Le cours est automatiquement persisté dans Convex (`courseCatalog`).
6. Relire dans **`/admin/cours/<id>`** puis publier.

---

## 5. Référence API (pour insertion programmatique ou débogage)

Toutes les routes exigent une session **staff** et la vérification Same-Origin (`Origin`).

### `POST /api/admin` — Création de Formation

```json
{
  "action": "create_course",
  "title": "Maîtriser TypeScript",
  "subtitle": "Des bases aux génériques",
  "domain": "Développement web",
  "technology": "TypeScript",
  "level": "Intermédiaire",
  "format": "Vidéo",
  "status": "Brouillon",
  "lifetimePriceFcfa": 15000
}
```

### `POST /api/admin` — Création de Renforcement UNCHK

```json
{
  "action": "create_renforcement_course",
  "title": "Programmation Web Avancée",
  "ueCode": "INF351",
  "semester": "S5",
  "level": "Intermédiaire",
  "credits": 5,
  "technology": "Informatique / Web",
  "subtitle": "Cours de renforcement pour l'UE INF351",
  "lessonTitle": "Introduction à l'UE INF351",
  "duration": "12:00",
  "videoUrl": "",
  "status": "Brouillon"
}
```

### `POST /api/admin/import-pdf` — Import PDF en 2 étapes

1. **Analyse** (`multipart/form-data`) : envoyer le champ `file` (PDF). Retourne `{ plan, modelUsed, uploadedResource }`.
2. **Extraction & création** (`application/json`) :

```json
{
  "storedFileName": "<uploadedResource.storedFileName>",
  "fileUrl": "<uploadedResource.fileUrl>",
  "fileName": "<uploadedResource.fileName>",
  "sizeLabel": "<uploadedResource.sizeLabel>",
  "kind": "reinforcement",
  "ueCode": "INF351",
  "semester": "S5",
  "splitMode": "two_lessons",
  "lifetimePriceFcfa": 0,
  "targetCourseId": null,
  "plan": { "...": "objet plan retourné à l'étape 1" }
}
```

Pour une **formation**, mettre `"kind": "training"` et omit/ignorer `ueCode` et `semester`.

### `POST /api/admin` — Synchronisation en masse vers Convex

Si des cours ont été ajoutés hors ligne ou avant activation de Convex :

```json
{
  "action": "sync_courses_to_convex"
}
```

Cette action envoie tous les cours de `store.courses` et `store.renforcementCourses` vers la mutation Convex `api.courseCatalog.upsertMany`.

---

## 6. Bonnes pratiques & dépannage

- **Visibilité côté étudiant** : seuls les cours au statut **`Publié`** sont retournés aux étudiants/visiteurs par `courseCatalog.listForServer`. Les brouillons ne sont visibles que par le staff.
- **Taille max d'un cours Convex** : `950 Ko` pour le JSON sérialisé d'un cours. Évitez d'embarquer des contenus textuels gigantesques dans un seul cours (privilégiez les ressources PDF liées par URL).
- **Vérifier la synchro** : sur un import PDF, vérifiez le champ `convexSynced: true` dans la réponse JSON. En cas de `false`, inspectez les logs serveur (`[course-catalog-sync]`) puis relancez `sync_courses_to_convex`.
