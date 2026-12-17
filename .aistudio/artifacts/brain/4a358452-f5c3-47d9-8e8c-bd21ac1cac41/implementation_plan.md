# Plan d'implémentation — Interfaces Admin et Parcours Formation Learnity

Ce plan complète l'ensemble des écrans et actions d'administration manquants (catalogue formations, éditeur chapitres/leçons/PDF, quiz, modération des avis, offres, suivi apprenants, export CSV et renforcement UNCHK) tout en corrigeant l'affichage, les redirections et la complétude du parcours formation côté apprenant.

## User Review & Critical Decisions

> [!IMPORTANT] Les choix validés lors de l'étape de clarification guident l'ensemble de l'architecture ci-dessous :

- **Périmètre administratif retenu** : Catalogue formations admin + éditeur complet (chapitres, leçons, quiz, ressources PDF), modération des avis + édition des quiz + gestion des offres/apprenants, gestion complète du renforcement UNCHK (filières, questions d'examen, séances live), et export comptable CSV des paiements avec fiche détaillée apprenant.
- **Périmètre formation retenu** : Correction des cours vides ou introuvables et des redirections `/formation`, enrichissement complet des formations E-commerce, IA et Design avec de vraies leçons, filtres dynamiques par catégorie/technologie + recherche améliorée, et vue programme complète sur chaque fiche cours et dans le lecteur de leçon.
- **Structure des formulaires d'édition** : Utilisation systématique de boutons et modales `shadcn/ui` (`Dialog`) cohérents avec la charte crème/encre/orange existante, sans quitter le contexte de travail.

---

## 1. Overview & Core Concept

- **Ce que cela apporte** : L'équipe pédagogique dispose d'un studio administratif complet où chaque bouton d'action (« Formations », « Modifier », « + Chapitre », « + Leçon ou quiz », « Ajouter une filière », « Exporter CSV », modération) déclenche une vraie interface reliée à la persistance serveur. Côté apprenant, chaque domaine du catalogue (Web, Mobile, IA, Web design, E-commerce) propose des cours structurés, filtrables dynamiquement et sans impasse de routage.
- **Public cible** :
  - *Administrateurs & formateurs Learnity* : création et maintenance du catalogue, suivi des apprenants, vérification et export des paiements, modération et préparation UNCHK.
  - *Apprenants & étudiants UNCHK* : navigation fluide du catalogue `/formations` ou `/formation` jusqu'au lecteur de leçon sans erreur d'affichage.
- **Valeur clé** : Suppression totale des actions factices ou tronquées côté admin et des pages vides ou redirigées par erreur côté formation.

---

## 2. User Experience & Visual Design

### Parcours clés

1. **Catalogue & Studio de cours Administrateur** :
   - Le lien latéral « Formations » ouvre le catalogue admin complet (recherche instantanée, filtres par domaine/statut, tableau complet sans limite à 6 cours, création via modale `Dialog`, actions Publier/Brouillon, Dupliquer, Ouvrir l'éditeur, Supprimer avec confirmation).
   - L'éditeur de cours affiche **tous les chapitres** et leçons, permet d'ajouter/renommer/supprimer des chapitres, ajouter/modifier/supprimer des leçons ou quiz (type, durée, extrait de code, exercice, vidéo), et gérer réellement les supports PDF/ZIP via modales `Dialog`.
2. **Gestion transversale (Quiz, Catégories, Apprenants, Offres, Paiements, Modération)** :
   - *Quiz* : Cliquer « Modifier » sur n'importe quel quiz le sélectionne dans l'éditeur (édition du seuil, XP, questions existantes, suppression de question, ajout sur le quiz actif, création d'un nouveau quiz).
   - *Apprenants & Paiements* : Recherche et filtre par statut, ouverture d'une modale fiche apprenant (progression, XP, droits actifs, octroi/retrait d'accès) et téléchargement d'un export CSV comptable des paiements.
   - *Offres & Modération* : Édition des tarifs/descriptions d'offres via modale `Dialog`, et onglet Modération unifiant réponses aux questions des leçons et validation/masquage des avis apprenants (synchronisé avec le compteur latéral).
3. **Renforcement UNCHK Admin** :
   - Création et édition de filières et d'UE directement dans le référentiel, ajout/suppression de questions probables d'examen et flashcards, et planification/mise à jour des séances live Google Meet avec ajout du lien replay.
4. **Parcours Formation Apprenant** :
   - Résolution dynamique des routes `/formation`, `/formation/...` et `/formations/...` sur l'état persisté (y compris les nouveaux cours créés en admin).
   - Chaque domaine (dont E-commerce, IA et Web design) dispose de cours avec chapitres, leçons consultables, aperçus, exercices et ressources.
   - Le catalogue génère ses filtres de technologies dynamiquement depuis les catégories actives et améliore la recherche multi-champs.
   - La fiche cours et le lecteur de leçon affichent un état explicite si un cours est introuvable ou en préparation (sans basculer silencieusement vers un autre cours) et exposent une vue liste/programme claire et complète.

### Identité visuelle & règles de composants

- **Direction esthétique** : Préservation fidèle de l'identité éditoriale Learnity claire et structurée, adossée à une console administrative sombre/crème haute lisibilité.
- **Palette & tokens** : Fond principal crème (`#FAF8F5` / `--background`), surfaces carte blanches (`#FFFFFF`) avec bordures fines (`#E8E5DE`), barre latérale et en-têtes studio encre (`#141413`), accent principal orange (`#FF5218` / `--primary`) et jaune éditorial (`#FCE068`), statuts sémantiques accompagnés de libellés texte explicites (vert `#1D9A56`, ambre `#B45309`, rouge `#D9383A`).
- **Typographie & hiérarchie** : `Plus Jakarta Sans` pour les titres et le corps de texte, `JetBrains Mono` avec chiffres tabulaires (`tabular-nums`) pour les montants FCFA, compteurs de leçons, références de paiement et extraits de code.
- **Composants shadcn/ui & rythme** : Modales `Dialog` pour toute création/édition structurée, `Table` dense à bordures fines, `Select`, `Tabs`, `Input`, `Textarea`, `Button`, `Badge`, `Card` sans imbrication excessive et avec cibles interactives $\ge 40\text{px}$.
- **Retours interactifs** : Notifications toast `sonner` immédiates sur chaque enregistrement, validation en ligne dans les modales, états vides explicites avec bouton d'action principal et gestion propre des états de chargement.

---

## 3. Key Product Decisions & Trade-Offs

- **Décision 1 : Catalogue formations admin dédié plutôt qu'un accès direct à un seul cours**
  - *Approche choisie* : Créer une vue catalogue dédiée pour le lien « Formations » de la console admin tout en conservant l'accès rapide depuis le tableau d'indicateurs.
  - *Pourquoi* : Un administrateur doit pouvoir retrouver, filtrer et gérer l'ensemble du catalogue (dont les brouillons et nouveaux cours) avant d'ouvrir le studio d'édition d'un cours précis.
  - *Alternative écartée* : Laisser un sélecteur caché dans l'éditeur d'un seul cours, ce qui masque la vue d'ensemble du catalogue.

- **Décision 2 : Modales `shadcn/ui` (`Dialog`) contextuelles pour toutes les éditions**
  - *Approche choisie* : Ouvrir des modales `Dialog` dédiées pour ajouter/modifier chapitres, leçons, PDF, questions d'examen, séances live, offres et fiches apprenants.
  - *Pourquoi* : Conserve la vue liste ou la structure du cours visible en arrière-plan tout en offrant des formulaires spacieux et validés.
  - *Alternative écartée* : Multiplier des pages de sous-formulaires séparées qui cassent le fil d'édition.

- **Décision 3 : Résolution serveur dynamique des URLs `/formation` et `/formations`**
  - *Approche choisie* : Lire l'état serveur persisté lors des redirections et recherches de cours au lieu de dépendre uniquement du jeu de données initial statique.
  - *Pourquoi* : Garantit que les formations créées ou renommées depuis l'admin fonctionnent immédiatement sur toutes les variantes d'URL.
  - *Alternative écartée* : Rester sur une liste statique figée au build.

---

## 4. Technical Architecture & Data Strategy

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    Couche Persistance & État Serveur                    │
│  Store persisté (Cours, Chapitres, Leçons, Quiz, Filières/UE, Lives,   │
│  Questions probables, Avis, Paiements, Apprenants, Journal d'audit)     │
└───────────────┬─────────────────────────────────────────┬───────────────┘
                │                                         │
                ▼                                         ▼
┌───────────────────────────────┐         ┌───────────────────────────────┐
│   Routes & API Serveur        │         │  Redirections & SEO Formation │
│  • API État & Mutations Admin │         │  • Résolution dynamique des   │
│    (validation stricte, URLs  │         │    slugs / id (/formation/*)  │
│     sécurisées, audit logs)   │         │  • Garde-fou cours inconnu ou │
│  • Route Export CSV comptable │         │    en préparation             │
│    (échappement formules CSV) │         └───────────────┬───────────────┘
└───────────────┬───────────────┘                         │
                │                                         │
                ▼                                         ▼
┌───────────────────────────────┐         ┌───────────────────────────────┐
│   Console Admin (shadcn/ui)   │         │  Espace Formation Apprenant   │
│  • Indicateurs & Paiements    │         │  • Catalogue filtrable par    │
│  • Catalogue Formations Admin │         │    catégories dynamiques      │
│  • Studio Cours complet       │         │  • Fiches E-commerce/IA/Figma │
│  • Renforcement UNCHK CRUD    │         │    enrichies avec leçons      │
│  • Gestion & Modales Dialog   │         │  • Fiche cours + Programme +  │
└───────────────────────────────┘         │    Lecteur de leçon complet   │
                                          └───────────────────────────────┘
```

- **Modèle de données & état** : Extension des mutations serveur pour supporter le cycle de vie complet (CRUD) des cours, chapitres, leçons, ressources PDF/ZIP, quiz et questions, offres, avis modérés, filières/UE, questions probables, séances live et accès apprenants, avec recalibrage automatique des compteurs (`lessonCount`, `quizCount`) et journalisation dans `auditLogs`.
- **Sécurité & fiabilité des routes** :
  - Validation stricte des types et champs obligatoires sur chaque action d'administration avant persistance, avec restriction des liens Meet/Replay aux schémas `https:` / `http:` valides.
  - Échappement systématique des champs texte lors de la génération de l'export CSV comptable afin d'éviter toute interprétation de formule dans les tableurs.
  - Vérification cohérente des droits de session et rendu d'états d'erreur/vide explicites sans fuite d'informations internes.
- **Mapping interactif clé** :
  - *Catalogue Admin* → filtrage/recherche instantanée + création/duplication/suppression/statut via API → mise à jour réactive du catalogue et des pages publiques.
  - *Studio Cours* → sélection de n'importe quel chapitre/leçon + modales d'édition → recalcul des compteurs et persistance immédiate.
  - *Catalogue & Lecteur Formation* → filtres dynamiques générés depuis `categories` + ouverture fiable des nouvelles formations E-commerce, IA et Design jusqu'aux onglets Résumé, Exercice, Ressources, Questions et Programme complet.
