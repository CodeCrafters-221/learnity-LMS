import type {
  CodingChallenge,
  CodingExercise,
  GuidedProject,
  StudentPortfolioProfile,
} from '../core/lab-types';

export const CODING_EXERCISES: CodingExercise[] = [
  {
    id: 'ex_html_carte_profil',
    slug: 'html-carte-profil-semantique',
    title: 'Carte profil sémantique HTML5',
    description:
      'Construis une carte de profil accessible utilisant des balises HTML5 sémantiques et une hiérarchie claire.',
    category: 'HTML/CSS',
    primaryLanguage: 'html',
    difficulty: 'Débutant',
    durationMinutes: 15,
    xpReward: 30,
    courseSlug: 'html-css-premier-site',
    chapterId: 'hc_ch1',
    lessonId: 'hc_l2',
    objectives: [
      'Utiliser les balises sémantiques <main>, <article> et <header>',
      'Structurer un titre principal <h1> et une liste de compétences <ul>',
      'Fournir un lien d’action accessible avec un texte explicite',
    ],
    instructions: [
      'Dans index.html, entoure la carte d’une balise <main> puis d’un <article class="profile-card">.',
      'Ajoute un <h1> contenant le nom du développeur (ex: Aminata Diallo).',
      'Ajoute une liste <ul> avec au moins deux compétences <li> (HTML, CSS, JS...).',
      'Ajoute un lien <a href="#projets">Voir mes projets</a>.',
    ],
    validationCriteria: [
      'Balise <main> et <article> présentes',
      'Un titre <h1> non vide',
      'Au moins 2 éléments <li> dans une liste <ul>',
      'Lien d’action <a> vers #projets',
    ],
    starterFiles: {
      html: `<!-- Complète la structure sémantique ci-dessous -->
<div class="profile-card">
  <p>Aminata Diallo · Développeuse Web</p>
</div>`,
      css: `body {
  font-family: system-ui, sans-serif;
  background: #FAF8F5;
  color: #141413;
  padding: 24px;
}
.profile-card {
  max-width: 420px;
  background: #FFFFFF;
  border: 1px solid #E8E5DE;
  border-radius: 16px;
  padding: 24px;
}`,
      js: '',
      ts: '',
    },
    tests: [
      {
        id: 't_main',
        label: 'Présence de la balise <main>',
        kind: 'html_contains',
        regexPattern: '<main[^>]*>[\\s\\S]*</main>',
        hint: 'Enveloppe ta carte dans <main>...</main>.',
      },
      {
        id: 't_article',
        label: 'Carte encapsulée dans <article>',
        kind: 'html_contains',
        regexPattern: '<article[^>]*>[\\s\\S]*</article>',
        hint: 'Remplace <div class="profile-card"> par <article class="profile-card">.',
      },
      {
        id: 't_h1',
        label: 'Titre principal <h1> défini',
        kind: 'html_contains',
        regexPattern: '<h1[^>]*>[^<]+</h1>',
        hint: 'Utilise <h1>Aminata Diallo</h1> pour le titre principal.',
      },
      {
        id: 't_ul_li',
        label: 'Liste <ul> avec au moins 2 compétences <li>',
        kind: 'html_contains',
        regexPattern: '<ul[^>]*>[\\s\\S]*<li[^>]*>[\\s\\S]*<li[^>]*>[\\s\\S]*</ul>',
        hint: 'Ajoute <ul><li>HTML5</li><li>CSS3</li></ul>.',
      },
    ],
    solutionFiles: {
      html: `<main>
  <article class="profile-card">
    <header>
      <h1>Aminata Diallo</h1>
      <p>Développeuse Front-end · Dakar</p>
    </header>
    <ul>
      <li>HTML5 & Accessibilité</li>
      <li>CSS Flexbox & Grid</li>
      <li>JavaScript ES2024</li>
    </ul>
    <a href="#projets">Voir mes projets</a>
  </article>
</main>`,
      css: `body {
  font-family: system-ui, sans-serif;
  background: #FAF8F5;
  color: #141413;
  padding: 24px;
}
.profile-card {
  max-width: 420px;
  background: #FFFFFF;
  border: 1px solid #E8E5DE;
  border-radius: 16px;
  padding: 24px;
}`,
      js: '',
      ts: '',
    },
    solutionExplanation:
      'Les balises <main> et <article> donnent du sens au document pour les lecteurs d’écran et les moteurs de recherche, tandis que <h1> hiérarchise clairement le sujet de la carte.',
    isPublished: true,
  },
  {
    id: 'ex_css_grid_galerie',
    slug: 'css-grille-responsive-flexbox-grid',
    title: 'Grille de cours responsive en CSS Grid',
    description:
      'Mets en page 3 cartes de formation avec CSS Grid et Flexbox pour aligner parfaitement titres, descriptions et boutons.',
    category: 'HTML/CSS',
    primaryLanguage: 'css',
    difficulty: 'Débutant',
    durationMinutes: 20,
    xpReward: 35,
    courseSlug: 'html-css-premier-site',
    chapterId: 'hc_ch2',
    lessonId: 'hc_l4',
    objectives: [
      'Créer une grille multi-colonnes avec display: grid et grid-template-columns',
      'Espacer les cartes proprement avec gap',
      'Aligner le contenu interne en colonne avec display: flex',
    ],
    instructions: [
      'Sur la classe .course-grid, active display: grid et configure grid-template-columns avec repeat(auto-fit, minmax(180px, 1fr)).',
      'Ajoute un espacement gap: 16px entre les cartes.',
      'Sur .course-card, utilise display: flex et flex-direction: column pour aligner le contenu.',
    ],
    validationCriteria: [
      'display: grid défini sur .course-grid',
      'grid-template-columns responsive configuré',
      'gap défini pour l’espacement',
      'display: flex utilisé sur .course-card',
    ],
    starterFiles: {
      html: `<section class="course-grid">
  <article class="course-card">
    <h2>HTML & CSS</h2>
    <p>Structure et mise en page moderne.</p>
    <button type="button">Ouvrir</button>
  </article>
  <article class="course-card">
    <h2>JavaScript</h2>
    <p>Logique et manipulation du DOM.</p>
    <button type="button">Ouvrir</button>
  </article>
  <article class="course-card">
    <h2>TypeScript</h2>
    <p>Typage statique et sécurité.</p>
    <button type="button">Ouvrir</button>
  </article>
</section>`,
      css: `body {
  font-family: system-ui, sans-serif;
  background: #FAF8F5;
  padding: 20px;
}
.course-grid {
  /* À compléter : display: grid, grid-template-columns, gap */
}
.course-card {
  background: #FFFFFF;
  border: 1px solid #E8E5DE;
  border-radius: 14px;
  padding: 16px;
}
.course-card button {
  margin-top: auto;
  background: #FF5218;
  color: white;
  border: none;
  padding: 8px 12px;
  border-radius: 8px;
  font-weight: 600;
}`,
      js: '',
      ts: '',
    },
    tests: [
      {
        id: 't_grid',
        label: 'display: grid activé',
        kind: 'css_contains',
        regexPattern: 'display\\s*:\\s*grid',
        hint: 'Ajoute display: grid; dans .course-grid.',
      },
      {
        id: 't_cols',
        label: 'grid-template-columns configuré',
        kind: 'css_contains',
        regexPattern: 'grid-template-columns\\s*:',
        hint: 'Définis grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));',
      },
      {
        id: 't_gap',
        label: 'Espacement gap défini',
        kind: 'css_contains',
        regexPattern: 'gap\\s*:',
        hint: 'Ajoute gap: 16px; dans .course-grid.',
      },
      {
        id: 't_flex',
        label: 'display: flex sur les cartes',
        kind: 'css_contains',
        regexPattern: 'display\\s*:\\s*flex',
        hint: 'Ajoute display: flex; flex-direction: column; dans .course-card.',
      },
    ],
    solutionFiles: {
      html: `<section class="course-grid">
  <article class="course-card">
    <h2>HTML & CSS</h2>
    <p>Structure et mise en page moderne.</p>
    <button type="button">Ouvrir</button>
  </article>
  <article class="course-card">
    <h2>JavaScript</h2>
    <p>Logique et manipulation du DOM.</p>
    <button type="button">Ouvrir</button>
  </article>
  <article class="course-card">
    <h2>TypeScript</h2>
    <p>Typage statique et sécurité.</p>
    <button type="button">Ouvrir</button>
  </article>
</section>`,
      css: `body {
  font-family: system-ui, sans-serif;
  background: #FAF8F5;
  padding: 20px;
}
.course-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 16px;
}
.course-card {
  display: flex;
  flex-direction: column;
  background: #FFFFFF;
  border: 1px solid #E8E5DE;
  border-radius: 14px;
  padding: 16px;
}
.course-card button {
  margin-top: auto;
  background: #FF5218;
  color: white;
  border: none;
  padding: 8px 12px;
  border-radius: 8px;
  font-weight: 600;
}`,
      js: '',
      ts: '',
    },
    solutionExplanation:
      'CSS Grid gère la structure bidimensionnelle de la galerie avec repeat(auto-fit, minmax(...)), pendant que Flexbox aligne verticalement le bouton en bas de chaque carte via margin-top: auto.',
    isPublished: true,
  },
  {
    id: 'ex_js_fonctions_panier',
    slug: 'js-calcul-total-panier-fcfa',
    title: 'Calculateur de panier en FCFA',
    description:
      'Écris deux fonctions JavaScript pures pour calculer le sous-total d’un panier et appliquer une remise étudiante.',
    category: 'JavaScript',
    primaryLanguage: 'javascript',
    difficulty: 'Débutant',
    durationMinutes: 20,
    xpReward: 40,
    courseSlug: 'javascript-moderne-bases',
    chapterId: 'js_ch1',
    lessonId: 'js_l2',
    objectives: [
      'Parcourir un tableau d’objets avec Array.prototype.reduce',
      'Valider les paramètres et arrondir les montants entiers en FCFA',
      'Tester ses fonctions avec console.log',
    ],
    instructions: [
      'Implémente calculerSousTotal(articles) qui reçoit un tableau d’objets { prix, quantite } et retourne la somme totale.',
      'Implémente appliquerRemise(montant, pourcentage) qui retourne le montant arrondi après remise (entre 0 et 100%).',
      'Affiche un exemple avec console.log.',
    ],
    validationCriteria: [
      'calculerSousTotal([]) retourne 0',
      'calculerSousTotal([{ prix: 5000, quantite: 2 }, { prix: 2500, quantite: 1 }]) retourne 12500',
      'appliquerRemise(10000, 20) retourne 8000',
    ],
    starterFiles: {
      html: `<div id="app">Ouvre la console ci-dessous pour vérifier tes calculs.</div>`,
      css: `body { font-family: system-ui, sans-serif; padding: 16px; }`,
      js: `function calculerSousTotal(articles) {
  // Retourne la somme de (prix * quantite)
  return 0;
}

function appliquerRemise(montant, pourcentage) {
  // Retourne le montant après remise arrondi à l'entier le plus proche
  return montant;
}

console.log('Test panier :', calculerSousTotal([{ prix: 5000, quantite: 2 }]));`,
      ts: '',
    },
    tests: [
      {
        id: 't_fn_exist',
        label: 'Les fonctions calculerSousTotal et appliquerRemise existent',
        kind: 'js_eval',
        assertionCode:
          "typeof calculerSousTotal === 'function' && typeof appliquerRemise === 'function'",
        hint: 'Vérifie que les noms exacts calculerSousTotal et appliquerRemise sont conservés.',
      },
      {
        id: 't_empty',
        label: 'calculerSousTotal([]) retourne 0',
        kind: 'js_eval',
        assertionCode: 'calculerSousTotal([]) === 0',
        hint: 'Utilise reduce avec une valeur initiale de 0.',
      },
      {
        id: 't_sum',
        label: 'calculerSousTotal calcule correctement prix * quantite',
        kind: 'js_eval',
        assertionCode:
          'calculerSousTotal([{ prix: 5000, quantite: 2 }, { prix: 2500, quantite: 1 }]) === 12500',
        hint: 'Additionne item.prix * item.quantite pour chaque article.',
      },
      {
        id: 't_remise',
        label: 'appliquerRemise(10000, 20) retourne 8000',
        kind: 'js_eval',
        assertionCode: 'appliquerRemise(10000, 20) === 8000 && appliquerRemise(5000, 0) === 5000',
        hint: 'Calcule Math.round(montant * (1 - pourcentage / 100)).',
      },
    ],
    solutionFiles: {
      html: `<div id="app">Calculateur FCFA prêt.</div>`,
      css: `body { font-family: system-ui, sans-serif; padding: 16px; }`,
      js: `function calculerSousTotal(articles) {
  if (!Array.isArray(articles)) return 0;
  return articles.reduce((total, item) => {
    return total + Number(item.prix || 0) * Number(item.quantite || 0);
  }, 0);
}

function appliquerRemise(montant, pourcentage) {
  const taux = Math.min(100, Math.max(0, pourcentage));
  return Math.round(montant * (1 - taux / 100));
}

console.log('Sous-total :', calculerSousTotal([{ prix: 5000, quantite: 2 }, { prix: 2500, quantite: 1 }]));
console.log('Avec remise 20% :', appliquerRemise(12500, 20));`,
      ts: '',
    },
    solutionExplanation:
      'reduce() accumule les montants en une passe avec une valeur initiale à 0. Borner le pourcentage entre 0 et 100 évite toute remise négative ou supérieure au prix initial.',
    isPublished: true,
  },
  {
    id: 'ex_js_filtrage_etudiants',
    slug: 'js-filtrage-etudiants-admis',
    title: 'Filtrer et classer les étudiants admis',
    description:
      'Manipule un tableau de résultats universitaires avec filter, map et sort pour extraire les étudiants admis.',
    category: 'JavaScript',
    primaryLanguage: 'javascript',
    difficulty: 'Intermédiaire',
    durationMinutes: 25,
    xpReward: 45,
    courseSlug: 'javascript-moderne-bases',
    chapterId: 'js_ch1',
    lessonId: 'js_l3',
    objectives: [
      'Filtrer les étudiants ayant une moyenne >= 10',
      'Trier par ordre décroissant sans muter le tableau d’origine',
      'Formater les noms des lauréats',
    ],
    instructions: [
      'Écris extraireAdmis(etudiants) qui prend [{ nom, moyenne }] et retourne un nouveau tableau des noms des étudiants avec moyenne >= 10, triés de la meilleure moyenne à la plus basse.',
      'Ne modifie pas le tableau passé en paramètre (copie avec [...]).',
    ],
    validationCriteria: [
      'Seuls les étudiants avec moyenne >= 10 sont inclus',
      'Tri décroissant par moyenne',
      'Tableau original non muté',
    ],
    starterFiles: {
      html: `<p>Résultats UNCHK · L3 IDA</p>`,
      css: '',
      js: `function extraireAdmis(etudiants) {
  // À compléter avec filter, sort et map
  return [];
}

const sample = [
  { nom: 'Moussa', moyenne: 9.5 },
  { nom: 'Fatou', moyenne: 15.2 },
  { nom: 'Ibrahima', moyenne: 12.8 },
];
console.log(extraireAdmis(sample));`,
      ts: '',
    },
    tests: [
      {
        id: 't_filter_sort',
        label: 'Filtre >= 10 et trie par moyenne décroissante',
        kind: 'js_eval',
        assertionCode:
          'JSON.stringify(extraireAdmis([{nom:"A",moyenne:9},{nom:"B",moyenne:12},{nom:"C",moyenne:16},{nom:"D",moyenne:10}])) === JSON.stringify(["C","B","D"])',
        hint: 'Enchaîne .filter((e) => e.moyenne >= 10).sort((a, b) => b.moyenne - a.moyenne).map((e) => e.nom)',
      },
      {
        id: 't_immut',
        label: 'Ne mute pas le tableau d’origine',
        kind: 'js_eval',
        assertionCode:
          '(() => { const orig = [{nom:"X",moyenne:11},{nom:"Y",moyenne:14}]; extraireAdmis(orig); return orig[0].nom === "X"; })()',
        hint: 'filter() crée déjà un nouveau tableau avant sort().',
      },
    ],
    solutionFiles: {
      html: `<p>Résultats UNCHK · L3 IDA</p>`,
      css: '',
      js: `function extraireAdmis(etudiants) {
  return etudiants
    .filter((etudiant) => etudiant.moyenne >= 10)
    .sort((a, b) => b.moyenne - a.moyenne)
    .map((etudiant) => etudiant.nom);
}

const sample = [
  { nom: 'Moussa', moyenne: 9.5 },
  { nom: 'Fatou', moyenne: 15.2 },
  { nom: 'Ibrahima', moyenne: 12.8 },
];
console.log('Admis :', extraireAdmis(sample));`,
      ts: '',
    },
    solutionExplanation:
      'filter() retourne un nouveau tableau sans toucher à l’original, sort() ordonne par moyenne décroissante, et map() extrait uniquement la propriété nom.',
    isPublished: true,
  },
  {
    id: 'ex_ts_interfaces_cours',
    slug: 'typescript-interfaces-et-progression',
    title: 'Interfaces TypeScript & suivi de progression',
    description:
      'Type un module de formation avec des interfaces TypeScript strictes et calcule le taux de complétion.',
    category: 'TypeScript',
    primaryLanguage: 'typescript',
    difficulty: 'Intermédiaire',
    durationMinutes: 25,
    xpReward: 50,
    courseSlug: 'javascript-moderne-bases',
    chapterId: 'js_ch1',
    lessonId: 'js_l4',
    objectives: [
      'Déclarer une interface LessonItem avec id, title, durationMinutes et completed',
      'Typer les paramètres et le retour de computeCompletionRate',
      'Gérer proprement le cas d’une liste vide (retourner 0)',
    ],
    instructions: [
      'Définis l’interface LessonItem.',
      'Implémente computeCompletionRate(lessons: LessonItem[]): number qui retourne le pourcentage arrondi de leçons complétées.',
      'Implémente getRemainingMinutes(lessons: LessonItem[]): number qui somme la durée des leçons non terminées.',
    ],
    validationCriteria: [
      'TypeScript compile sans erreur',
      'computeCompletionRate([]) retourne 0',
      'computeCompletionRate retourne 50 quand 1 leçon sur 2 est terminée',
      'getRemainingMinutes additionne uniquement les leçons non terminées',
    ],
    starterFiles: {
      html: `<p>Module TypeScript · Suivi typé</p>`,
      css: '',
      js: '',
      ts: `interface LessonItem {
  id: string;
  title: string;
  durationMinutes: number;
  completed: boolean;
}

function computeCompletionRate(lessons: LessonItem[]): number {
  // À implémenter
  return 0;
}

function getRemainingMinutes(lessons: LessonItem[]): number {
  // À implémenter
  return 0;
}

const demoLessons: LessonItem[] = [
  { id: 'l1', title: 'Types primitifs', durationMinutes: 15, completed: true },
  { id: 'l2', title: 'Interfaces', durationMinutes: 20, completed: false },
];
console.log('Taux :', computeCompletionRate(demoLessons), '%');`,
    },
    tests: [
      {
        id: 't_empty_ts',
        label: 'Liste vide gérée sans NaN',
        kind: 'js_eval',
        assertionCode: 'computeCompletionRate([]) === 0 && getRemainingMinutes([]) === 0',
        hint: 'Vérifie if (lessons.length === 0) return 0;',
      },
      {
        id: 't_rate_ts',
        label: 'computeCompletionRate calcule le pourcentage arrondi',
        kind: 'js_eval',
        assertionCode:
          'computeCompletionRate([{id:"1",title:"A",durationMinutes:10,completed:true},{id:"2",title:"B",durationMinutes:20,completed:false}]) === 50',
        hint: 'Math.round((doneCount / lessons.length) * 100)',
      },
      {
        id: 't_rem_ts',
        label: 'getRemainingMinutes somme les leçons restantes',
        kind: 'js_eval',
        assertionCode:
          'getRemainingMinutes([{id:"1",title:"A",durationMinutes:10,completed:true},{id:"2",title:"B",durationMinutes:25,completed:false},{id:"3",title:"C",durationMinutes:15,completed:false}]) === 40',
        hint: 'Filtre !l.completed puis additionne durationMinutes.',
      },
    ],
    solutionFiles: {
      html: `<p>Module TypeScript · Suivi typé</p>`,
      css: '',
      js: '',
      ts: `interface LessonItem {
  id: string;
  title: string;
  durationMinutes: number;
  completed: boolean;
}

function computeCompletionRate(lessons: LessonItem[]): number {
  if (lessons.length === 0) return 0;
  const doneCount = lessons.filter((lesson) => lesson.completed).length;
  return Math.round((doneCount / lessons.length) * 100);
}

function getRemainingMinutes(lessons: LessonItem[]): number {
  return lessons
    .filter((lesson) => !lesson.completed)
    .reduce((sum, lesson) => sum + lesson.durationMinutes, 0);
}

const demoLessons: LessonItem[] = [
  { id: 'l1', title: 'Types primitifs', durationMinutes: 15, completed: true },
  { id: 'l2', title: 'Interfaces', durationMinutes: 20, completed: false },
];
console.log('Taux :', computeCompletionRate(demoLessons), '%');
console.log('Minutes restantes :', getRemainingMinutes(demoLessons));`,
    },
    solutionExplanation:
      'Le contrat LessonItem garantit dès la compilation que chaque élément possède durationMinutes: number et completed: boolean, éliminant les erreurs de propriété manquante.',
    isPublished: true,
  },
  {
    id: 'ex_dom_compteur_interactif',
    slug: 'dom-compteur-interactions-clics',
    title: 'Compteur DOM interactif avec limites',
    description:
      'Connecte du JavaScript au DOM pour incrémenter, décrémenter et réinitialiser un compteur borné entre 0 et 10.',
    category: 'DOM',
    primaryLanguage: 'javascript',
    difficulty: 'Débutant',
    durationMinutes: 20,
    xpReward: 40,
    courseSlug: 'javascript-moderne-bases',
    chapterId: 'js_ch1',
    lessonId: 'js_l4',
    objectives: [
      'Sélectionner des éléments via document.getElementById',
      'Attacher des gestionnaires d’événements click',
      'Mettre à jour textContent sans injection HTML brute',
    ],
    instructions: [
      'Observe l’aperçu en direct à droite : le bouton + augmente le compteur jusqu’à 10 maximum.',
      'Le bouton - diminue le compteur jusqu’à 0 minimum.',
      'Implémente la fonction pure bornerValeur(n) utilisée par le compteur pour valider la logique.',
    ],
    validationCriteria: [
      'bornerValeur(n) borne entre 0 et 10',
      'Boutons + et - fonctionnels dans l’aperçu HTML',
      'Utilisation de textContent pour afficher la valeur',
    ],
    starterFiles: {
      html: `<div class="counter-box">
  <h2>Compteur de séances</h2>
  <p id="count-value">0</p>
  <div class="actions">
    <button id="dec-btn" type="button">- 1</button>
    <button id="inc-btn" type="button">+ 1</button>
    <button id="reset-btn" type="button">Réinitialiser</button>
  </div>
</div>`,
      css: `body { font-family: system-ui, sans-serif; padding: 20px; background: #FAF8F5; }
.counter-box { max-width: 320px; background: #fff; border: 1px solid #E8E5DE; border-radius: 16px; padding: 20px; text-align: center; }
#count-value { font-size: 2.5rem; font-weight: 800; margin: 12px 0; color: #FF5218; }
.actions { display: flex; gap: 8px; justify-content: center; }
button { padding: 8px 14px; border-radius: 10px; border: 1px solid #E8E5DE; background: #141413; color: #fff; cursor: pointer; font-weight: 600; }`,
      js: `function bornerValeur(valeur) {
  // Retourne valeur bornée entre 0 et 10
  return valeur;
}

if (typeof document !== 'undefined') {
  let count = 0;
  const display = document.getElementById('count-value');
  const incBtn = document.getElementById('inc-btn');
  const decBtn = document.getElementById('dec-btn');
  const resetBtn = document.getElementById('reset-btn');

  const render = () => {
    if (display) display.textContent = String(count);
  };

  incBtn?.addEventListener('click', () => {
    count = bornerValeur(count + 1);
    render();
  });
  decBtn?.addEventListener('click', () => {
    count = bornerValeur(count - 1);
    render();
  });
  resetBtn?.addEventListener('click', () => {
    count = 0;
    render();
  });
}`,
      ts: '',
    },
    tests: [
      {
        id: 't_borne_low',
        label: 'bornerValeur(-5) retourne 0',
        kind: 'js_eval',
        assertionCode: 'bornerValeur(-5) === 0',
        hint: 'Utilise Math.max(0, Math.min(10, valeur)).',
      },
      {
        id: 't_borne_high',
        label: 'bornerValeur(24) retourne 10',
        kind: 'js_eval',
        assertionCode: 'bornerValeur(24) === 10 && bornerValeur(6) === 6',
        hint: 'Math.min(10, valeur) plafonne à 10.',
      },
      {
        id: 't_dom_safe',
        label: 'Boutons #inc-btn et #dec-btn présents dans le HTML',
        kind: 'html_contains',
        regexPattern: 'id="inc-btn"[\\s\\S]*id="dec-btn"|id="dec-btn"[\\s\\S]*id="inc-btn"',
      },
    ],
    solutionFiles: {
      html: `<div class="counter-box">
  <h2>Compteur de séances</h2>
  <p id="count-value">0</p>
  <div class="actions">
    <button id="dec-btn" type="button">- 1</button>
    <button id="inc-btn" type="button">+ 1</button>
    <button id="reset-btn" type="button">Réinitialiser</button>
  </div>
</div>`,
      css: `body { font-family: system-ui, sans-serif; padding: 20px; background: #FAF8F5; }
.counter-box { max-width: 320px; background: #fff; border: 1px solid #E8E5DE; border-radius: 16px; padding: 20px; text-align: center; }
#count-value { font-size: 2.5rem; font-weight: 800; margin: 12px 0; color: #FF5218; }
.actions { display: flex; gap: 8px; justify-content: center; }
button { padding: 8px 14px; border-radius: 10px; border: 1px solid #E8E5DE; background: #141413; color: #fff; cursor: pointer; font-weight: 600; }`,
      js: `function bornerValeur(valeur) {
  return Math.max(0, Math.min(10, valeur));
}

if (typeof document !== 'undefined') {
  let count = 0;
  const display = document.getElementById('count-value');
  const incBtn = document.getElementById('inc-btn');
  const decBtn = document.getElementById('dec-btn');
  const resetBtn = document.getElementById('reset-btn');

  const render = () => {
    if (display) display.textContent = String(count);
  };

  incBtn?.addEventListener('click', () => {
    count = bornerValeur(count + 1);
    render();
  });
  decBtn?.addEventListener('click', () => {
    count = bornerValeur(count - 1);
    render();
  });
  resetBtn?.addEventListener('click', () => {
    count = 0;
    render();
  });
}`,
      ts: '',
    },
    solutionExplanation:
      'Séparer la règle métier pure bornerValeur() de la mise à jour DOM (textContent) rend l’interface testable automatiquement et prévient toute faille XSS.',
    isPublished: true,
  },
  {
    id: 'ex_react_carte_props',
    slug: 'react-carte-cours-props',
    title: 'React · Préparer et valider les props d’une carte de cours',
    description:
      'Écris la logique pure d’un composant React CarteCours (normalisation des props, badge de niveau et durée formatée), testable ici et exportable en 1 clic vers CodeSandbox.',
    category: 'React',
    primaryLanguage: 'javascript',
    difficulty: 'Débutant',
    durationMinutes: 15,
    xpReward: 45,
    courseSlug: 'react-zero-premiere-app',
    chapterId: 'react_ch1',
    lessonId: 'react_l3',
    objectives: [
      'Déstructurer des props avec des valeurs par défaut propres',
      'Calculer un libellé de badge en fonction du prix (Gratuit vs Premium)',
      'Retourner un objet de props immuable prêt pour le rendu JSX',
    ],
    instructions: [
      'Implémente formatCourseCardProps({ titre, duree, prixFcfa, niveau }) dans script.js.',
      'Applique les valeurs par défaut : niveau = "Débutant", prixFcfa = 0.',
      'Définis badge à "Gratuit" si prixFcfa <= 0, sinon "Premium".',
      'Retourne { titre: titre.trim(), duree, niveau, badge, estGratuit: prixFcfa <= 0 }.',
    ],
    validationCriteria: [
      'formatCourseCardProps nettoie les espaces autour du titre',
      'prixFcfa <= 0 retourne badge: "Gratuit" et estGratuit: true',
      'prixFcfa > 0 retourne badge: "Premium" et estGratuit: false',
      'niveau vaut "Débutant" par défaut',
    ],
    starterFiles: {
      html: '',
      css: `.carte {
  max-width: 420px;
  padding: 20px;
  border-radius: 16px;
  background: #ffffff;
  border: 1px solid #e8e5de;
}`,
      js: `// Logique de props pour un composant React <CarteCours />
function formatCourseCardProps(props) {
  // TODO : déstructurer avec valeurs par défaut et calculer badge + estGratuit
  return {
    titre: '',
    duree: '',
    niveau: '',
    badge: '',
    estGratuit: false,
  };
}

console.log(
  formatCourseCardProps({ titre: '  React Moderne ', duree: '4h30', prixFcfa: 0 })
);`,
      ts: '',
    },
    tests: [
      {
        id: 't_react_props_free',
        label: 'Un cours à 0 FCFA obtient le badge "Gratuit" et niveau "Débutant"',
        kind: 'js_eval',
        assertionCode: `(() => { const r = formatCourseCardProps({ titre: '  React Bases ', duree: '2h', prixFcfa: 0 }); return r.titre === 'React Bases' && r.badge === 'Gratuit' && r.estGratuit === true && r.niveau === 'Débutant'; })()`,
        hint: 'Utilise titre.trim() et des valeurs par défaut dans la déstructuration.',
      },
      {
        id: 't_react_props_premium',
        label: 'Un cours payant obtient le badge "Premium" et conserve son niveau',
        kind: 'js_eval',
        assertionCode: `(() => { const r = formatCourseCardProps({ titre: 'Hooks Avancés', duree: '3h', prixFcfa: 18000, niveau: 'Avancé' }); return r.badge === 'Premium' && r.estGratuit === false && r.niveau === 'Avancé' && r.duree === '3h'; })()`,
        hint: 'Vérifie que prixFcfa <= 0 décide du badge "Gratuit" vs "Premium".',
      },
      {
        id: 't_react_props_default_price',
        label: 'Si prixFcfa est omis, le cours est considéré gratuit',
        kind: 'js_eval',
        assertionCode: `(() => { const r = formatCourseCardProps({ titre: 'JSX', duree: '45m' }); return r.estGratuit === true && r.badge === 'Gratuit'; })()`,
        hint: 'Donne prixFcfa = 0 comme valeur par défaut.',
      },
    ],
    solutionFiles: {
      html: '',
      css: `.carte {
  max-width: 420px;
  padding: 20px;
  border-radius: 16px;
  background: #ffffff;
  border: 1px solid #e8e5de;
}`,
      js: `function formatCourseCardProps({
  titre = '',
  duree = '',
  prixFcfa = 0,
  niveau = 'Débutant',
} = {}) {
  const estGratuit = prixFcfa <= 0;
  return {
    titre: String(titre).trim(),
    duree,
    niveau,
    badge: estGratuit ? 'Gratuit' : 'Premium',
    estGratuit,
  };
}

console.log(
  formatCourseCardProps({ titre: '  React Moderne ', duree: '4h30', prixFcfa: 0 })
);`,
      ts: '',
    },
    solutionExplanation:
      'En React, garder les transformations de props dans une fonction pure rend les composants lisibles, prévisibles et simples à tester unitairement.',
    isPublished: true,
  },
  {
    id: 'ex_react_panier_reducer',
    slug: 'react-etat-panier-reducer',
    title: 'React · Reducer immuable de panier (useReducer)',
    description:
      'Conçois un reducer TypeScript immuable pour gérer un panier de formations React (ajout, incrément de quantité, suppression et total).',
    category: 'React',
    primaryLanguage: 'typescript',
    difficulty: 'Intermédiaire',
    durationMinutes: 25,
    xpReward: 60,
    courseSlug: 'react-zero-premiere-app',
    objectives: [
      'Typer un état et une union discriminée d’actions pour useReducer',
      'Mettre à jour un tableau sans jamais muter l’état précédent',
      'Calculer un sélecteur dérivé getCartTotal(items)',
    ],
    instructions: [
      'Implémente cartReducer(state, action) pour les actions ADD_ITEM, REMOVE_ITEM et CLEAR.',
      'Sur ADD_ITEM : si l’id existe déjà, incrémente qty de 1 ; sinon ajoute l’article avec qty: 1.',
      'Sur REMOVE_ITEM : retire l’article correspondant à action.id.',
      'Implémente getCartTotal(state) qui retourne la somme de price * qty.',
    ],
    validationCriteria: [
      'Aucun push() ou mutation directe sur state',
      'ADD_ITEM incrémente qty si le cours est déjà présent',
      'REMOVE_ITEM supprime proprement l’article ciblé',
      'getCartTotal calcule correctement le total en FCFA',
    ],
    starterFiles: {
      html: '',
      css: '',
      js: '',
      ts: `interface CartItem {
  id: string;
  title: string;
  price: number;
  qty: number;
}

type CartAction =
  | { type: 'ADD_ITEM'; item: { id: string; title: string; price: number } }
  | { type: 'REMOVE_ITEM'; id: string }
  | { type: 'CLEAR' };

function cartReducer(state: CartItem[], action: CartAction): CartItem[] {
  // TODO : gérer ADD_ITEM, REMOVE_ITEM et CLEAR de façon immuable
  return state;
}

function getCartTotal(state: CartItem[]): number {
  // TODO : retourner la somme de item.price * item.qty
  return 0;
}

const s1 = cartReducer([], {
  type: 'ADD_ITEM',
  item: { id: 'react', title: 'React Pro', price: 18000 },
});
console.log('Total:', getCartTotal(s1));`,
    },
    tests: [
      {
        id: 't_reducer_add',
        label: 'ADD_ITEM ajoute un nouvel article avec qty: 1 sans muter state',
        kind: 'js_eval',
        assertionCode: `(() => { const init = []; const next = cartReducer(init, { type: 'ADD_ITEM', item: { id: 'c1', title: 'React', price: 18000 } }); return init.length === 0 && next.length === 1 && next[0].qty === 1; })()`,
        hint: 'Retourne un nouveau tableau [...state, { ...action.item, qty: 1 }].',
      },
      {
        id: 't_reducer_increment',
        label: 'ADD_ITEM sur un id existant incrémente qty à 2',
        kind: 'js_eval',
        assertionCode: `(() => { const s1 = cartReducer([], { type: 'ADD_ITEM', item: { id: 'c1', title: 'React', price: 18000 } }); const s2 = cartReducer(s1, { type: 'ADD_ITEM', item: { id: 'c1', title: 'React', price: 18000 } }); return s2.length === 1 && s2[0].qty === 2 && getCartTotal(s2) === 36000; })()`,
        hint: 'Utilise state.map(...) pour retourner un nouvel objet { ...it, qty: it.qty + 1 }.',
      },
      {
        id: 't_reducer_remove_clear',
        label: 'REMOVE_ITEM et CLEAR mettent à jour le panier correctement',
        kind: 'js_eval',
        assertionCode: `(() => { const s1 = [{ id: 'a', title: 'A', price: 5000, qty: 1 }, { id: 'b', title: 'B', price: 10000, qty: 2 }]; const s2 = cartReducer(s1, { type: 'REMOVE_ITEM', id: 'a' }); const s3 = cartReducer(s2, { type: 'CLEAR' }); return s2.length === 1 && getCartTotal(s2) === 20000 && s3.length === 0; })()`,
        hint: 'Utilise state.filter((i) => i.id !== action.id) pour REMOVE_ITEM et [] pour CLEAR.',
      },
    ],
    solutionFiles: {
      html: '',
      css: '',
      js: '',
      ts: `interface CartItem {
  id: string;
  title: string;
  price: number;
  qty: number;
}

type CartAction =
  | { type: 'ADD_ITEM'; item: { id: string; title: string; price: number } }
  | { type: 'REMOVE_ITEM'; id: string }
  | { type: 'CLEAR' };

function cartReducer(state: CartItem[], action: CartAction): CartItem[] {
  switch (action.type) {
    case 'ADD_ITEM': {
      const exists = state.some((i) => i.id === action.item.id);
      if (exists) {
        return state.map((i) =>
          i.id === action.item.id ? { ...i, qty: i.qty + 1 } : i
        );
      }
      return [...state, { ...action.item, qty: 1 }];
    }
    case 'REMOVE_ITEM':
      return state.filter((i) => i.id !== action.id);
    case 'CLEAR':
      return [];
    default:
      return state;
  }
}

function getCartTotal(state: CartItem[]): number {
  return state.reduce((sum, item) => sum + item.price * item.qty, 0);
}

const s1 = cartReducer([], {
  type: 'ADD_ITEM',
  item: { id: 'react', title: 'React Pro', price: 18000 },
});
console.log('Total:', getCartTotal(s1));`,
    },
    solutionExplanation:
      'React détecte les changements d’état par comparaison de référence : retourner de nouveaux tableaux/objets via map, filter et spread garantit des re-rendus fiables avec useReducer.',
    isPublished: true,
  },
  {
    id: 'ex_nextjs_metadata_seo',
    slug: 'nextjs-generate-metadata-seo',
    title: 'Next.js · Construire generateMetadata dynamique (SEO)',
    description:
      'Implémente la fonction de métadonnées d’une page cours Next.js App Router : titre canonique, description tronquée à 160 caractères et noIndex sur les brouillons.',
    category: 'Next.js',
    primaryLanguage: 'typescript',
    difficulty: 'Intermédiaire',
    durationMinutes: 20,
    xpReward: 55,
    courseSlug: 'nextjs-site-pro-rapide',
    chapterId: 'nx_ch1',
    lessonId: 'nx_l1',
    objectives: [
      'Structurer un objet Metadata conforme à Next.js App Router',
      'Limiter automatiquement la meta description à 160 caractères',
      'Empêcher l’indexation Google des cours non publiés (robots.index = false)',
    ],
    instructions: [
      'Implémente buildCourseMetadata(course) dans main.ts.',
      'Le champ title doit être "${course.title} | Learnity".',
      'Tronque course.summary à 160 caractères maximum (si > 160, coupe à 157 caractères + "...").',
      'Ajoute robots: { index: course.published, follow: course.published } et alternates.canonical = "https://learnity.sn/cours/" + course.slug.',
    ],
    validationCriteria: [
      'title formaté avec le suffixe " | Learnity"',
      'description tronquée proprement à 160 caractères max',
      'robots.index vaut false pour un brouillon',
      'URL canonique générée depuis course.slug',
    ],
    starterFiles: {
      html: '',
      css: '',
      js: '',
      ts: `interface CourseSeoInput {
  slug: string;
  title: string;
  summary: string;
  published: boolean;
}

function buildCourseMetadata(course: CourseSeoInput) {
  // TODO : retourner { title, description, alternates: { canonical }, robots: { index, follow } }
  return {
    title: '',
    description: '',
    alternates: { canonical: '' },
    robots: { index: false, follow: false },
  };
}

console.log(
  buildCourseMetadata({
    slug: 'nextjs-site-pro-rapide',
    title: 'Next.js : un site pro et rapide',
    summary: 'App Router, Server Components et SEO.',
    published: true,
  })
);`,
    },
    tests: [
      {
        id: 't_next_meta_published',
        label: 'Titre, URL canonique et robots corrects pour un cours publié',
        kind: 'js_eval',
        assertionCode: `(() => { const m = buildCourseMetadata({ slug: 'nextjs-pro', title: 'Next.js Pro', summary: 'Guide complet.', published: true }); return m.title === 'Next.js Pro | Learnity' && m.description === 'Guide complet.' && m.alternates.canonical === 'https://learnity.sn/cours/nextjs-pro' && m.robots.index === true && m.robots.follow === true; })()`,
        hint: 'Vérifie le format exact du titre et de alternates.canonical.',
      },
      {
        id: 't_next_meta_draft',
        label: 'Un cours brouillon bloque l’indexation (robots.index === false)',
        kind: 'js_eval',
        assertionCode: `(() => { const m = buildCourseMetadata({ slug: 'draft', title: 'Brouillon', summary: 'Test', published: false }); return m.robots.index === false && m.robots.follow === false; })()`,
        hint: 'Passe course.published directement à index et follow.',
      },
      {
        id: 't_next_meta_truncate',
        label: 'Une description de plus de 160 caractères est tronquée avec "..."',
        kind: 'js_eval',
        assertionCode: `(() => { const long = 'a'.repeat(200); const m = buildCourseMetadata({ slug: 'long', title: 'Long', summary: long, published: true }); return m.description.length === 160 && m.description.endsWith('...'); })()`,
        hint: 'Si summary.length > 160, retourne summary.slice(0, 157) + "...".',
      },
    ],
    solutionFiles: {
      html: '',
      css: '',
      js: '',
      ts: `interface CourseSeoInput {
  slug: string;
  title: string;
  summary: string;
  published: boolean;
}

function buildCourseMetadata(course: CourseSeoInput) {
  const cleanSummary = course.summary.trim();
  const description =
    cleanSummary.length > 160
      ? cleanSummary.slice(0, 157) + '...'
      : cleanSummary;

  return {
    title: \`\${course.title.trim()} | Learnity\`,
    description,
    alternates: {
      canonical: \`https://learnity.sn/cours/\${course.slug}\`,
    },
    robots: {
      index: course.published,
      follow: course.published,
    },
  };
}

console.log(
  buildCourseMetadata({
    slug: 'nextjs-site-pro-rapide',
    title: 'Next.js : un site pro et rapide',
    summary: 'App Router, Server Components et SEO.',
    published: true,
  })
);`,
    },
    solutionExplanation:
      'Dans Next.js App Router, isoler la construction de Metadata dans un helper pur permet de réutiliser les mêmes règles SEO et de les tester avant le déploiement.',
    isPublished: true,
  },
  {
    id: 'ex_nextjs_route_handler',
    slug: 'nextjs-route-handler-validation',
    title: 'Next.js · Route Handler API : validation & statuts HTTP',
    description:
      'Implémente la logique d’un Route Handler Next.js (POST /api/lessons) : validation du payload JSON, gestion des erreurs 400 et réponse 201 normalisée.',
    category: 'Next.js',
    primaryLanguage: 'typescript',
    difficulty: 'Intermédiaire',
    durationMinutes: 25,
    xpReward: 65,
    courseSlug: 'nextjs-site-pro-rapide',
    objectives: [
      'Valider les champs obligatoires côté serveur avant toute écriture en base',
      'Retourner des codes HTTP sémantiques (400 Bad Request, 201 Created)',
      'Normaliser un slug URL propre à partir du titre',
    ],
    instructions: [
      'Implémente handleCreateLesson(payload) dans main.ts.',
      'Si title (après trim) fait moins de 3 caractères, retourne { status: 400, body: { error: "Titre trop court" } }.',
      'Si durationMin n’est pas un nombre entre 1 et 180, retourne { status: 400, body: { error: "Durée invalide" } }.',
      'Sinon retourne { status: 201, body: { title: cleanTitle, slug, durationMin } } avec un slug en minuscules séparé par des tirets.',
    ],
    validationCriteria: [
      'Rejet 400 si le titre est vide ou < 3 caractères',
      'Rejet 400 si durationMin <= 0 ou > 180',
      'Statut 201 avec slug propre pour un payload valide',
    ],
    starterFiles: {
      html: '',
      css: '',
      js: '',
      ts: `interface CreateLessonPayload {
  title?: unknown;
  durationMin?: unknown;
}

function handleCreateLesson(payload: CreateLessonPayload) {
  // TODO : valider title et durationMin puis retourner { status, body }
  return { status: 500, body: { error: 'Non implémenté' } };
}

console.log(handleCreateLesson({ title: 'Server Actions', durationMin: 15 }));`,
    },
    tests: [
      {
        id: 't_next_api_valid',
        label: 'Payload valide retourne 201 avec titre nettoyé et slug normalisé',
        kind: 'js_eval',
        assertionCode: `(() => { const res = handleCreateLesson({ title: '  Server Actions Next  ', durationMin: 20 }); return res.status === 201 && res.body.title === 'Server Actions Next' && res.body.slug === 'server-actions-next' && res.body.durationMin === 20; })()`,
        hint: 'Normalise le slug avec toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").',
      },
      {
        id: 't_next_api_short_title',
        label: 'Un titre trop court retourne 400',
        kind: 'js_eval',
        assertionCode: `(() => { const res = handleCreateLesson({ title: 'ab', durationMin: 10 }); return res.status === 400 && Boolean(res.body.error); })()`,
        hint: 'Vérifie typeof payload?.title === "string" && payload.title.trim().length >= 3.',
      },
      {
        id: 't_next_api_bad_duration',
        label: 'Une durée hors [1, 180] retourne 400',
        kind: 'js_eval',
        assertionCode: `(() => { const r1 = handleCreateLesson({ title: 'Routing', durationMin: 0 }); const r2 = handleCreateLesson({ title: 'Routing', durationMin: 300 }); return r1.status === 400 && r2.status === 400; })()`,
        hint: 'Vérifie typeof durationMin === "number" && Number.isFinite(durationMin) && durationMin >= 1 && durationMin <= 180.',
      },
    ],
    solutionFiles: {
      html: '',
      css: '',
      js: '',
      ts: `interface CreateLessonPayload {
  title?: unknown;
  durationMin?: unknown;
}

function handleCreateLesson(payload: CreateLessonPayload) {
  const cleanTitle =
    typeof payload?.title === 'string' ? payload.title.trim() : '';
  if (cleanTitle.length < 3) {
    return { status: 400, body: { error: 'Titre trop court' } };
  }

  const durationMin = payload?.durationMin;
  if (
    typeof durationMin !== 'number' ||
    !Number.isFinite(durationMin) ||
    durationMin < 1 ||
    durationMin > 180
  ) {
    return { status: 400, body: { error: 'Durée invalide' } };
  }

  const slug = cleanTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  return {
    status: 201,
    body: {
      title: cleanTitle,
      slug,
      durationMin,
    },
  };
}

console.log(handleCreateLesson({ title: 'Server Actions', durationMin: 15 }));`,
    },
    solutionExplanation:
      'Extraire la validation d’un Route Handler (app/api/.../route.ts) dans une fonction pure permet de tester les cas limites 400/201 sans démarrer de serveur HTTP.',
    isPublished: true,
  },
];

