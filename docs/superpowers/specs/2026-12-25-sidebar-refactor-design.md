# Refactoring des sidebars Apprenant et Admin

**Date :** 2026-12-25  
**Périmètre :** `LearnerShell.tsx` (espace apprenant) et `AdminShell.tsx` (espace administration)

## 1. Problème

Les deux sidebars actuelles empilent trop d'éléments verticaux (~18 éléments chacune : liens de navigation, en-têtes de sections, champ de filtre, bannière d'alerte, carte profil et 4 actions en pied de page). Cela impose un défilement vertical interne (avec barre masquée `no-scrollbar`) sur les écrans portables standards et nuit à la lisibilité UX.

## 2. Objectifs & Contraintes

- **Zéro scroll vertical** sur écran portable standard (720–900px de hauteur).
- **100 % des routes existantes conservées** sans changement d'URL ni suppression de fonctionnalité.
- **Architecture UX et technique unifiée** entre les deux sidebars (thème clair Apprenant, thème sombre Admin).
- **Mode réduit (`78px`) réellement utilisable** sans avoir à déplier toute la sidebar.
- **Navigation mobile préservée** (barre basse Apprenant + tiroirs `Sheet` réutilisant le nouveau menu).

## 3. Architecture de l'information

### Sidebar Apprenant (`LearnerShell`) — 5 entrées + 1 Popover Compte

1. **Tableau de bord** (`/tableau-de-bord`) — lien direct
2. **Apprendre** *(groupe repliable)*
   - Mes cours (`/mes-cours`)
   - Mes quiz (`/mes-quiz`)
   - Catalogue (`/formations`)
   - Mon semestre UNCHK (`/renforcement/mon-semestre`)
3. **Pratique** *(groupe repliable)*
   - Pratique & Code (`/pratique`)
   - Projets guidés (`/projets`)
   - Mon portfolio (`/portfolio`)
   - Certificats (`/certificats`)
4. **Assistant IA** *(groupe repliable, badge `IA`)*
   - Tuteur IA (`/tuteur-ia`)
   - Parcours & Analyse (`/parcours-ia`)
5. **Communauté** *(groupe repliable)*
   - Discussions (`/communaute`)
   - Classement (`/classement`)
- **Pied de page (Popover Compte)** : carte unique Avatar + Nom + XP/Streak → menu flottant contenant `Mon profil` (`/profil`), `Abonnement` (`/abonnement`), `ThemeToggle`, `Déconnexion`.

### Sidebar Admin (`AdminShell`) — 6 entrées + 1 Popover Compte

1. **Indicateurs** (`/admin`) — lien direct
2. **Formations** (`/admin/formations`, actif aussi sur `/admin/cours/*`) — lien direct
3. **Renforcement** (`/admin/renforcement`) — lien direct
4. **Pratique & Projets** (`/admin/pratique`, actif aussi sur `/admin/pratique/*`) — lien direct
5. **Contenu** *(groupe repliable)*
   - Quiz & questions (`/admin/gestion?tab=quiz`)
   - Catégories (`/admin/gestion?tab=categories`)
   - Offres & tarifs (`/admin/gestion?tab=offres`)
   - Blog (`/admin/gestion?tab=blog`)
6. **Suivi & Communauté** *(groupe repliable, badge cumulé `payments + moderation`)*
   - Utilisateurs (`/admin/gestion?tab=apprenants`)
   - Paiements (`/admin/gestion?tab=paiements`, badge `payments`)
   - Modération (`/admin/gestion?tab=moderation`, badge `moderation`)
   - Communauté (`/admin/gestion?tab=communaute`)
- **Allègement** : suppression du champ de filtre permanent et de la bannière d'alerte redondante en haut de la sidebar admin.
- **Pied de page (Popover Admin)** : carte unique Avatar + Nom + Rôle → menu flottant contenant `ThemeToggle`, `Site public` (`/`), `Vue apprenant` (`/tableau-de-bord`), `Déconnexion`.

## 4. Interactions & Comportement

- **Accordéon exclusif** : un seul groupe ouvert à la fois. Au changement de route (`pathname` / `activeTab`), le groupe parent de la route active s'ouvre automatiquement ; ouvrir un autre groupe referme le précédent.
- **Indicateur de groupe actif refermé** : si l'utilisateur ferme manuellement le groupe contenant la page active, le bouton parent conserve un style accentué discret.
- **Mode réduit (`78px`)** : seules les icônes de premier niveau et l'avatar sont affichés. Cliquer sur l'icône d'un groupe ouvre un **Popover latéral (`@base-ui/react/popover`, `side="right"`)** avec le titre du groupe et ses sous-liens cliquables.
- **Popover Compte** : basé sur `@base-ui/react/popover`, s'ouvre vers le haut (`side="top"`) en mode étendu / mobile, et vers la droite (`side="right"`) en mode réduit.

## 5. Architecture Technique

| Fichier | Responsabilité |
| --- | --- |
| `lib/navigation/types.ts` | Types partagés (`SidebarLinkItem`, `SidebarGroupItem`, `SidebarNavEntry`, `SidebarBadgeMap`). |
| `lib/navigation/matcher.ts` | Fonctions pures `isSidebarLinkActive`, `isSidebarGroupActive`, `findActiveGroupId`, `getGroupBadgeCount`. |
| `lib/navigation/learner-nav.ts` | Configuration de l'arbre de navigation Apprenant. |
| `lib/navigation/admin-nav.ts` | Configuration de l'arbre de navigation Admin. |
| `components/layout/SidebarNav.tsx` | Rendu partagé (`surface="light" \| "dark"`) : accordéon exclusif, badges, popovers en mode réduit, accessibilité. |
| `components/layout/SidebarAccountMenu.tsx` | Carte profil/admin + popover compte partagé (`surface="light" \| "dark"`). |
| `components/layout/LearnerShell.tsx` | Utilise `SidebarNav` + `SidebarAccountMenu` (desktop + drawer mobile). |
| `components/layout/AdminShell.tsx` | Utilise `SidebarNav` + `SidebarAccountMenu` (desktop + drawer mobile), auth admin inchangée. |

## 6. Vérification

- Tests unitaires sur `lib/navigation/matcher.ts` couvrant toutes les routes Apprenant et Admin (routes exactes, sous-routes `/admin/cours/*`, query tabs `/admin/gestion?tab=*`, calcul des badges agrégés).
- Vérification TypeScript (`npx tsc --noEmit`) et suite de tests existante.
