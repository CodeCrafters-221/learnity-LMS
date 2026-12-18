# Course Project Workspace (« IDE Fil Rouge ») — Spécification de Design

**Date :** 2026-12-18  
**Projet :** Learnity LMS  
**Sujet :** Continuité du code étudiant entre les sections d'un cours (projets fil rouge type *Cora*), dossier multi-fichiers léger et expérience Split-Screen / Plein écran unifiée.

---

## 1. Problème constaté

1. **Absence de persistance dans l'IDE de cours** (`app/cours/[slug]/lecons/[lessonId]/exercice/page.tsx`) : les fichiers (`html`, `css`, `js`) n'existaient qu'en mémoire React (`useState`). `Ctrl+S` rafraîchissait uniquement l'aperçu Live Server sans rien sauvegarder.
2. **Écrasement destructif entre sections** (`lib/core/lesson-workspace.ts`) : `resolveLessonWorkspace()` remplaçait tout le fichier par le dernier bloc de code trouvé dans la leçon courante. Dans un projet fil rouge comme *Cora*, où chaque section ajoute une brique au projet existant, l'étudiant perdait tout le code écrit aux sections précédentes.
3. **Rupture de lecture** : cliquer sur « Tester dans l'IDE » quittait la page de cours vers `/exercice`, masquant les explications et les autres extraits de code de la section.

---

## 2. Architecture cible

### 2.1. Dossier virtuel unique par `{étudiant × cours}` (`CourseProjectWorkspace`)
Chaque étudiant possède un espace de travail unique pour un cours donné (`courseId` / `courseSlug`), représentant le dossier du projet fil rouge (ex. `cora/`).

```ts
export type ProjectFileLanguage = 'html' | 'css' | 'javascript' | 'typescript';

export interface CourseWorkspaceFile {
  path: string; // ex. "index.html", "catalogue.html", "css/style.css", "js/app.js"
  language: ProjectFileLanguage;
  content: string;
  updatedAt: string;
}

export interface CourseProjectWorkspace {
  courseId: string;
  courseSlug: string;
  projectFolder: string;
  files: CourseWorkspaceFile[];
  activeFilePath: string;
  previewEntryPath: string;
  lastLessonId?: string;
  previousSnapshot?: {
    label: string;
    createdAt: string;
    files: CourseWorkspaceFile[];
  } | null;
  updatedAt: string;
}
```

**Contraintes de sécurité et de simplicité :**
- Maximum **20 fichiers** par espace de cours.
- Maximum **48 000 caractères** (48 Ko) par fichier.
- Chemins relatifs normalisés sans `..`, extensions supportées : `.html`, `.htm`, `.css`, `.js`, `.ts`.
- Le fichier d'entrée principal `index.html` ne peut pas être supprimé.

---

### 2.2. Triple couche de persistance & Auto-save

1. **Cache instantané `localStorage`** (`learnity:course-workspace:<userKey>:<courseSlug>`) : écriture synchrone dès la saisie pour survivre à un rafraîchissement, changement d'onglet ou mode invité.
2. **Synchronisation serveur `/api/lab` & `ServerStore`** (`store.courseWorkspaces`) : auto-save debouncé (800 ms) + sauvegarde immédiate sur `Ctrl+S` ou navigation inter-leçons.
3. **Table Convex `courseWorkspaces`** (`convex/schema.ts` + `convex/courseWorkspaces.ts`) :
   - Index `by_user_course` (`['userId', 'courseSlug']`) et `by_user` (`['userId']`).
   - Mutations `saveMyCourseWorkspace` et `restoreMyPreviousSnapshot`, query `listMyCourseWorkspaces` branchée dans `ConvexAppProvider` pour la réactivité temps réel multi-onglets.
   - Si le cache `localStorage` a un `updatedAt` plus récent que le serveur (ex. fermeture brusque avant la fin du debounce réseau), le client réconcilie en gardant la version la plus récente et la pousse au serveur.

---

### 2.3. Règle « Zéro écrasement » & Intégration des codes de chaque section

- **Initialisation (première visite du cours)** : si aucun `CourseProjectWorkspace` n'existe encore pour ce cours, le dossier est amorcé à partir des fichiers initiaux extraits de la première section du cours (ou du gabarit de départ `index.html`, `style.css`, `script.js`).
- **Sections suivantes (Section 2, 3, 4…)** :
  - L'IDE charge **exclusivement les fichiers sauvegardés de l'étudiant**.
  - Tous les blocs de code de la leçon actuelle sont extraits par `extractLessonCodeSnippets(lesson)` avec détection du langage et suggestion de fichier cible (ex. `catalogue.html`, `style.css`, `script.js`).
  - Dans le panneau **« Extraits de la section »** de l'IDE, chaque extrait offre :
    1. **Insérer dans l'éditeur** (à la position du curseur dans le fichier correspondant, ou **Créer le fichier** si l'extrait cible un fichier qui n'existe pas encore dans le dossier).
    2. **Copier**.
    3. **Remplacer le fichier (Checkpoint)** : sauvegarde d'abord l'état complet actuel de l'étudiant dans `previousSnapshot`, puis applique le code du cours. Un bandeau *« Restaurer ma version précédente »* permet d'annuler à tout moment.

---

### 2.4. Live Server multi-fichiers & Navigation inter-pages

`buildMultiFilePreviewDocument()` assemble à la volée la page HTML sélectionnée (`previewEntryPath`, par défaut `index.html`) :
- Résout et injecte en inline les `<link rel="stylesheet" href="...">` correspondant aux fichiers `.css` du dossier virtuel (et inclut également les feuilles CSS globales du dossier si la page est un fragment HTML sans `<head>`).
- Résout et injecte les `<script src="...">` correspondant aux fichiers `.js` et `.ts` (transpilés) du dossier virtuel, précédés du pont `console` (`postMessage`).
- Intercepte dans l'iframe les clics sur les liens relatifs `<a href="catalogue.html">` et envoie un événement `navigate` au parent afin de basculer `previewEntryPath` sur `catalogue.html` comme un véritable serveur Live Server local.

---

### 2.5. Composant unifié `CourseProjectIde` : Split-Screen en leçon & Plein écran

- **`components/lab/CourseProjectIde.tsx`** : composant IDE autonome (mode `layout="split"` ou `layout="fullscreen"`).
- **Dans `app/cours/[slug]/lecons/[lessonId]/page.tsx`** :
  - Bouton **« IDE du projet (Fil rouge) »** dans l'en-tête d'actions de la leçon.
  - Les boutons **« Tester dans l'IDE »** / **« Ouvrir dans l'IDE »** de `LessonBlocksRenderer` ouvrent directement le panneau Split-Screen à droite de la leçon (sur grand écran) et pré-sélectionnent l'extrait cliqué dans le panneau « Extraits de la section », avec un lien vers le mode Plein écran.
- **Dans `app/cours/[slug]/lecons/[lessonId]/exercice/page.tsx`** :
  - Rend `CourseProjectIde` en mode `layout="fullscreen"`, connecté au même hook `useCourseWorkspace`, avec un onglet **« Cours & Extraits »** donnant accès au résumé, aux consignes d'atelier et à tous les blocs de code de la section.