export const CODING_CHALLENGES: CodingChallenge[] = [
  {
    id: 'ch_fizzbuzz_dakar',
    slug: 'defi-fizzbuzz-learnity',
    title: 'Défi FizzBuzz Dakar',
    description:
      'Génère une suite de 1 à n où les multiples de 3 deviennent "Learn", ceux de 5 "Code" et ceux de 15 "LearnCode".',
    primaryLanguage: 'javascript',
    difficulty: 'Débutant',
    estimatedMinutes: 15,
    xpReward: 60,
    tags: ['Algorithme', 'Boucles', 'Modulo'],
    objectives: [
      'Gérer les conditions composées dans le bon ordre (multiple de 15 en premier)',
      'Retourner un tableau de chaînes de caractères',
    ],
    instructions: [
      'Écris fizzBuzzLearnity(n) retournant un tableau de taille n.',
      'Pour chaque i de 1 à n : "LearnCode" si divisible par 3 et 5, "Learn" si divisible par 3, "Code" si divisible par 5, sinon String(i).',
    ],
    validationCriteria: [
      'fizzBuzzLearnity(0) retourne []',
      'fizzBuzzLearnity(5) retourne ["1", "2", "Learn", "4", "Code"]',
      'Le 15e élément vaut "LearnCode"',
    ],
    starterFiles: {
      html: '<p>Défi algorithmique : FizzBuzz Dakar</p>',
      css: '',
      js: `function fizzBuzzLearnity(n) {
  const result = [];
  // À compléter
  return result;
}
console.log(fizzBuzzLearnity(15));`,
      ts: '',
    },
    tests: [
      {
        id: 'c_fb_0',
        label: 'n = 0 retourne []',
        kind: 'js_eval',
        assertionCode: 'JSON.stringify(fizzBuzzLearnity(0)) === "[]"',
      },
      {
        id: 'c_fb_5',
        label: 'Séquence correcte jusqu’à 5',
        kind: 'js_eval',
        assertionCode:
          'JSON.stringify(fizzBuzzLearnity(5)) === JSON.stringify(["1","2","Learn","4","Code"])',
      },
      {
        id: 'c_fb_15',
        label: 'Indice 14 (nombre 15) vaut "LearnCode"',
        kind: 'js_eval',
        assertionCode: 'fizzBuzzLearnity(15)[14] === "LearnCode"',
      },
    ],
    solutionFiles: {
      html: '<p>Défi algorithmique : FizzBuzz Dakar</p>',
      css: '',
      js: `function fizzBuzzLearnity(n) {
  const result = [];
  for (let i = 1; i <= n; i += 1) {
    if (i % 15 === 0) result.push('LearnCode');
    else if (i % 3 === 0) result.push('Learn');
    else if (i % 5 === 0) result.push('Code');
    else result.push(String(i));
  }
  return result;
}`,
      ts: '',
    },
    solutionExplanation:
      'Tester i % 15 === 0 avant i % 3 et i % 5 empêche la branche % 3 d’intercepter les multiples communs comme 15 ou 30.',
    isPublished: true,
  },
  {
    id: 'ch_validateur_senegal',
    slug: 'defi-validateur-telephone-senegal',
    title: 'Validateur de numéro mobile (+221)',
    description:
      'Écris un validateur robuste pour vérifier et normaliser un numéro Wave / Orange Money au Sénégal.',
    primaryLanguage: 'javascript',
    difficulty: 'Intermédiaire',
    estimatedMinutes: 20,
    xpReward: 75,
    tags: ['Regex', 'Validation', 'Chaînes'],
    objectives: [
      'Nettoyer espaces, tirets et indicatif +221 ou 00221',
      'Vérifier les préfixes opérateurs sénégalais (70, 75, 76, 77, 78)',
    ],
    instructions: [
      'Écris estNumeroSenegalValide(input) qui retourne true si le numéro contient exactement 9 chiffres commençant par 70, 75, 76, 77 ou 78 (après suppression des espaces, tirets et préfixe +221 / 00221).',
      'Retourne false pour toute autre saisie.',
    ],
    validationCriteria: [
      'Accepte "77 123 45 67" et "+221 78-900-11-22"',
      'Refuse "71 123 45 67" ou un numéro trop court',
    ],
    starterFiles: {
      html: '<p>Validateur mobile Sénégal (+221)</p>',
      css: '',
      js: `function estNumeroSenegalValide(input) {
  // À implémenter
  return false;
}`,
      ts: '',
    },
    tests: [
      {
        id: 'c_sn_valid',
        label: 'Accepte les formats 77/78/76/70 valides',
        kind: 'js_eval',
        assertionCode:
          'estNumeroSenegalValide("77 123 45 67") === true && estNumeroSenegalValide("+221 78-900-11-22") === true && estNumeroSenegalValide("00221761112233") === true',
      },
      {
        id: 'c_sn_invalid',
        label: 'Rejette les préfixes invalides et chaînes courtes',
        kind: 'js_eval',
        assertionCode:
          'estNumeroSenegalValide("71 123 45 67") === false && estNumeroSenegalValide("77123") === false && estNumeroSenegalValide("") === false',
      },
    ],
    solutionFiles: {
      html: '<p>Validateur mobile Sénégal (+221)</p>',
      css: '',
      js: `function estNumeroSenegalValide(input) {
  if (typeof input !== 'string') return false;
  let cleaned = input.replace(/[\\s\\-.()]/g, '');
  if (cleaned.startsWith('+221')) cleaned = cleaned.slice(4);
  else if (cleaned.startsWith('00221')) cleaned = cleaned.slice(5);
  return /^(70|75|76|77|78)\\d{7}$/.test(cleaned);
}`,
      ts: '',
    },
    solutionExplanation:
      'Normaliser la chaîne avant d’appliquer une expression régulière ancrée (^...$) simplifie le motif et évite les contournements par caractères séparateurs.',
    isPublished: true,
  },
  {
    id: 'ch_ts_moyenne_unchk',
    slug: 'defi-ts-bulletin-semestre-unchk',
    title: 'Calculateur de bulletin pondéré (TypeScript)',
    description:
      'Calcule la moyenne pondérée par crédits d’un semestre UNCHK et attribue la mention académique.',
    primaryLanguage: 'typescript',
    difficulty: 'Intermédiaire',
    estimatedMinutes: 25,
    xpReward: 85,
    tags: ['TypeScript', 'Algorithme', 'UNCHK'],
    objectives: [
      'Manipuler des types Union littéraux pour les mentions',
      'Calculer une moyenne pondérée exacte à 2 décimales',
    ],
    instructions: [
      'Implémente calculerBulletin(ues: UeNote[]) qui retourne { moyenne: number; mention: string; valide: boolean }.',
      'Moyenne = somme(note * credits) / somme(credits), arrondie à 2 décimales.',
      'Mention : >= 16 "Très Bien", >= 14 "Bien", >= 12 "Assez Bien", >= 10 "Passable", sinon "Ajourné".',
    ],
    validationCriteria: [
      'Calcul pondéré exact',
      'Attribution de la mention conforme',
      'valide est true si moyenne >= 10',
    ],
    starterFiles: {
      html: '<p>Bulletin pondéré TypeScript</p>',
      css: '',
      js: '',
      ts: `interface UeNote {
  code: string;
  note: number;
  credits: number;
}

interface BulletinResult {
  moyenne: number;
  mention: 'Très Bien' | 'Bien' | 'Assez Bien' | 'Passable' | 'Ajourné';
  valide: boolean;
}

function calculerBulletin(ues: UeNote[]): BulletinResult {
  // À compléter
  return { moyenne: 0, mention: 'Ajourné', valide: false };
}`,
    },
    tests: [
      {
        id: 'c_ts_bien',
        label: 'Moyenne pondérée et mention Bien',
        kind: 'js_eval',
        assertionCode:
          '(() => { const r = calculerBulletin([{code:"INF351",note:16,credits:6},{code:"INF352",note:12,credits:4}]); return r.moyenne === 14.4 && r.mention === "Bien" && r.valide === true; })()',
      },
      {
        id: 'c_ts_ajourne',
        label: 'Gère le cas Ajourné et liste vide',
        kind: 'js_eval',
        assertionCode:
          'calculerBulletin([{code:"UE1",note:8,credits:5}]).mention === "Ajourné" && calculerBulletin([]).moyenne === 0',
      },
    ],
    solutionFiles: {
      html: '<p>Bulletin pondéré TypeScript</p>',
      css: '',
      js: '',
      ts: `interface UeNote {
  code: string;
  note: number;
  credits: number;
}

interface BulletinResult {
  moyenne: number;
  mention: 'Très Bien' | 'Bien' | 'Assez Bien' | 'Passable' | 'Ajourné';
  valide: boolean;
}

function calculerBulletin(ues: UeNote[]): BulletinResult {
  const totalCredits = ues.reduce((sum, u) => sum + u.credits, 0);
  if (totalCredits <= 0) {
    return { moyenne: 0, mention: 'Ajourné', valide: false };
  }
  const weightedSum = ues.reduce((sum, u) => sum + u.note * u.credits, 0);
  const moyenne = Math.round((weightedSum / totalCredits) * 100) / 100;
  let mention: BulletinResult['mention'] = 'Ajourné';
  if (moyenne >= 16) mention = 'Très Bien';
  else if (moyenne >= 14) mention = 'Bien';
  else if (moyenne >= 12) mention = 'Assez Bien';
  else if (moyenne >= 10) mention = 'Passable';
  return { moyenne, mention, valide: moyenne >= 10 };
}`,
    },
    solutionExplanation:
      'La somme des crédits sert de dénominateur commun et doit être vérifiée (> 0) avant division. L’arrondi Math.round(x * 100) / 100 évite les imprécisions flottantes.',
    isPublished: true,
  },
  {
    id: 'ch_js_palindromes_mots',
    slug: 'defi-analyseur-frequence-mots',
    title: 'Analyseur de fréquence de mots',
    description:
      'Compte les occurrences de chaque mot dans un texte en ignorant la casse et la ponctuation.',
    primaryLanguage: 'javascript',
    difficulty: 'Avancé',
    estimatedMinutes: 25,
    xpReward: 100,
    tags: ['Objet', 'Algorithme', 'Texte'],
    objectives: [
      'Normaliser un texte en minuscules sans ponctuation',
      'Construire un dictionnaire de fréquences sans prototype pollué',
    ],
    instructions: [
      'Écris compterMots(texte) qui retourne un objet { mot: nombre }.',
      'Ignore la casse (ex: "Code" et "code" sont le même mot) et la ponctuation.',
      'Retourne {} si la chaîne est vide.',
    ],
    validationCriteria: [
      'compterMots("") retourne {}',
      'Casse et ponctuation ignorées',
      'Compte exact de chaque occurrence',
    ],
    starterFiles: {
      html: '<p>Analyseur de fréquence de mots</p>',
      css: '',
      js: `function compterMots(texte) {
  // Retourne un objet { mot: occurrences }
  return {};
}`,
      ts: '',
    },
    tests: [
      {
        id: 'c_words_empty',
        label: 'Chaîne vide retourne {}',
        kind: 'js_eval',
        assertionCode: 'JSON.stringify(compterMots("   ")) === "{}"',
      },
      {
        id: 'c_words_count',
        label: 'Compte exact sans sensibilité à la casse',
        kind: 'js_eval',
        assertionCode:
          '(() => { const res = compterMots("Code, learn code! Learn."); return res.code === 2 && res.learn === 2; })()',
      },
    ],
    solutionFiles: {
      html: '<p>Analyseur de fréquence de mots</p>',
      css: '',
      js: `function compterMots(texte) {
  const clean = String(texte || '').toLowerCase().trim();
  if (!clean) return {};
  const tokens = clean.match(/[a-zàâäéèêëïîôöùûüç0-9]+/gi) || [];
  const counts = Object.create(null);
  for (const word of tokens) {
    const key = word.toLowerCase();
    counts[key] = (counts[key] || 0) + 1;
  }
  return Object.assign({}, counts);
}`,
      ts: '',
    },
    solutionExplanation:
      'Object.create(null) protège contre les collisions avec des mots réservés comme constructor ou toString pendant le comptage.',
    isPublished: true,
  },
  {
    id: 'ch_react_filtre_catalogue',
    slug: 'defi-react-filtre-catalogue',
    title: 'Défi React · Moteur de recherche & tri (useMemo)',
    description:
      'Implémente une fonction de filtrage multi-critères immuable conçue pour alimenter un useMemo() dans un catalogue React.',
    primaryLanguage: 'typescript',
    difficulty: 'Intermédiaire',
    estimatedMinutes: 25,
    xpReward: 85,
    tags: ['react', 'hooks', 'filtres', 'typescript'],
    objectives: [
      'Filtrer par recherche texte insensible à la casse (titre ou tag)',
      'Filtrer par niveau optionnel ("Débutant", "Intermédiaire", "Avancé")',
      'Trier par XP décroissant sans jamais muter le tableau initial',
    ],
    instructions: [
      'Implémente filterReactCatalog(items, filters) dans main.ts.',
      'Ne mute jamais items (crée toujours un nouveau tableau).',
      'Si filters.search est non vide, garde les éléments dont le titre ou un tag contient la recherche (insensible à la casse).',
      'Si filters.level est défini et différent de "tous", filtre sur item.level === filters.level.',
      'Trie le résultat par xp décroissant (puis titre alphabétique en cas d’égalité).',
    ],
    validationCriteria: [
      'Tableau source jamais muté',
      'Recherche insensible à la casse sur title et tags',
      'Filtre level optionnel respecté',
      'Tri décroissant par xp',
    ],
    starterFiles: {
      html: '',
      css: '',
      js: '',
      ts: `interface CatalogItem {
  id: string;
  title: string;
  level: 'Débutant' | 'Intermédiaire' | 'Avancé';
  tags: string[];
  xp: number;
}

interface CatalogFilters {
  search?: string;
  level?: 'tous' | 'Débutant' | 'Intermédiaire' | 'Avancé';
}

function filterReactCatalog(
  items: CatalogItem[],
  filters: CatalogFilters = {}
): CatalogItem[] {
  // TODO : filtrer et trier sans muter items
  return items;
}

console.log(
  filterReactCatalog(
    [
      { id: '1', title: 'React Hooks', level: 'Intermédiaire', tags: ['react'], xp: 60 },
      { id: '2', title: 'JSX Bases', level: 'Débutant', tags: ['react', 'jsx'], xp: 30 },
    ],
    { search: 'react' }
  )
);`,
    },
    tests: [
      {
        id: 't_ch_react_sort_immutable',
        label: 'Trie par XP décroissant sans muter le tableau source',
        kind: 'js_eval',
        assertionCode: `(() => { const src = [{ id: '1', title: 'B', level: 'Débutant', tags: ['react'], xp: 20 }, { id: '2', title: 'A', level: 'Débutant', tags: ['react'], xp: 80 }]; const out = filterReactCatalog(src); return src[0].id === '1' && out[0].id === '2' && out[1].id === '1'; })()`,
        hint: 'Utilise [...filtered].sort((a, b) => b.xp - a.xp || a.title.localeCompare(b.title)).',
      },
      {
        id: 't_ch_react_search_tags',
        label: 'Recherche insensible à la casse dans title et tags',
        kind: 'js_eval',
        assertionCode: `(() => { const src = [{ id: '1', title: 'Formulaires', level: 'Intermédiaire', tags: ['useState', 'react'], xp: 50 }, { id: '2', title: 'CSS Grid', level: 'Débutant', tags: ['css'], xp: 40 }]; const out = filterReactCatalog(src, { search: 'USESTATE' }); return out.length === 1 && out[0].id === '1'; })()`,
        hint: 'Teste item.title.toLowerCase().includes(q) || item.tags.some((t) => t.toLowerCase().includes(q)).',
      },
      {
        id: 't_ch_react_level',
        label: 'Filtre sur le niveau quand filters.level !== "tous"',
        kind: 'js_eval',
        assertionCode: `(() => { const src = [{ id: '1', title: 'A', level: 'Débutant', tags: [], xp: 20 }, { id: '2', title: 'B', level: 'Avancé', tags: [], xp: 90 }]; const out = filterReactCatalog(src, { level: 'Avancé' }); return out.length === 1 && out[0].id === '2'; })()`,
        hint: 'Ignore le filtre si !filters.level || filters.level === "tous".',
      },
    ],
    solutionFiles: {
      html: '',
      css: '',
      js: '',
      ts: `interface CatalogItem {
  id: string;
  title: string;
  level: 'Débutant' | 'Intermédiaire' | 'Avancé';
  tags: string[];
  xp: number;
}

interface CatalogFilters {
  search?: string;
  level?: 'tous' | 'Débutant' | 'Intermédiaire' | 'Avancé';
}

function filterReactCatalog(
  items: CatalogItem[],
  filters: CatalogFilters = {}
): CatalogItem[] {
  const query = (filters.search ?? '').trim().toLowerCase();
  const level = filters.level;

  return items
    .filter((item) => {
      if (level && level !== 'tous' && item.level !== level) {
        return false;
      }
      if (!query) return true;
      const inTitle = item.title.toLowerCase().includes(query);
      const inTags = item.tags.some((t) => t.toLowerCase().includes(query));
      return inTitle || inTags;
    })
    .sort((a, b) => b.xp - a.xp || a.title.localeCompare(b.title));
}

console.log(
  filterReactCatalog(
    [
      { id: '1', title: 'React Hooks', level: 'Intermédiaire', tags: ['react'], xp: 60 },
      { id: '2', title: 'JSX Bases', level: 'Débutant', tags: ['react', 'jsx'], xp: 30 },
    ],
    { search: 'react' }
  )
);`,
    },
    solutionExplanation:
      'filter() renvoie déjà une copie superficielle qu’on peut trier sans muter la prop items, ce qui rend la fonction idéale dans un useMemo() React.',
    isPublished: true,
  },
  {
    id: 'ch_nextjs_middleware_rbac',
    slug: 'defi-nextjs-middleware-rbac',
    title: 'Défi Next.js · Garde de routes Middleware & RBAC',
    description:
      'Écris la règle de décision d’un middleware Next.js qui protège les routes /admin et /tableau-de-bord selon la session et le rôle utilisateur.',
    primaryLanguage: 'typescript',
    difficulty: 'Avancé',
    estimatedMinutes: 30,
    xpReward: 110,
    tags: ['nextjs', 'middleware', 'sécurité', 'rbac'],
    objectives: [
      'Rediriger les visiteurs anonymes vers /connexion sur les routes privées',
      'Restreindre /admin aux rôles Admin et SuperAdmin uniquement',
      'Rediriger les utilisateurs déjà connectés qui visitent /connexion vers /tableau-de-bord',
    ],
    instructions: [
      'Implémente evaluateNextMiddleware(pathname, session) dans main.ts.',
      'Routes publiques : tout ce qui ne commence pas par /admin ou /tableau-de-bord est autorisé, sauf /connexion quand session !== null (redirige vers /tableau-de-bord).',
      'Si pathname commence par /tableau-de-bord et session === null → { action: "redirect", destination: "/connexion" }.',
      'Si pathname commence par /admin : si session === null → redirect "/connexion" ; si role n’est ni "Admin" ni "SuperAdmin" → redirect "/tableau-de-bord" ; sinon { action: "allow" }.',
    ],
    validationCriteria: [
      'Visiteur anonyme redirigé vers /connexion sur /admin et /tableau-de-bord',
      'Un Student sur /admin est redirigé vers /tableau-de-bord',
      'Un Admin sur /admin/cours est autorisé',
      'Un utilisateur connecté sur /connexion est redirigé vers /tableau-de-bord',
    ],
    starterFiles: {
      html: '',
      css: '',
      js: '',
      ts: `type UserRole = 'Student' | 'Instructor' | 'Admin' | 'SuperAdmin';

interface SessionInfo {
  userId: string;
  role: UserRole;
}

interface MiddlewareDecision {
  action: 'allow' | 'redirect';
  destination?: string;
}

function evaluateNextMiddleware(
  pathname: string,
  session: SessionInfo | null
): MiddlewareDecision {
  // TODO : implémenter les règles RBAC Next.js
  return { action: 'allow' };
}

console.log(evaluateNextMiddleware('/admin/cours', null));`,
    },
    tests: [
      {
        id: 't_mw_anon_private',
        label: 'Anonyme sur /tableau-de-bord ou /admin est redirigé vers /connexion',
        kind: 'js_eval',
        assertionCode: `(() => { const r1 = evaluateNextMiddleware('/tableau-de-bord', null); const r2 = evaluateNextMiddleware('/admin/cours', null); return r1.action === 'redirect' && r1.destination === '/connexion' && r2.action === 'redirect' && r2.destination === '/connexion'; })()`,
        hint: 'Vérifie pathname.startsWith("/tableau-de-bord") et pathname.startsWith("/admin").',
      },
      {
        id: 't_mw_student_admin',
        label: 'Un Student sur /admin est redirigé vers /tableau-de-bord',
        kind: 'js_eval',
        assertionCode: `(() => { const r = evaluateNextMiddleware('/admin', { userId: 'u1', role: 'Student' }); return r.action === 'redirect' && r.destination === '/tableau-de-bord'; })()`,
        hint: 'Seuls Admin et SuperAdmin peuvent accéder à /admin.',
      },
      {
        id: 't_mw_admin_allow',
        label: 'Un Admin sur /admin/pratique est autorisé',
        kind: 'js_eval',
        assertionCode: `(() => { const r = evaluateNextMiddleware('/admin/pratique', { userId: 'a1', role: 'Admin' }); return r.action === 'allow'; })()`,
        hint: 'Autorise Admin et SuperAdmin sur /admin*.',
      },
      {
        id: 't_mw_logged_login',
        label: 'Un utilisateur connecté sur /connexion est redirigé vers /tableau-de-bord',
        kind: 'js_eval',
        assertionCode: `(() => { const r = evaluateNextMiddleware('/connexion', { userId: 'u1', role: 'Student' }); return r.action === 'redirect' && r.destination === '/tableau-de-bord'; })()`,
        hint: 'Si pathname === "/connexion" && session, retourne redirect "/tableau-de-bord".',
      },
    ],
    solutionFiles: {
      html: '',
      css: '',
      js: '',
      ts: `type UserRole = 'Student' | 'Instructor' | 'Admin' | 'SuperAdmin';

interface SessionInfo {
  userId: string;
  role: UserRole;
}

interface MiddlewareDecision {
  action: 'allow' | 'redirect';
  destination?: string;
}

function evaluateNextMiddleware(
  pathname: string,
  session: SessionInfo | null
): MiddlewareDecision {
  if (pathname === '/connexion' && session) {
    return { action: 'redirect', destination: '/tableau-de-bord' };
  }

  if (pathname.startsWith('/admin')) {
    if (!session) {
      return { action: 'redirect', destination: '/connexion' };
    }
    if (session.role !== 'Admin' && session.role !== 'SuperAdmin') {
      return { action: 'redirect', destination: '/tableau-de-bord' };
    }
    return { action: 'allow' };
  }

  if (pathname.startsWith('/tableau-de-bord')) {
    if (!session) {
      return { action: 'redirect', destination: '/connexion' };
    }
    return { action: 'allow' };
  }

  return { action: 'allow' };
}

console.log(evaluateNextMiddleware('/admin/cours', null));`,
    },
    solutionExplanation:
      'Séparer la matrice de décision RBAC du middleware Next.js permet de couvrir tous les cas de sécurité (anonyme, rôle insuffisant, redirection post-login) par des tests automatisés rapides.',
    isPublished: true,
  },
];

export const GUIDED_PROJECTS: GuidedProject[] = [
  {
    id: 'proj_portfolio_personnel',
    slug: 'portfolio-personnel',
    title: 'Portfolio personnel développeur',
    tagline: 'Présente ton profil, tes compétences et tes meilleurs projets sur une page soignée.',
    description:
      'Crée ton site portfolio responsive avec section héro, grille de compétences, réalisations et formulaire de contact interactif.',
    difficulty: 'Débutant',
    estimatedHours: '2h',
    xpReward: 150,
    courseSlug: 'html-css-premier-site',
    unlockAfterPercent: 70,
    skills: ['HTML5', 'CSS Grid', 'Responsive', 'JavaScript'],
    accentVariant: 'dark',
    objectives: [
      'Structurer un portfolio complet avec navigation ancrée (#apropos, #projets, #contact)',
      'Mettre en valeur 3 projets dans une grille CSS responsive',
      'Ajouter une validation côté client sur le formulaire de contact',
    ],
    instructions: [
      'Personnalise le <header> avec ton nom dans <h1> et un menu <nav> vers #projets et #contact.',
      'Ajoute au moins 2 cartes <article class="project-item"> dans la section #projets.',
      'Dans le JavaScript, implémente validerContact(nom, email) qui vérifie la présence d’un nom et d’un @ dans l’email.',
    ],
    validationCriteria: [
      'En-tête avec <h1> et <nav>',
      'Section #projets avec au moins 2 réalisations',
      'Fonction validerContact(nom, email) opérationnelle',
    ],
    starterFiles: {
      html: `<header class="topbar">
  <span class="brand">MonPortfolio</span>
  <nav>
    <a href="#projets">Projets</a>
    <a href="#contact">Contact</a>
  </nav>
</header>
<main>
  <section class="hero">
    <h1>Prénom Nom · Développeur Web</h1>
    <p>Je conçois des applications rapides et accessibles depuis Dakar.</p>
  </section>
  <section id="projets" class="projects-grid">
    <article class="project-item">
      <h2>Application Learnity</h2>
      <p>Interface éducative HTML/CSS/JS.</p>
    </article>
    <article class="project-item">
      <h2>Calculatrice FCFA</h2>
      <p>Outil de calcul de remises et taxes.</p>
    </article>
  </section>
  <section id="contact" class="contact-box">
    <h2>Me contacter</h2>
    <form id="contact-form">
      <input id="c-name" type="text" placeholder="Votre nom" required />
      <input id="c-email" type="email" placeholder="votre@email.sn" required />
      <button type="submit">Envoyer</button>
    </form>
    <p id="form-feedback"></p>
  </section>
</main>`,
      css: `body { margin: 0; font-family: system-ui, sans-serif; background: #FAF8F5; color: #141413; }
.topbar { display: flex; justify-content: space-between; align-items: center; padding: 16px 24px; border-bottom: 1px solid #E8E5DE; background: #fff; }
.topbar nav { display: flex; gap: 16px; }
.topbar a { color: #141413; text-decoration: none; font-weight: 600; font-size: 14px; }
main { max-width: 820px; margin: 0 auto; padding: 24px; }
.hero h1 { font-size: 28px; margin-bottom: 8px; }
.projects-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin: 24px 0; }
.project-item { background: #fff; border: 1px solid #E8E5DE; border-radius: 14px; padding: 18px; }
.contact-box { background: #fff; border: 1px solid #E8E5DE; border-radius: 14px; padding: 18px; }
#contact-form { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 12px; }
input { padding: 8px 12px; border: 1px solid #D8D4CC; border-radius: 8px; flex: 1; }
button { background: #FF5218; color: #fff; border: none; border-radius: 8px; padding: 8px 16px; font-weight: 700; cursor: pointer; }`,
      js: `function validerContact(nom, email) {
  return String(nom || '').trim().length >= 2 && String(email || '').includes('@');
}

if (typeof document !== 'undefined') {
  const form = document.getElementById('contact-form');
  const feedback = document.getElementById('form-feedback');
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const nom = document.getElementById('c-name')?.value || '';
    const email = document.getElementById('c-email')?.value || '';
    if (feedback) {
      feedback.textContent = validerContact(nom, email)
        ? 'Message prêt à être envoyé !'
        : 'Merci de saisir un nom et un email valide.';
    }
  });
}`,
      ts: '',
    },
    tests: [
      {
        id: 'p_port_h1',
        label: 'Titre principal <h1> présent',
        kind: 'html_contains',
        regexPattern: '<h1[^>]*>[^<]+</h1>',
      },
      {
        id: 'p_port_projects',
        label: 'Au moins 2 projets dans #projets',
        kind: 'html_contains',
        regexPattern: 'class="project-item"[\\s\\S]*class="project-item"',
      },
      {
        id: 'p_port_js',
        label: 'Validation validerContact() opérationnelle',
        kind: 'js_eval',
        assertionCode:
          'validerContact("Awa", "awa@learnity.sn") === true && validerContact("", "bad") === false',
      },
    ],
    solutionFiles: {
      html: `<header class="topbar">
  <span class="brand">Aminata.dev</span>
  <nav>
    <a href="#projets">Projets</a>
    <a href="#contact">Contact</a>
  </nav>
</header>
<main>
  <section class="hero">
    <h1>Aminata Diallo · Développeuse Front-end</h1>
    <p>Passionnée par les interfaces rapides et l’écosystème EdTech.</p>
  </section>
  <section id="projets" class="projects-grid">
    <article class="project-item">
      <h2>Plateforme Learnity</h2>
      <p>Interface de cours et quiz interactifs.</p>
    </article>
    <article class="project-item">
      <h2>Calculatrice FCFA</h2>
      <p>Simulateur de budget étudiant.</p>
    </article>
  </section>
  <section id="contact" class="contact-box">
    <h2>Me contacter</h2>
    <form id="contact-form">
      <input id="c-name" type="text" placeholder="Votre nom" required />
      <input id="c-email" type="email" placeholder="votre@email.sn" required />
      <button type="submit">Envoyer</button>
    </form>
    <p id="form-feedback"></p>
  </section>
</main>`,
      css: `body { margin: 0; font-family: system-ui, sans-serif; background: #FAF8F5; color: #141413; }
.topbar { display: flex; justify-content: space-between; align-items: center; padding: 16px 24px; border-bottom: 1px solid #E8E5DE; background: #fff; }
.topbar nav { display: flex; gap: 16px; }
.topbar a { color: #141413; text-decoration: none; font-weight: 600; font-size: 14px; }
main { max-width: 820px; margin: 0 auto; padding: 24px; }
.hero h1 { font-size: 28px; margin-bottom: 8px; }
.projects-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin: 24px 0; }
.project-item { background: #fff; border: 1px solid #E8E5DE; border-radius: 14px; padding: 18px; }
.contact-box { background: #fff; border: 1px solid #E8E5DE; border-radius: 14px; padding: 18px; }
#contact-form { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 12px; }
input { padding: 8px 12px; border: 1px solid #D8D4CC; border-radius: 8px; flex: 1; }
button { background: #FF5218; color: #fff; border: none; border-radius: 8px; padding: 8px 16px; font-weight: 700; cursor: pointer; }`,
      js: `function validerContact(nom, email) {
  return String(nom || '').trim().length >= 2 && String(email || '').includes('@');
}`,
      ts: '',
    },
    solutionExplanation:
      'Une structure claire par sections et une grille CSS auto-adaptative assurent une lecture confortable sur mobile comme sur ordinateur.',
    isPublished: true,
  },
  {
    id: 'proj_landing_page',
    slug: 'landing-page',
    title: 'Landing page SaaS ou Startup',
    tagline: 'Conçois une page d’atterrissage haute conversion avec hero, bénéfices et grille tarifaire.',
    description:
      'Construis la landing page d’un service numérique sénégalais avec appel à l’action clair, 3 arguments clés et un sélecteur de tarif.',
    difficulty: 'Débutant',
    estimatedHours: '2h 30',
    xpReward: 160,
    courseSlug: 'html-css-premier-site',
    unlockAfterPercent: 70,
    skills: ['HTML5', 'CSS Flexbox', 'UI Design', 'JavaScript'],
    accentVariant: 'orange',
    objectives: [
      'Créer une section héro avec titre fort et CTA principal',
      'Présenter 3 bénéfices dans une grille structurée',
      'Basculer dynamiquement entre tarif mensuel et annuel en JS',
    ],
    instructions: [
      'Assure-toi que la section héro possède un <h1> accrocheur et un bouton d’action.',
      'Implémente prixAvecReductionAnnuelle(mensuelFcfa) qui retourne le prix annuel avec 20% de réduction (12 * mensuel * 0.8).',
    ],
    validationCriteria: [
      'Section hero + bouton CTA présents',
      '3 cartes d’avantages .feature-card',
      'prixAvecReductionAnnuelle(5000) retourne 48000',
    ],
    starterFiles: {
      html: `<main class="landing">
  <section class="hero">
    <h1>Livrez vos colis à Dakar en moins de 45 min</h1>
    <p>Suivi en temps réel et paiement Wave ou Orange Money à la livraison.</p>
    <a class="cta" href="#tarifs">Démarrer maintenant</a>
  </section>
  <section class="features">
    <div class="feature-card"><h2>Rapide</h2><p>Coursiers dans chaque commune.</p></div>
    <div class="feature-card"><h2>Fiable</h2><p>Preuve photo à la remise.</p></div>
    <div class="feature-card"><h2>Abordable</h2><p>À partir de 1 000 FCFA.</p></div>
  </section>
  <section id="tarifs" class="pricing">
    <button id="toggle-billing" type="button">Voir tarif annuel (-20%)</button>
    <p id="price-display">5 000 FCFA / mois</p>
  </section>
</main>`,
      css: `body { margin: 0; font-family: system-ui, sans-serif; background: #FAF8F5; color: #141413; padding: 24px; }
.landing { max-width: 820px; margin: 0 auto; }
.hero { background: #141413; color: #fff; border-radius: 20px; padding: 32px; }
.cta { display: inline-block; margin-top: 12px; background: #FF5218; color: #fff; padding: 10px 18px; border-radius: 10px; text-decoration: none; font-weight: 700; }
.features { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 14px; margin: 20px 0; }
.feature-card { background: #fff; border: 1px solid #E8E5DE; border-radius: 14px; padding: 16px; }
.pricing { background: #FCE068; border-radius: 14px; padding: 20px; display: flex; justify-content: space-between; align-items: center; }`,
      js: `function prixAvecReductionAnnuelle(mensuelFcfa) {
  return Math.round(mensuelFcfa * 12 * 0.8);
}

if (typeof document !== 'undefined') {
  let annual = false;
  const btn = document.getElementById('toggle-billing');
  const display = document.getElementById('price-display');
  btn?.addEventListener('click', () => {
    annual = !annual;
    if (display) {
      display.textContent = annual
        ? prixAvecReductionAnnuelle(5000).toLocaleString('fr-FR') + ' FCFA / an'
        : '5 000 FCFA / mois';
    }
  });
}`,
      ts: '',
    },
    tests: [
      {
        id: 'p_land_features',
        label: '3 cartes .feature-card présentes',
        kind: 'html_contains',
        regexPattern: 'feature-card[\\s\\S]*feature-card[\\s\\S]*feature-card',
      },
      {
        id: 'p_land_price',
        label: 'prixAvecReductionAnnuelle(5000) retourne 48000',
        kind: 'js_eval',
        assertionCode: 'prixAvecReductionAnnuelle(5000) === 48000',
      },
    ],
    solutionFiles: {
      html: `<main class="landing">
  <section class="hero">
    <h1>Livrez vos colis à Dakar en moins de 45 min</h1>
    <p>Suivi en temps réel et paiement Wave ou Orange Money.</p>
    <a class="cta" href="#tarifs">Démarrer maintenant</a>
  </section>
  <section class="features">
    <div class="feature-card"><h2>Rapide</h2><p>Coursiers dans chaque commune.</p></div>
    <div class="feature-card"><h2>Fiable</h2><p>Preuve photo à la remise.</p></div>
    <div class="feature-card"><h2>Abordable</h2><p>À partir de 1 000 FCFA.</p></div>
  </section>
</main>`,
      css: `body { margin: 0; font-family: system-ui, sans-serif; background: #FAF8F5; padding: 24px; }`,
      js: `function prixAvecReductionAnnuelle(mensuelFcfa) { return Math.round(mensuelFcfa * 12 * 0.8); }`,
      ts: '',
    },
    solutionExplanation:
      'Séparer le calcul tarifaire dans une fonction pure facilite l’intégration sur la UI tout en permettant la vérification automatique.',
    isPublished: true,
  },
  {
    id: 'proj_app_gestion_taches',
    slug: 'application-gestion',
    title: 'Application de gestion de tâches & budget',
    tagline: 'Crée un gestionnaire interactif permettant d’ajouter, filtrer et clôturer des tâches.',
    description:
      'Développe une mini-application de productivité avec gestion d’état en mémoire, ajout dynamique, validation et statistiques en temps réel.',
    difficulty: 'Intermédiaire',
    estimatedHours: '3h',
    xpReward: 180,
    courseSlug: 'javascript-moderne-bases',
    unlockAfterPercent: 70,
    skills: ['JavaScript', 'DOM', 'Gestion d’état', 'CSS'],
    accentVariant: 'yellow',
    objectives: [
      'Maintenir une liste structurée de tâches { id, titre, terminee }',
      'Implémenter ajouterTache, basculerTache et compterRestantes',
      'Mettre à jour la liste HTML sans rechargement de page',
    ],
    instructions: [
      'Complète ou conserve les fonctions pures ajouterTache(liste, titre), basculerTache(liste, id) et compterRestantes(liste).',
      'Empêche l’ajout de titres vides ou composés uniquement d’espaces.',
    ],
    validationCriteria: [
      'ajouterTache ajoute une tâche non terminée',
      'basculerTache inverse le statut terminee',
      'compterRestantes retourne le nombre de tâches actives',
    ],
    starterFiles: {
      html: `<main class="app">
  <h1>Gestionnaire de tâches</h1>
  <form id="todo-form">
    <input id="todo-input" type="text" placeholder="Ex: Réviser INF351..." />
    <button type="submit">Ajouter</button>
  </form>
  <p id="todo-stats">0 tâche restante</p>
  <ul id="todo-list"></ul>
</main>`,
      css: `body { font-family: system-ui, sans-serif; background: #FAF8F5; padding: 24px; }
.app { max-width: 480px; margin: 0 auto; background: #fff; border: 1px solid #E8E5DE; border-radius: 16px; padding: 20px; }
#todo-form { display: flex; gap: 8px; margin: 14px 0; }
input { flex: 1; padding: 8px 12px; border: 1px solid #D8D4CC; border-radius: 8px; }
button { background: #141413; color: #fff; border: none; border-radius: 8px; padding: 8px 14px; font-weight: 600; cursor: pointer; }
ul { list-style: none; padding: 0; display: grid; gap: 8px; }
li { padding: 10px 12px; border: 1px solid #E8E5DE; border-radius: 10px; display: flex; justify-content: space-between; cursor: pointer; }`,
      js: `function ajouterTache(liste, titre) {
  const clean = String(titre || '').trim();
  if (!clean) return liste;
  return [...liste, { id: String(liste.length + 1), titre: clean, terminee: false }];
}

function basculerTache(liste, id) {
  return liste.map((t) => (t.id === id ? { ...t, terminee: !t.terminee } : t));
}

function compterRestantes(liste) {
  return liste.filter((t) => !t.terminee).length;
}

if (typeof document !== 'undefined') {
  let taches = [{ id: '1', titre: 'Terminer le TP React', terminee: false }];
  const listEl = document.getElementById('todo-list');
  const statsEl = document.getElementById('todo-stats');
  const form = document.getElementById('todo-form');
  const input = document.getElementById('todo-input');

  const render = () => {
    if (statsEl) statsEl.textContent = compterRestantes(taches) + ' tâche(s) restante(s)';
    if (!listEl) return;
    listEl.replaceChildren();
    for (const t of taches) {
      const li = document.createElement('li');
      li.textContent = (t.terminee ? '✓ ' : '○ ') + t.titre;
      li.addEventListener('click', () => {
        taches = basculerTache(taches, t.id);
        render();
      });
      listEl.appendChild(li);
    }
  };

  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (input) {
      taches = ajouterTache(taches, input.value);
      input.value = '';
      render();
    }
  });
  render();
}`,
      ts: '',
    },
    tests: [
      {
        id: 'p_todo_add',
        label: 'ajouterTache ignore le vide et ajoute une tâche valide',
        kind: 'js_eval',
        assertionCode:
          'ajouterTache([], "   ").length === 0 && ajouterTache([], "Coder").length === 1',
      },
      {
        id: 'p_todo_toggle',
        label: 'basculerTache inverse le statut et compterRestantes se met à jour',
        kind: 'js_eval',
        assertionCode:
          '(() => { let l = ajouterTache([], "TP"); l = basculerTache(l, l[0].id); return compterRestantes(l) === 0; })()',
      },
    ],
    solutionFiles: {
      html: `<main class="app"><h1>Gestionnaire de tâches</h1></main>`,
      css: `body { font-family: system-ui, sans-serif; }`,
      js: `function ajouterTache(liste, titre) {
  const clean = String(titre || '').trim();
  if (!clean) return liste;
  return [...liste, { id: String(liste.length + 1), titre: clean, terminee: false }];
}
function basculerTache(liste, id) {
  return liste.map((t) => (t.id === id ? { ...t, terminee: !t.terminee } : t));
}
function compterRestantes(liste) {
  return liste.filter((t) => !t.terminee).length;
}`,
      ts: '',
    },
    solutionExplanation:
      'Les transitions d’état immuables ([...liste], map()) garantissent des mises à jour prévisibles du DOM et facilitent les tests unitaires.',
    isPublished: true,
  },
  {
    id: 'proj_calculatrice_js',
    slug: 'calculatrice-javascript',
    title: 'Calculatrice JavaScript complète',
    tagline: 'Construis une calculatrice interactive gérant les 4 opérations et la division par zéro.',
    description:
      'Réalise une calculatrice en CSS Grid et JavaScript sans utiliser eval() pour les opérations arithmétiques.',
    difficulty: 'Intermédiaire',
    estimatedHours: '2h',
    xpReward: 170,
    courseSlug: 'javascript-moderne-bases',
    unlockAfterPercent: 70,
    skills: ['JavaScript', 'CSS Grid', 'Logique métier', 'DOM'],
    accentVariant: 'cream',
    objectives: [
      'Implémenter une fonction calculer(a, operateur, b) sécurisée sans eval()',
      'Gérer la division par zéro proprement',
      'Construire un clavier numérique en CSS Grid',
    ],
    instructions: [
      'Implémente calculer(a, operateur, b) supportant "+", "-", "*", "/".',
      'En cas de division par 0, retourne null ou lève une erreur contrôlée.',
    ],
    validationCriteria: [
      'Addition, soustraction, multiplication et division exactes',
      'Division par zéro protégée (retourne null)',
      'Interface grille 4 colonnes',
    ],
    starterFiles: {
      html: `<div class="calc">
  <div id="calc-screen">0</div>
  <div class="keys">
    <button data-op="+">+</button>
    <button data-op="-">-</button>
    <button data-op="*">×</button>
    <button data-op="/">÷</button>
  </div>
</div>`,
      css: `body { font-family: system-ui, sans-serif; background: #FAF8F5; padding: 24px; }
.calc { max-width: 280px; margin: 0 auto; background: #141413; color: #fff; border-radius: 20px; padding: 18px; }
#calc-screen { background: #22211F; padding: 14px; border-radius: 10px; text-align: right; font-family: monospace; font-size: 24px; margin-bottom: 12px; }
.keys { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
button { background: #FF5218; color: #fff; border: none; border-radius: 10px; padding: 12px; font-weight: 700; cursor: pointer; }`,
      js: `function calculer(a, operateur, b) {
  const x = Number(a);
  const y = Number(b);
  if (operateur === '+') return x + y;
  if (operateur === '-') return x - y;
  if (operateur === '*') return x * y;
  if (operateur === '/') return y === 0 ? null : x / y;
  return null;
}

console.log('12 * 4 =', calculer(12, '*', 4));`,
      ts: '',
    },
    tests: [
      {
        id: 'p_calc_ops',
        label: '4 opérations arithmétiques exactes',
        kind: 'js_eval',
        assertionCode:
          'calculer(8, "+", 4) === 12 && calculer(8, "-", 4) === 4 && calculer(8, "*", 4) === 32 && calculer(8, "/", 4) === 2',
      },
      {
        id: 'p_calc_div0',
        label: 'Division par 0 retourne null',
        kind: 'js_eval',
        assertionCode: 'calculer(10, "/", 0) === null',
      },
    ],
    solutionFiles: {
      html: `<div class="calc"><div id="calc-screen">0</div></div>`,
      css: `body { font-family: system-ui, sans-serif; }`,
      js: `function calculer(a, operateur, b) {
  const x = Number(a);
  const y = Number(b);
  switch (operateur) {
    case '+': return x + y;
    case '-': return x - y;
    case '*': return x * y;
    case '/': return y === 0 ? null : x / y;
    default: return null;
  }
}`,
      ts: '',
    },
    solutionExplanation:
      'Utiliser un switch explicite sur les opérateurs autorisés supprime tout recours dangereux à eval() et sécurise la division par zéro.',
    isPublished: true,
  },
  {
    id: 'proj_app_meteo',
    slug: 'application-meteo',
    title: 'Application météo multi-villes',
    tagline: 'Affiche les prévisions de Dakar, Saint-Louis et Thiès avec conversion °C / °F.',
    description:
      'Construis une interface météo moderne avec filtrage par ville, conversion de température et indicateur de confort thermique.',
    difficulty: 'Avancé',
    estimatedHours: '3h',
    xpReward: 200,
    courseSlug: 'javascript-moderne-bases',
    unlockAfterPercent: 70,
    skills: ['TypeScript', 'JavaScript', 'CSS Grid', 'DOM'],
    accentVariant: 'peach',
    objectives: [
      'Modéliser les données météo par ville en TypeScript',
      'Convertir les degrés Celsius en Fahrenheit',
      'Filtrer instantanément les villes affichées',
    ],
    instructions: [
      'Implémente celsiusVersFahrenheit(c: number): number (arrondi à 1 décimale).',
      'Implémente trouverVille(villes, nom) insensible à la casse.',
    ],
    validationCriteria: [
      'celsiusVersFahrenheit(25) === 77',
      'trouverVille trouve Dakar quelle que soit la casse',
      'Grille d’affichage météo structurée',
    ],
    starterFiles: {
      html: `<main class="weather-shell">
  <h1>Météo Sénégal</h1>
  <div id="weather-cards" class="weather-grid"></div>
</main>`,
      css: `body { font-family: system-ui, sans-serif; background: #FAF8F5; padding: 24px; }
.weather-shell { max-width: 720px; margin: 0 auto; }
.weather-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 14px; margin-top: 16px; }
.w-card { background: #fff; border: 1px solid #E8E5DE; border-radius: 16px; padding: 18px; }`,
      js: '',
      ts: `interface VilleMeteo {
  ville: string;
  tempC: number;
  condition: string;
}

const VILLES: VilleMeteo[] = [
  { ville: 'Dakar', tempC: 27, condition: 'Ensoleillé' },
  { ville: 'Saint-Louis', tempC: 25, condition: 'Brise côtière' },
  { ville: 'Thiès', tempC: 30, condition: 'Chaud et sec' },
];

function celsiusVersFahrenheit(c: number): number {
  return Math.round(((c * 9) / 5 + 32) * 10) / 10;
}

function trouverVille(villes: VilleMeteo[], recherche: string): VilleMeteo | null {
  const q = recherche.trim().toLowerCase();
  return villes.find((v) => v.ville.toLowerCase() === q) ?? null;
}

console.log('Dakar en °F :', celsiusVersFahrenheit(27));`,
    },
    tests: [
      {
        id: 'p_met_conv',
        label: 'celsiusVersFahrenheit convertit correctement',
        kind: 'js_eval',
        assertionCode:
          'celsiusVersFahrenheit(0) === 32 && celsiusVersFahrenheit(25) === 77',
      },
      {
        id: 'p_met_find',
        label: 'trouverVille insensible à la casse',
        kind: 'js_eval',
        assertionCode:
          'trouverVille([{ville:"Dakar",tempC:27,condition:"Soleil"}], "dakar")?.tempC === 27',
      },
    ],
    solutionFiles: {
      html: `<main class="weather-shell"><h1>Météo Sénégal</h1></main>`,
      css: `body { font-family: system-ui, sans-serif; }`,
      js: '',
      ts: `interface VilleMeteo {
  ville: string;
  tempC: number;
  condition: string;
}
function celsiusVersFahrenheit(c: number): number {
  return Math.round(((c * 9) / 5 + 32) * 10) / 10;
}
function trouverVille(villes: VilleMeteo[], recherche: string): VilleMeteo | null {
  const q = recherche.trim().toLowerCase();
  return villes.find((v) => v.ville.toLowerCase() === q) ?? null;
}`,
    },
    solutionExplanation:
      'Le typage TypeScript VilleMeteo assure l’intégrité de chaque donnée météo lors du filtrage et de la conversion d’unités.',
    isPublished: true,
  },
];

export const DEFAULT_PORTFOLIO_PROFILE: StudentPortfolioProfile = {
  userId: 'user_aminata',
  headline: 'Développeuse Front-end & Étudiante L3 IDA (UNCHK)',
  bio: 'Je construis des interfaces web modernes avec HTML, CSS, JavaScript, TypeScript et React.',
  location: 'Dakar, Sénégal',
  githubUrl: 'https://github.com/aminata-dev',
  linkedinUrl: 'https://linkedin.com/in/aminata-dev',
  websiteUrl: '',
  availableForWork: true,
  customSkills: ['HTML5', 'CSS3', 'JavaScript', 'TypeScript', 'React'],
  updatedAt: '2026-11-20T10:00:00.000Z',
};
