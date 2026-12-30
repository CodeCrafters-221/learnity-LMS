import { LEARNITY_PLANS } from '@/lib/core/plans';
import type {
  BlogPost,
  CategoryNode,
  Course,
  CourseReview,
  Entitlement,
  FiliereItem,
  Flashcard,
  LessonQuestion,
  LiveSession,
  PaymentRecord,
  Plan,
  ProbableQuestion,
  Quiz,
  QuizAttempt,
  UeDirectoryItem,
  User,
  XpEvent,
} from '@/lib/core/types';

export const PLANS: Plan[] = LEARNITY_PLANS;

export const CATEGORIES: CategoryNode[] = [
  {
    id: 'cat_web',
    domain: 'Développement web',
    technologies: ['HTML/CSS', 'JavaScript', 'React', 'Next.js', 'Node.js'],
  },
  {
    id: 'cat_mobile',
    domain: 'Développement mobile',
    technologies: ['Flutter', 'React Native'],
  },
  {
    id: 'cat_ia',
    domain: 'IA',
    technologies: ['IA'],
  },
  {
    id: 'cat_design',
    domain: 'Web design',
    technologies: ['Figma'],
  },
  {
    id: 'cat_ecom',
    domain: 'E-commerce',
    technologies: ['Boutique en ligne'],
  },
];

export const COURSES: Course[] = [
  {
    id: 'course_html_css',
    slug: 'html-css-premier-site',
    kind: 'training',
    title: 'HTML & CSS : construis ton premier site',
    subtitle: 'Maîtrise la structure sémantique HTML5, Flexbox, Grid et le responsive design sur un projet complet.',
    domain: 'Développement web',
    technology: 'HTML/CSS',
    level: 'Débutant',
    format: 'Vidéo',
    status: 'Publié',
    lessonCount: 12,
    quizCount: 4,
    hasFinalTest: true,
    totalDuration: '3 h 45',
    lifetimePriceFcfa: 12000,
    accentVariant: 'dark',
    iconText: '</>',
    prerequisites: 'Aucun prérequis. Un ordinateur et un navigateur suffisent pour démarrer.',
    objectives: [
      'Structurer une page web avec du HTML5 sémantique',
      'Mettre en page avec Flexbox et CSS Grid',
      'Rendre un site lisible sur mobile et ordinateur',
      'Publier ton premier site en ligne gratuitement',
    ],
    tags: ['html', 'css', 'responsive', 'débutant'],
    ownerId: 'team_learnity',
    chapters: [
      {
        id: 'hc_ch1',
        courseId: 'course_html_css',
        order: 1,
        title: 'Découvrir le HTML5',
        lessons: [
          {
            id: 'hc_l1',
            chapterId: 'hc_ch1',
            title: 'Ta première page HTML en 10 minutes',
            type: 'Vidéo',
            duration: '10:20',
            previewRank: 1,
            xpReward: 10,
            videoFileName: 'html-premiere-page.mp4',
            videoHeadline: '<!DOCTYPE html>',
            summary:
              'Une page web repose sur des balises HTML qui donnent du sens au contenu : titres, paragraphes, liens et images.',
            contentBlocks: [
              {
                type: 'story_scenario',
                title: 'Mission terrain : la vitrine du resto Teranga',
                character: 'Moussa · Fondateur',
                context:
                  'Tu crées la première page web du restaurant Teranga à Dakar. Le texte s’affiche, mais les accents apparaissent en symboles bizarres ("ThiÃ©boudienne") et Google ne comprend pas quel est le titre principal.',
                question: 'Par quoi commences-tu pour remettre la page d’équerre ?',
                choices: [
                  {
                    id: 'hc_sc_1',
                    label: 'Ajouter <meta charset="UTF-8" /> dans <head> et un seul <h1> pour le titre',
                    outcome:
                      'Parfait ! UTF-8 corrige immédiatement tous les accents français, et une balise <h1> unique indique clairement le sujet principal aux navigateurs et à Google.',
                    isRecommended: true,
                  },
                  {
                    id: 'hc_sc_2',
                    label: 'Mettre tout le texte en gras avec <b> et agrandir la police',
                    outcome:
                      'Le style visuel ne règle ni l’encodage des accents ni la hiérarchie sémantique comprise par les moteurs de recherche.',
                    isRecommended: false,
                  },
                  {
                    id: 'hc_sc_3',
                    label: 'Supprimer les balises <head> et <body> pour simplifier',
                    outcome:
                      'Sans <head> et <body>, le navigateur ne sait plus distinguer les métadonnées (titre d’onglet, UTF-8) du contenu visible.',
                    isRecommended: false,
                  },
                ],
              },
              {
                type: 'markdown',
                title: 'L’anatomie d’une page HTML5 propre',
                content:
                  'Chaque page web moderne démarre par `<!DOCTYPE html>`, puis sépare les **métadonnées** dans `<head>` (titre de l’onglet, encodage UTF-8) et le **contenu visible** dans `<body>` (`<h1>`, `<p>`, `<a>`, `<img>`).',
              },
              {
                type: 'micro_check',
                title: 'Check-in express',
                question: 'Dans quelle balise place-t-on <meta charset="UTF-8" /> et <title> ?',
                options: [
                  { id: 'mc1', text: 'Dans <head>' },
                  { id: 'mc2', text: 'Dans <body>' },
                  { id: 'mc3', text: 'Dans <footer>' },
                  { id: 'mc4', text: 'Après </html>' },
                ],
                correctOptionId: 'mc1',
                explanation:
                  '<head> regroupe les informations techniques pour le navigateur et les moteurs de recherche ; elles ne s’affichent pas directement dans la page.',
              },
              {
                type: 'spot_the_bug',
                title: 'Trouve le bug dans cette page HTML',
                language: 'HTML',
                prompt: 'Une ligne empêche le lien de fonctionner correctement. Clique dessus pour la repérer.',
                code: `<!DOCTYPE html>
<html lang="fr">
  <body>
    <h1>Bienvenue chez Teranga</h1>
    <p>Découvre notre menu du jour :</p>
    <a src="https://learnity.sn">Voir la carte</a>
  </body>
</html>`,
                bugLine: 6,
                hint: 'Regarde attentivement l’attribut utilisé sur la balise <a>.',
                explanation:
                  'Pour un lien `<a>`, l’adresse de destination se définit avec `href="..."`, pas `src="..."` (qui sert pour les images `<img>` ou scripts).',
                fixedLine: '    <a href="https://learnity.sn">Voir la carte</a>',
              },
              {
                type: 'flashcards_deck',
                title: 'Flashcards éclair · HTML5',
                cards: [
                  {
                    id: 'hc_fc_1',
                    front: 'À quoi sert <!DOCTYPE html> tout en haut du fichier ?',
                    back: 'Il indique au navigateur d’interpréter la page en mode HTML5 standard.',
                    example: '<!DOCTYPE html>',
                  },
                  {
                    id: 'hc_fc_2',
                    front: 'Pourquoi ajoute-t-on <meta charset="UTF-8" /> ?',
                    back: 'Pour afficher correctement tous les accents (é, è, à, ç) et caractères spéciaux.',
                    example: '<meta charset="UTF-8" />',
                  },
                  {
                    id: 'hc_fc_3',
                    front: 'Combien de balises <h1> recommande-t-on par page ?',
                    back: 'Une seule balise <h1> pour le titre principal, puis <h2> et <h3> pour les sous-sections.',
                    example: '<h1>Bonjour Dakar !</h1>',
                  },
                ],
              },
            ],
            codeLanguage: 'HTML',
            codeSnippet: `<!DOCTYPE html>
<html lang="fr">
  <head>
    <meta charset="UTF-8" />
    <title>Mon premier site</title>
  </head>
  <body>
    <h1>Bonjour Dakar !</h1>
    <p>Ceci est ma première page web.</p>
  </body>
</html>`,
            keyTakeaway:
              'Utilise toujours une seule balise <h1> par page pour la clarté et le référencement.',
            exercise: {
              prompt: 'Ajoute un lien <a> vers https://learnity.sn sous le paragraphe.',
              hint: 'La balise <a> utilise l’attribut href="..." pour indiquer la destination.',
              solutionCode: `<a href="https://learnity.sn">Découvrir Learnity</a>`,
            },
            resources: [
              { id: 'r_hc_1', title: 'Mémo balises HTML5', fileName: 'memo-html5.pdf', type: 'pdf', size: '420 Ko' },
            ],
          },
          {
            id: 'hc_l2',
            chapterId: 'hc_ch1',
            title: 'Les balises sémantiques essentielles',
            type: 'Vidéo',
            duration: '12:15',
            previewRank: 2,
            xpReward: 10,
            videoHeadline: '<header> · <main>',
            summary: 'Apprends à organiser ton document avec header, nav, main, section et footer.',
            codeLanguage: 'HTML',
            codeSnippet: `<header>
  <nav><a href="#cours">Cours</a></nav>
</header>
<main>
  <section><h2>Programme</h2></section>
</main>`,
            keyTakeaway: 'Le HTML sémantique améliore l’accessibilité et la maintenance du code.',
          },
          {
            id: 'hc_l3',
            chapterId: 'hc_ch1',
            title: 'Quiz · Bases du HTML',
            type: 'Quiz',
            duration: '3 q.',
            previewRank: 3,
            xpReward: 50,
            quizId: 'quiz_html_bases',
            questionCount: 3,
            summary: 'Vérifie tes acquis sur les balises HTML.',
          },
        ],
      },
      {
        id: 'hc_ch2',
        courseId: 'course_html_css',
        order: 2,
        title: 'Mettre en page avec CSS & Flexbox',
        lessons: [
          {
            id: 'hc_l4',
            chapterId: 'hc_ch2',
            title: 'Couleurs, typographie et modèle de boîte',
            type: 'Vidéo',
            duration: '14:30',
            previewRank: null,
            xpReward: 10,
            videoHeadline: 'box-sizing: border-box',
            summary: 'Comprends padding, margin, border et comment éviter les débordements.',
            codeLanguage: 'CSS',
            codeSnippet: `.carte {
  padding: 24px;
  border: 1px solid #e8e5de;
  border-radius: 16px;
}`,
          },
        ],
      },
    ],
  },
  {
    id: 'course_js',
    slug: 'javascript-moderne-bases',
    kind: 'training',
    title: 'JavaScript moderne : les bases solides',
    subtitle: 'Variables, fonctions, tableaux, objets, asynchrone et manipulation du DOM avec des exercices guidés.',
    domain: 'Développement web',
    technology: 'JavaScript',
    level: 'Débutant',
    format: 'Vidéo',
    status: 'Publié',
    lessonCount: 16,
    quizCount: 6,
    hasFinalTest: true,
    totalDuration: '5 h 10',
    lifetimePriceFcfa: 15000,
    accentVariant: 'orange',
    iconText: '{ }',
    prerequisites: 'Les bases de HTML et CSS pour manipuler une page web.',
    prerequisiteCourseSlug: 'html-css-premier-site',
    objectives: [
      'Maîtriser let, const, les fonctions fléchées et la portée',
      'Transformer des données avec map, filter et reduce',
      'Interagir avec le DOM et écouter les événements',
      'Gérer les appels réseau avec async/await et fetch',
    ],
    tags: ['javascript', 'es6', 'dom', 'async'],
    ownerId: 'team_learnity',
    chapters: [
      {
        id: 'js_ch1',
        courseId: 'course_js',
        order: 1,
        title: 'Variables, types et conditions',
        lessons: [
          {
            id: 'js_l1',
            chapterId: 'js_ch1',
            title: 'let, const et les types primitifs',
            type: 'Vidéo',
            duration: '11:45',
            previewRank: 1,
            xpReward: 10,
            videoHeadline: 'const & let',
            summary: 'Comprends la différence entre const et let et évite les pièges de typeof null.',
            codeLanguage: 'JAVASCRIPT',
            codeSnippet: `const notes = [12, 15, 9];
const moyenne = notes.reduce((a, b) => a + b, 0) / notes.length;
console.log(moyenne); // 12`,
            keyTakeaway: 'Privilégie const par défaut, et utilise let uniquement si la variable doit être réassignée.',
          },
          {
            id: 'js_l2',
            chapterId: 'js_ch1',
            title: 'Les fonctions fléchées et paramètres',
            type: 'Vidéo',
            duration: '13:10',
            previewRank: 2,
            xpReward: 10,
            videoHeadline: '(a, b) => a + b',
            summary: 'Écris des fonctions courtes et lisibles pour tes composants et callbacks.',
            codeLanguage: 'JAVASCRIPT',
            codeSnippet: `const saluer = (nom) => \`Bonjour \${nom} !\`;
console.log(saluer('Aminata'));`,
          },
          {
            id: 'js_l3',
            chapterId: 'js_ch1',
            title: 'Tableaux et méthodes map / filter',
            type: 'Vidéo',
            duration: '15:20',
            previewRank: 3,
            xpReward: 10,
            videoHeadline: '.map() .filter()',
            summary: 'Manipule des listes d’objets sans modifier le tableau d’origine.',
          },
          {
            id: 'js_l4',
            chapterId: 'js_ch1',
            title: 'Quiz · Les bases de JavaScript',
            type: 'Quiz',
            duration: '12 q.',
            previewRank: null,
            xpReward: 50,
            quizId: 'quiz_js_basics',
            questionCount: 3,
            summary: 'Teste ta compréhension des bases JavaScript.',
          },
        ],
      },
    ],
  },
  {
    id: 'course_react',
    slug: 'react-zero-premiere-app',
    kind: 'training',
    title: 'React : de zéro à ta première app',
    subtitle: "Composants, état, hooks, appels d'API et déploiement : construis une vraie application React pas à pas, avec du code à copier et des exercices corrigés.",
    domain: 'Développement web',
    technology: 'React',
    level: 'Intermédiaire',
    format: 'Vidéo',
    status: 'Publié',
    isNew: true,
    lessonCount: 14,
    quizCount: 6,
    hasFinalTest: true,
    totalDuration: '4 h 30 de contenu',
    lifetimePriceFcfa: 18000,
    accentVariant: 'cream',
    iconText: '⚛',
    prerequisites: "Les bases de HTML/CSS et de JavaScript (variables, fonctions, tableaux). Pas encore à l'aise ? Commence par",
    prerequisiteCourseSlug: 'javascript-moderne-bases',
    objectives: [
      'Créer et assembler des composants',
      "Gérer l'état avec les hooks (useState, useEffect)",
      'Consommer une API et afficher ses données',
      'Déployer ton app en ligne',
    ],
    tags: ['react', 'hooks', 'front-end'],
    ownerId: 'team_learnity',
    chapters: [
      {
        id: 'react_ch1',
        courseId: 'course_react',
        order: 1,
        title: 'Les bases de React',
        lessons: [
          {
            id: 'react_l1',
            chapterId: 'react_ch1',
            title: 'Pourquoi React ?',
            type: 'Vidéo',
            duration: '09:40',
            previewRank: 1,
            xpReward: 10,
            videoFileName: 'pourquoi-react.mp4',
            videoHeadline: '<App />',
            summary:
              "Découvre pourquoi React permet de découper une interface complexe en petits composants réutilisables et faciles à maintenir.",
            codeLanguage: 'JSX',
            codeSnippet: `function Bienvenue({ prenom }) {
  return <h1>Bienvenue sur Learnity, {prenom} !</h1>;
}`,
            keyTakeaway: 'Un composant React est une fonction JavaScript qui retourne du JSX.',
            exercise: {
              prompt:
                'Modifie le composant Bienvenue pour afficher aussi un sous-titre <p> indiquant ton objectif d’apprentissage, puis teste le rendu en direct ou ouvre-le dans CodeSandbox.',
              hint: 'Enveloppe <h1> et <p> dans un élément parent <div> ou un fragment <>...</>.',
              solutionCode: `function Bienvenue({ prenom }) {
  return (
    <div>
      <h1>Bienvenue sur Learnity, {prenom} !</h1>
      <p>Je construis ma première application React.</p>
    </div>
  );
}`,
            },
            resources: [
              { id: 'res_r1', title: 'Slides · Introduction à React', fileName: 'intro-react.pdf', type: 'pdf', size: '1.1 Mo' },
            ],
          },
          {
            id: 'react_l2',
            chapterId: 'react_ch1',
            title: 'Ton premier composant',
            type: 'Vidéo',
            duration: '14:05',
            previewRank: 2,
            xpReward: 10,
            videoFileName: 'ton-premier-composant.mp4',
            videoHeadline: 'function Carte()',
            summary:
              'Crée ton premier composant fonctionnel, exporte-le proprement et affiche-le dans ton application.',
            codeLanguage: 'JSX',
            codeSnippet: `export function CarteCours({ titre, duree }) {
  return (
    <article className="carte">
      <h2>{titre}</h2>
      <p>{duree}</p>
    </article>
  );
}`,
            keyTakeaway: 'Le nom d’un composant React commence toujours par une majuscule.',
            exercise: {
              prompt:
                'Ajoute une prop niveau à CarteCours et affiche-la dans un <span className="badge">{niveau}</span> au-dessus du titre.',
              hint: 'Ajoute niveau = "Débutant" dans les paramètres déstructurés de CarteCours.',
              solutionCode: `export function CarteCours({ titre, duree, niveau = 'Débutant' }) {
  return (
    <article className="carte">
      <span className="badge">{niveau}</span>
      <h2>{titre}</h2>
      <p>{duree}</p>
    </article>
  );
}`,
            },
          },
          {
            id: 'react_l3',
            chapterId: 'react_ch1',
            title: 'Les props',
            type: 'Vidéo',
            duration: '12:30',
            previewRank: 3,
            xpReward: 10,
            videoFileName: 'les-props.mp4',
            videoHeadline: '{ props }',
            summary:
              'Passe des données d’un composant parent vers un composant enfant grâce aux props, en toute simplicité.',
            codeLanguage: 'JSX',
            codeSnippet: `function Badge({ label }) {
  return <span className="badge">{label}</span>;
}

// Utilisation : <Badge label="React" />`,
            keyTakeaway: 'Les props sont en lecture seule : un composant ne doit jamais modifier ses propres props.',
          },
          {
            id: 'react_l4',
            chapterId: 'react_ch1',
            title: 'Quiz du chapitre',
            type: 'Quiz',
            duration: '3 q.',
            previewRank: null,
            xpReward: 50,
            quizId: 'quiz_react_bases',
            questionCount: 3,
            summary: 'Valide les bases de React : JSX, composants et props.',
          },
        ],
      },
      {
        id: 'react_ch2',
        courseId: 'course_react',
        order: 2,
        title: 'État et hooks',
        lessons: [
          {
            id: 'react_l5',
            chapterId: 'react_ch2',
            title: 'Les props (révision)',
            type: 'Vidéo',
            duration: '08:15',
            previewRank: 2,
            xpReward: 10,
            videoFileName: 'props-revision.mp4',
            videoHeadline: 'props vs state',
            summary: 'Rappel rapide entre ce qui vient du parent (props) et ce que le composant mémorise lui-même (state).',
          },
          {
            id: 'react_l6',
            chapterId: 'react_ch2',
            title: 'useState : gérer l’état d’un composant',
            type: 'Vidéo',
            duration: '15:05',
            previewRank: 2,
            xpReward: 10,
            videoFileName: 'usestate-etat-composant.mp4',
            videoHeadline: 'useState()',
            summary:
              "L'état (state), c'est la mémoire d'un composant : une valeur qui peut changer et qui, quand elle change, fait réafficher le composant.",
            codeLanguage: 'JSX',
            codeSnippet: `import { useState } from 'react';

function Compteur() {
  const [count, setCount] = useState(0);
  return <button onClick={() => setCount(count + 1)}>
    Cliqué {count} fois
  </button>;
}`,
            keyTakeaway:
              'Ne modifie jamais count directement : passe toujours par setCount, sinon React ne voit pas le changement.',
            exercise: {
              prompt: 'Ajoute un bouton « Remettre à zéro » qui remet le compteur à 0.',
              hint: 'Tu peux appeler setCount avec la valeur que tu veux, pas seulement count + 1.',
              solutionCode: `<button onClick={() => setCount(0)}>Remettre à zéro</button>`,
            },
            resources: [
              { id: 'res_usestate_pdf', title: 'Fiche mémo useState', fileName: 'fiche-usestate.pdf', type: 'pdf', size: '640 Ko' },
              { id: 'res_usestate_zip', title: 'Code source du compteur', fileName: 'compteur-react.zip', type: 'zip', size: '125 Ko' },
            ],
          },
          {
            id: 'react_l7',
            chapterId: 'react_ch2',
            title: 'useEffect et le cycle de vie',
            type: 'Texte',
            duration: '12:40',
            previewRank: null,
            xpReward: 10,
            summary:
              'Synchronise ton composant avec le monde extérieur (appels API, minuteurs, écouteurs d’événements) avec useEffect et son tableau de dépendances.',
            codeLanguage: 'JSX',
            codeSnippet: `useEffect(() => {
  document.title = \`\${count} clics\`;
}, [count]);`,
            keyTakeaway: 'Indique toujours les dépendances utilisées dans le tableau final de useEffect.',
          },
          {
            id: 'react_l8',
            chapterId: 'react_ch2',
            title: 'Quiz du chapitre',
            type: 'Quiz',
            duration: '3 q.',
            previewRank: null,
            xpReward: 50,
            quizId: 'quiz_react_hooks',
            questionCount: 3,
            summary: 'Vérifie ta maîtrise de useState et useEffect.',
          },
        ],
      },
      {
        id: 'react_ch3',
        courseId: 'course_react',
        order: 3,
        title: 'Données et API',
        lessons: [
          {
            id: 'react_l9',
            chapterId: 'react_ch3',
            title: 'Appeler une API avec fetch',
            type: 'Vidéo',
            duration: '16:10',
            previewRank: null,
            xpReward: 10,
            videoHeadline: 'fetch(/api)',
            summary: 'Charge des données distantes au montage du composant et gère les promesses proprement.',
          },
          {
            id: 'react_l10',
            chapterId: 'react_ch3',
            title: 'Chargement et erreurs',
            type: 'Vidéo',
            duration: '11:30',
            previewRank: null,
            xpReward: 10,
            videoHeadline: 'loading · error',
            summary: 'Affiche un état de chargement clair et un message d’erreur utile lorsque le réseau échoue.',
          },
          {
            id: 'react_l11',
            chapterId: 'react_ch3',
            title: 'Quiz du chapitre',
            type: 'Quiz',
            duration: '3 q.',
            previewRank: null,
            xpReward: 50,
            quizId: 'quiz_react_api',
            questionCount: 3,
            summary: 'Valide tes connaissances sur les appels API.',
          },
        ],
      },
      {
        id: 'react_ch4',
        courseId: 'course_react',
        order: 4,
        title: 'Projet final',
        lessons: [
          {
            id: 'react_l12',
            chapterId: 'react_ch4',
            title: 'Architecture du projet catalogue',
            type: 'Vidéo',
            duration: '18:00',
            previewRank: null,
            xpReward: 10,
            videoHeadline: 'Projet final',
            summary: 'Structure ton application complète avec filtres, recherche et fiche détail.',
          },
          {
            id: 'react_l13',
            chapterId: 'react_ch4',
            title: 'Déploiement en production',
            type: 'Vidéo',
            duration: '10:50',
            previewRank: null,
            xpReward: 10,
            videoHeadline: 'Déploiement',
            summary: 'Mets ton projet en ligne et ajoute-le à ton portfolio.',
          },
          {
            id: 'react_l14',
            chapterId: 'react_ch4',
            title: 'Test final · React',
            type: 'Quiz',
            duration: '5 q.',
            previewRank: null,
            xpReward: 100,
            quizId: 'quiz_react_final',
            questionCount: 5,
            summary: 'Test final chronométré couvrant tout le cours React.',
          },
        ],
      },
    ],
  },
  {
    id: 'course_nextjs',
    slug: 'nextjs-site-pro-rapide',
    kind: 'training',
    title: 'Next.js : un site pro et rapide',
    subtitle: 'App Router, Server Components, routes API et optimisation SEO pour passer en production.',
    domain: 'Développement web',
    technology: 'Next.js',
    level: 'Intermédiaire',
    format: 'Texte',
    status: 'Publié',
    lessonCount: 10,
    quizCount: 4,
    totalDuration: '3 h 30',
    lifetimePriceFcfa: 18000,
    accentVariant: 'dark',
    iconText: 'N',
    prerequisites: 'Avoir suivi le cours React ou connaître les composants et hooks de base.',
    prerequisiteCourseSlug: 'react-zero-premiere-app',
    objectives: [
      'Comprendre Server Components vs Client Components',
      'Créer des routes API sécurisées côté serveur',
      'Optimiser le SEO et les performances Core Web Vitals',
    ],
    tags: ['nextjs', 'app-router', 'fullstack'],
    ownerId: 'team_learnity',
    chapters: [
      {
        id: 'nx_ch1',
        courseId: 'course_nextjs',
        order: 1,
        title: "Découvrir l'App Router",
        lessons: [
          {
            id: 'nx_l1',
            chapterId: 'nx_ch1',
            title: 'Pages, layouts et Server Components',
            type: 'Texte',
            duration: '10 min',
            previewRank: 1,
            xpReward: 10,
            summary: 'Dans Next.js, chaque composant est un Server Component par défaut.',
            codeLanguage: 'TSX',
            codeSnippet: `export default async function Page() {
  const cours = [
    { id: '1', titre: 'React Moderne', duree: '4h30' },
    { id: '2', titre: 'Next.js App Router', duree: '3h30' },
  ];

  return (
    <main className="carte">
      <span className="badge">Next.js · Server Component</span>
      <h1>Catalogue Learnity</h1>
      <ul>
        {cours.map((c) => (
          <li key={c.id}>
            <strong>{c.titre}</strong> — {c.duree}
          </li>
        ))}
      </ul>
    </main>
  );
}`,
            keyTakeaway: 'Dans Next.js App Router, les pages dans app/ sont des Server Components par défaut.',
            exercise: {
              prompt:
                'Ajoute un 3e cours dans le tableau cours de app/page.tsx, affiche le nombre total de cours dans un sous-titre, puis clique sur « Lancer le projet Next.js dans CodeSandbox » pour exécuter le serveur Next.js.',
              hint: 'Utilise {cours.length} dans une balise <p> sous le <h1>.',
              solutionCode: `export default async function Page() {
  const cours = [
    { id: '1', titre: 'React Moderne', duree: '4h30' },
    { id: '2', titre: 'Next.js App Router', duree: '3h30' },
    { id: '3', titre: 'TypeScript Pro', duree: '3h00' },
  ];

  return (
    <main className="carte">
      <span className="badge">Next.js · Server Component</span>
      <h1>Catalogue Learnity</h1>
      <p>{cours.length} formations disponibles</p>
      <ul>
        {cours.map((c) => (
          <li key={c.id}>
            <strong>{c.titre}</strong> — {c.duree}
          </li>
        ))}
      </ul>
    </main>
  );
}`,
            },
          },
          {
            id: 'nx_l2',
            chapterId: 'nx_ch1',
            title: 'Métadonnées SEO et Layout partagé',
            type: 'Texte',
            duration: '12 min',
            previewRank: 2,
            xpReward: 15,
            summary:
              'Configure export const metadata dans app/layout.tsx et personnalise le titre de tes pages Next.js.',
            codeLanguage: 'TSX',
            codeSnippet: `import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Mon Portfolio | Next.js',
  description: 'Développeur full-stack React & Next.js',
};

export default function Page() {
  return (
    <main className="carte">
      <span className="badge">SEO · Metadata API</span>
      <h1>Mon Portfolio Next.js</h1>
      <p>Les métadonnées sont générées côté serveur pour Google et les réseaux sociaux.</p>
    </main>
  );
}`,
            keyTakeaway: 'L’API Metadata de Next.js génère automatiquement les balises <title> et <meta> côté serveur.',
            exercise: {
              prompt:
                'Personnalise metadata.title et metadata.description avec ton nom et ta spécialité, puis lance le projet dans CodeSandbox pour inspecter le rendu.',
              hint: 'Modifie l’objet export const metadata en haut de app/page.tsx.',
              solutionCode: `import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Aminata Diallo | Développeuse Next.js',
  description: 'Portfolio et projets full-stack construits avec Next.js et React.',
};

export default function Page() {
  return (
    <main className="carte">
      <span className="badge">SEO · Metadata API</span>
      <h1>Aminata Diallo</h1>
      <p>Développeuse full-stack React & Next.js.</p>
    </main>
  );
}`,
            },
          },
        ],
      },
    ],
  },
  {
    id: 'course_nodejs',
    slug: 'nodejs-api-rest',
    kind: 'training',
    title: 'Node.js & API REST',
    subtitle: 'Construis des API robustes avec Express, validation, authentification JWT/sessions et base de données.',
    domain: 'Développement web',
    technology: 'Node.js',
    level: 'Intermédiaire',
    format: 'Texte',
    status: 'Publié',
    lessonCount: 11,
    quizCount: 4,
    totalDuration: '4 h 00',
    lifetimePriceFcfa: 15000,
    accentVariant: 'yellow',
    iconText: 'API',
    prerequisites: 'Maîtriser les bases de JavaScript (fonctions, tableaux, promesses).',
    prerequisiteCourseSlug: 'javascript-moderne-bases',
    objectives: [
      'Créer un serveur HTTP avec Express',
      'Structurer des routes REST et gérer les codes HTTP',
      'Sécuriser les mots de passe et les sessions',
    ],
    tags: ['nodejs', 'express', 'api', 'backend'],
    ownerId: 'team_learnity',
    chapters: [
      {
        id: 'nd_ch1',
        courseId: 'course_nodejs',
        order: 1,
        title: 'Premiers pas avec Express',
        lessons: [
          {
            id: 'nd_l1',
            chapterId: 'nd_ch1',
            title: 'Serveur Express et première route JSON',
            type: 'Texte',
            duration: '12 min',
            previewRank: 1,
            xpReward: 10,
            summary: 'Initialise une API REST claire et renvoie tes premières données JSON.',
            codeLanguage: 'NODE.JS',
            codeSnippet: `const express = require('express');
const app = express();

app.get('/api/cours/:id', (req, res) => {
  res.json({ id: req.params.id, titre: 'API REST' });
});

app.listen(3000);`,
            resources: [
              { id: 'res_nd_1', title: 'Guide complet API REST', fileName: 'guide-api-rest.pdf', type: 'pdf', size: '890 Ko' },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'course_flutter',
    slug: 'flutter-premiere-app-mobile',
    kind: 'training',
    title: 'Flutter : ta première app mobile',
    subtitle: 'Crée une application Android et iOS fluide avec Dart, les widgets Flutter et le stockage local.',
    domain: 'Développement mobile',
    technology: 'Flutter',
    level: 'Débutant',
    format: 'Vidéo',
    status: 'Publié',
    lessonCount: 15,
    quizCount: 5,
    totalDuration: '5 h 20',
    lifetimePriceFcfa: 18000,
    accentVariant: 'orange',
    iconText: '▢',
    prerequisites: 'Notions de programmation de base recommandées, mais débutants motivés acceptés.',
    objectives: [
      'Maîtriser le langage Dart et la logique des Widgets',
      'Construire des écrans responsives sur Android et iOS',
      'Connecter ton application mobile à une API REST',
    ],
    tags: ['flutter', 'dart', 'mobile'],
    ownerId: 'team_learnity',
    chapters: [
      {
        id: 'fl_ch1',
        courseId: 'course_flutter',
        order: 1,
        title: 'Démarrer avec Flutter & Dart',
        lessons: [
          {
            id: 'fl_l1',
            chapterId: 'fl_ch1',
            title: 'Tout est Widget dans Flutter',
            type: 'Vidéo',
            duration: '11:00',
            previewRank: 1,
            xpReward: 10,
            videoHeadline: 'StatelessWidget',
            summary: 'Découvre l’arbre de widgets Flutter et construis ton premier écran mobile.',
            codeLanguage: 'DART',
            codeSnippet: `class AccueilWidget extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return Scaffold(body: Center(child: Text('Learnity Mobile')));
  }
}`,
          },
        ],
      },
    ],
  },
  {
    id: 'course_ai',
    slug: 'coder-plus-vite-avec-ia',
    kind: 'training',
    title: 'Coder plus vite avec l’IA',
    subtitle: 'Utilise les assistants de code avec méthode pour déboguer, tester et apprendre sans perdre tes bases.',
    domain: 'IA',
    technology: 'IA',
    level: 'Débutant',
    format: 'Texte',
    status: 'Publié',
    isNew: true,
    lessonCount: 4,
    quizCount: 1,
    totalDuration: '2 h 30',
    lifetimePriceFcfa: 14000,
    accentVariant: 'dark',
    iconText: 'AI',
    prerequisites: 'Avoir déjà écrit quelques lignes de HTML, JS ou Python.',
    objectives: [
      'Formuler des prompts techniques précis',
      'Relire et corriger le code généré',
      'Automatiser les tests et la documentation',
    ],
    tags: ['ia', 'productivité', 'prompts'],
    ownerId: 'team_learnity',
    chapters: [
      {
        id: 'ai_ch1',
        courseId: 'course_ai',
        order: 1,
        title: 'Prompts techniques et contexte',
        lessons: [
          {
            id: 'ai_l1',
            chapterId: 'ai_ch1',
            title: 'Structurer un prompt clair pour générer du code fiable',
            type: 'Texte',
            duration: '12 min',
            previewRank: 1,
            xpReward: 10,
            summary:
              'Un bon prompt donne toujours le rôle, le contexte technique (langage, versions), les contraintes et le format attendu.',
            codeLanguage: 'PROMPT',
            codeSnippet: `Rôle : Développeur TypeScript senior.
Objectif : Écris une fonction pure formatFcfa(amount: number): string.
Contraintes :
- Arrondi à l'entier supérieur
- Séparateur de milliers français + suffixe " FCFA"
- Aucune dépendance externe`,
            keyTakeaway:
              'Spécifie toujours les entrées, les sorties et les cas limites avant de demander du code.',
            exercise: {
              prompt: 'Écris un prompt demandant une validation d’e-mail sans regex fragile.',
              hint: 'Précise les cas valides/invalides à tester et demande des tests unitaires en sortie.',
              solutionCode: `Écris isValidEmail(email: string) avec 4 tests unitaires couvrant espaces, absence de @ et domaine invalide.`,
            },
            resources: [
              {
                id: 'res_ai_1',
                title: 'Bibliothèque de prompts développeur',
                fileName: 'prompts-dev-learnity.pdf',
                type: 'pdf',
                size: '510 Ko',
              },
            ],
          },
          {
            id: 'ai_l2',
            chapterId: 'ai_ch1',
            title: 'Relire, simplifier et corriger le code généré',
            type: 'Texte',
            duration: '15 min',
            previewRank: 2,
            xpReward: 10,
            summary:
              'Apprends à repérer les hallucinations d’API, les failles de sécurité et les boucles inutiles avant de valider un commit.',
            codeLanguage: 'TYPESCRIPT',
            codeSnippet: `// Toujours valider les URLs externes générées
export function safeUrl(raw: string): string | null {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}`,
            keyTakeaway: 'Ne colle jamais un bloc généré sans en expliquer chaque ligne à voix haute.',
          },
        ],
      },
      {
        id: 'ai_ch2',
        courseId: 'course_ai',
        order: 2,
        title: 'Tests et débogage assistés',
        lessons: [
          {
            id: 'ai_l3',
            chapterId: 'ai_ch2',
            title: 'Générer des tests unitaires utiles',
            type: 'Texte',
            duration: '14 min',
            previewRank: 3,
            xpReward: 10,
            summary: 'Transforme tes règles métier en tests automatisés rapides avec node:test.',
          },
          {
            id: 'ai_l4',
            chapterId: 'ai_ch2',
            title: 'Quiz · Bonnes pratiques IA',
            type: 'Quiz',
            duration: '3 q.',
            previewRank: null,
            xpReward: 50,
            quizId: 'quiz_ai_practices',
            questionCount: 3,
            summary: 'Vérifie tes réflexes de relecture et de rédaction de prompts.',
          },
        ],
      },
    ],
  },
  {
    id: 'course_figma',
    slug: 'figma-designer-une-interface',
    kind: 'training',
    title: 'Figma : designer une interface',
    subtitle: 'Auto-layout, composants, typographie et maquettes haute fidélité prêtes pour les développeurs.',
    domain: 'Web design',
    technology: 'Figma',
    level: 'Débutant',
    format: 'Vidéo',
    status: 'Publié',
    isNew: true,
    lessonCount: 4,
    quizCount: 1,
    totalDuration: '3 h 15',
    lifetimePriceFcfa: 14000,
    accentVariant: 'yellow',
    iconText: 'Aa',
    prerequisites: 'Aucun prérequis en design.',
    objectives: [
      'Maîtriser Auto-Layout et les composants réutilisables',
      'Créer une charte graphique cohérente',
      'Exporter des maquettes propres pour le web et le mobile',
    ],
    tags: ['figma', 'ui', 'ux', 'design-system'],
    ownerId: 'team_learnity',
    chapters: [
      {
        id: 'fg_ch1',
        courseId: 'course_figma',
        order: 1,
        title: 'Grilles, typographie et Auto-Layout',
        lessons: [
          {
            id: 'fg_l1',
            chapterId: 'fg_ch1',
            title: 'Configurer une grille 12 colonnes et une échelle typo',
            type: 'Vidéo',
            duration: '12:40',
            previewRank: 1,
            xpReward: 10,
            videoHeadline: 'Auto-Layout',
            summary:
              'Construis des écrans alignés et faciles à adapter sur mobile en combinant grilles 12 colonnes et espacements multiples de 4 px.',
            codeLanguage: 'CSS TOKENS',
            codeSnippet: `:root {
  --space-sm: 8px;
  --space-md: 16px;
  --space-lg: 24px;
  --radius-card: 16px;
}`,
            keyTakeaway: 'Utilise Auto-Layout sur chaque carte et bouton pour éviter les décalages manuels.',
            resources: [
              {
                id: 'res_fg_1',
                title: 'Checklist UI & Accessibilité',
                fileName: 'checklist-ui-figma.pdf',
                type: 'pdf',
                size: '780 Ko',
              },
            ],
          },
          {
            id: 'fg_l2',
            chapterId: 'fg_ch1',
            title: 'Créer des composants et variantes de boutons',
            type: 'Vidéo',
            duration: '14:20',
            previewRank: 2,
            xpReward: 10,
            videoHeadline: 'Variants',
            summary: 'Centralise tes états Primary, Outline, Disabled et Hover en un seul composant Figma.',
          },
        ],
      },
      {
        id: 'fg_ch2',
        courseId: 'course_figma',
        order: 2,
        title: 'Du prototype au code',
        lessons: [
          {
            id: 'fg_l3',
            chapterId: 'fg_ch2',
            title: 'Préparer les tokens et exporter pour les développeurs',
            type: 'Vidéo',
            duration: '11:50',
            previewRank: 3,
            xpReward: 10,
            videoHeadline: 'Dev Mode',
            summary: 'Nomme tes couleurs et calques clairement pour accélérer l’intégration front-end.',
          },
          {
            id: 'fg_l4',
            chapterId: 'fg_ch2',
            title: 'Quiz · Systèmes de design',
            type: 'Quiz',
            duration: '3 q.',
            previewRank: null,
            xpReward: 50,
            quizId: 'quiz_figma_design',
            questionCount: 3,
            summary: 'Valide tes connaissances sur les composants et le contraste.',
          },
        ],
      },
    ],
  },
  {
    id: 'course_ecommerce',
    slug: 'lancer-gerer-boutique-en-ligne',
    kind: 'training',
    title: 'Boutique en ligne : vendre avec Wave & Orange Money',
    subtitle: 'Catalogue produit, tunnel de paiement local, gestion des stocks et suivi des commandes de A à Z.',
    domain: 'E-commerce',
    technology: 'Boutique en ligne',
    level: 'Débutant',
    format: 'Vidéo',
    status: 'Publié',
    isNew: true,
    lessonCount: 4,
    quizCount: 1,
    totalDuration: '3 h 00',
    lifetimePriceFcfa: 16000,
    accentVariant: 'peach',
    iconText: '₣',
    prerequisites: 'Aucun prérequis technique. Avoir une idée de produit ou de service.',
    objectives: [
      'Structurer des fiches produits qui convertissent',
      'Configurer Wave, Orange Money et la confirmation de commande',
      'Organiser la livraison locale et le service client WhatsApp',
    ],
    tags: ['e-commerce', 'wave', 'orange-money', 'vente'],
    ownerId: 'team_learnity',
    chapters: [
      {
        id: 'ec_ch1',
        courseId: 'course_ecommerce',
        order: 1,
        title: 'Catalogue et tunnel d’achat',
        lessons: [
          {
            id: 'ec_l1',
            chapterId: 'ec_ch1',
            title: 'Concevoir une fiche produit claire et rassurante',
            type: 'Vidéo',
            duration: '11:30',
            previewRank: 1,
            xpReward: 10,
            videoHeadline: 'Catalogue',
            summary:
              'Photos nettes, prix transparent en FCFA, délais de livraison à Dakar et en région : les 4 éléments décisifs avant le clic.',
            keyTakeaway: 'Affiche toujours les frais et délais de livraison avant l’étape de paiement.',
            resources: [
              {
                id: 'res_ec_1',
                title: 'Modèle de fiche produit & suivi stock',
                fileName: 'modele-boutique-learnity.pdf',
                type: 'pdf',
                size: '620 Ko',
              },
            ],
          },
          {
            id: 'ec_l2',
            chapterId: 'ec_ch1',
            title: 'Encaisser via Wave, Orange Money et carte',
            type: 'Vidéo',
            duration: '15:10',
            previewRank: 2,
            xpReward: 10,
            videoHeadline: 'Paiement FCFA',
            summary:
              'Comprends le cycle d’un paiement mobile (attente, webhook de confirmation, reçu client et rapprochement).',
            codeLanguage: 'JSON',
            codeSnippet: `{
  "reference": "CMD-2026-402",
  "method": "wave",
  "amountFcfa": 18500,
  "status": "paid"
}`,
          },
        ],
      },
      {
        id: 'ec_ch2',
        courseId: 'course_ecommerce',
        order: 2,
        title: 'Logistique et fidélisation',
        lessons: [
          {
            id: 'ec_l3',
            chapterId: 'ec_ch2',
            title: 'Suivre les commandes et automatiser les confirmations',
            type: 'Texte',
            duration: '12 min',
            previewRank: 3,
            xpReward: 10,
            summary: 'Mets en place un tableau de suivi simple entre la validation du paiement et le livreur.',
          },
          {
            id: 'ec_l4',
            chapterId: 'ec_ch2',
            title: 'Quiz · Gestion e-commerce',
            type: 'Quiz',
            duration: '3 q.',
            previewRank: null,
            xpReward: 50,
            quizId: 'quiz_ecom_gestion',
            questionCount: 3,
            summary: 'Valide tes acquis sur le tunnel d’achat et le rapprochement.',
          },
        ],
      },
    ],
  },
];

// UNCHK Reinforcement UE courses (same engine, kind = 'reinforcement')
export const RENFORCEMENT_COURSES: Course[] = [
  {
    id: 'ue_inf351',
    slug: 'inf351-programmation-web-avancee',
    kind: 'reinforcement',
    ueCode: 'INF351',
    semester: 'S5',
    credits: 6,
    examPrepReady: true,
    title: 'Programmation web avancée',
    subtitle: 'Architecture client-serveur, API REST Node.js/Express, authentification et déploiement — calé sur le programme IDA L3 S5.',
    domain: 'Renforcement UNCHK',
    technology: 'Node.js / Web',
    level: 'Intermédiaire',
    format: 'Texte',
    status: 'Publié',
    lessonCount: 12,
    quizCount: 4,
    hasFinalTest: true,
    totalDuration: '6 h 00',
    lifetimePriceFcfa: 0,
    accentVariant: 'dark',
    iconText: 'INF351',
    prerequisites: 'Bases du web (HTML/CSS/JS) vues en L1–L2.',
    objectives: [
      "Comprendre l'architecture client, serveur et API",
      'Créer une API REST complète avec Node.js et Express',
      'Sécuriser les mots de passe (bcrypt) et les sessions',
      'Réussir l’examen final INF351',
    ],
    tags: ['unchk', 'ida', 'l3', 's5'],
    ownerId: 'team_learnity',
    chapters: [
      {
        id: 'inf351_ch1',
        courseId: 'ue_inf351',
        order: 1,
        title: "Architecture d'une application web",
        description: 'Client, serveur, API : qui fait quoi, et comment ils se parlent.',
        lessons: [
          {
            id: 'inf351_l1',
            chapterId: 'inf351_ch1',
            title: 'Le cycle requête / réponse HTTP',
            type: 'Texte',
            duration: '15 min',
            previewRank: null,
            xpReward: 10,
            summary: 'Chaque échange web repose sur une requête HTTP (verbe + URL + en-têtes) et une réponse (statut + corps JSON ou HTML).',
            codeLanguage: 'HTTP',
            codeSnippet: `GET /api/etudiants HTTP/1.1
Host: api.learnity.sn
Accept: application/json`,
            keyTakeaway: 'Retiens les codes 200 (OK), 201 (Created), 400 (Bad Request), 401 (Unauthorized) et 404 (Not Found).',
            resources: [
              { id: 'res_inf351_1', title: 'Guide complet INF351 (PDF Learnity)', fileName: 'guide-inf351-learnity.pdf', type: 'pdf', size: '1.8 Mo' },
              { id: 'res_inf351_2', title: 'Fiche synthèse Chapitre 1', fileName: 'fiche-inf351-ch1.pdf', type: 'pdf', size: '350 Ko' },
            ],
          },
        ],
      },
      {
        id: 'inf351_ch2',
        courseId: 'ue_inf351',
        order: 2,
        title: 'Créer une API REST avec Node.js et Express',
        description: 'Routes, paramètres, codes HTTP et JSON.',
        lessons: [
          {
            id: 'inf351_l2',
            chapterId: 'inf351_ch2',
            title: 'Routes Express, paramètres et middleware JSON',
            type: 'Texte',
            duration: '20 min',
            previewRank: null,
            xpReward: 10,
            summary: 'Routes, paramètres, codes HTTP et JSON expliqués avec du code exécutable.',
            codeLanguage: 'NODE.JS',
            codeSnippet: `const express = require('express');
const app = express();

app.get('/api/cours/:id', (req, res) => {
  res.json({ id: req.params.id, titre: 'API REST' });
});

app.listen(3000);`,
            keyTakeaway: 'Toujours activer app.use(express.json()) pour lire req.body en JSON.',
          },
        ],
      },
      {
        id: 'inf351_ch3',
        courseId: 'ue_inf351',
        order: 3,
        title: 'Authentification et sessions',
        description: 'Mots de passe hachés, sessions, jetons : sécuriser l’accès.',
        lessons: [
          {
            id: 'inf351_l3',
            chapterId: 'inf351_ch3',
            title: 'Hachage bcrypt et cookies httpOnly',
            type: 'Texte',
            duration: '18 min',
            previewRank: null,
            xpReward: 10,
            summary: 'Ne jamais stocker un mot de passe en clair : utilise bcrypt ou argon2 et des sessions sécurisées.',
            codeLanguage: 'NODE.JS',
            codeSnippet: `const hash = await bcrypt.hash(password, 12);
const valid = await bcrypt.compare(inputPassword, hash);`,
          },
        ],
      },
      {
        id: 'inf351_ch4',
        courseId: 'ue_inf351',
        order: 4,
        title: 'Déployer son application',
        description: "Variables d'environnement, base de données et mise en ligne.",
        lessons: [
          {
            id: 'inf351_l4',
            chapterId: 'inf351_ch4',
            title: "Variables d'environnement et mise en production",
            type: 'Texte',
            duration: '14 min',
            previewRank: null,
            xpReward: 10,
            summary: 'Sépare les secrets dans .env et prépare ton serveur pour la production.',
          },
        ],
      },
    ],
  },
  {
    id: 'ue_inf352',
    slug: 'inf352-bases-de-donnees-avancees',
    kind: 'reinforcement',
    ueCode: 'INF352',
    semester: 'S5',
    credits: 6,
    examPrepReady: true,
    title: 'Bases de données avancées',
    subtitle: 'Modélisation avancée, indexation, transactions ACID, triggers et optimisation de requêtes SQL.',
    domain: 'Renforcement UNCHK',
    technology: 'SQL / Postgres',
    level: 'Intermédiaire',
    format: 'Texte',
    status: 'Publié',
    lessonCount: 10,
    quizCount: 4,
    totalDuration: '5 h 00',
    lifetimePriceFcfa: 0,
    accentVariant: 'dark',
    iconText: 'INF352',
    prerequisites: 'Bases du SQL (SELECT, JOIN, GROUP BY).',
    objectives: ['Maîtriser les transactions ACID', 'Optimiser avec les index B-Tree', 'Écrire des vues et fonctions SQL'],
    tags: ['unchk', 'sql', 's5'],
    ownerId: 'team_learnity',
    chapters: [
      {
        id: 'inf352_ch1',
        courseId: 'ue_inf352',
        order: 1,
        title: 'Transactions et isolation ACID',
        description: 'Atomicité, cohérence, isolation et durabilité en SQL.',
        lessons: [
          {
            id: 'inf352_l1',
            chapterId: 'inf352_ch1',
            title: 'BEGIN, COMMIT et ROLLBACK en pratique',
            type: 'Texte',
            duration: '15 min',
            previewRank: null,
            xpReward: 10,
            summary: 'Garantis l’intégrité des paiements et des écritures multiples grâce aux transactions SQL.',
            codeLanguage: 'SQL',
            codeSnippet: `BEGIN;
UPDATE comptes SET solde = solde - 5000 WHERE id = 1;
UPDATE comptes SET solde = solde + 5000 WHERE id = 2;
COMMIT;`,
          },
        ],
      },
    ],
  },
  {
    id: 'ue_inf353',
    slug: 'inf353-genie-logiciel',
    kind: 'reinforcement',
    ueCode: 'INF353',
    semester: 'S5',
    credits: 5,
    examPrepReady: false,
    title: 'Génie logiciel',
    subtitle: 'Cycle de vie logiciel, UML, méthodes agiles Scrum, tests unitaires et qualité de code.',
    domain: 'Renforcement UNCHK',
    technology: 'UML & Agile',
    level: 'Intermédiaire',
    format: 'Texte',
    status: 'Publié',
    lessonCount: 8,
    quizCount: 3,
    totalDuration: '4 h 00',
    lifetimePriceFcfa: 0,
    accentVariant: 'dark',
    iconText: 'INF353',
    prerequisites: 'Programmation orientée objet.',
    objectives: ['Concevoir des diagrammes UML clairs', 'Piloter un sprint Scrum', 'Rédiger des tests unitaires fiables'],
    tags: ['unchk', 'uml', 'agile', 's5'],
    ownerId: 'team_learnity',
    chapters: [
      {
        id: 'inf353_ch1',
        courseId: 'ue_inf353',
        order: 1,
        title: 'Modélisation UML et diagrammes de classes',
        description: 'Cas d’utilisation, classes et séquences.',
        lessons: [
          {
            id: 'inf353_l1',
            chapterId: 'inf353_ch1',
            title: 'Relations d’association, agrégation et composition',
            type: 'Texte',
            duration: '14 min',
            previewRank: null,
            xpReward: 10,
            summary: 'Savoir traduire un cahier des charges en diagramme de classes propre.',
          },
        ],
      },
    ],
  },
  {
    id: 'ue_inf354',
    slug: 'inf354-reseaux-et-securite',
    kind: 'reinforcement',
    ueCode: 'INF354',
    semester: 'S5',
    credits: 5,
    examPrepReady: false,
    title: 'Réseaux et sécurité',
    subtitle: 'Modèle OSI, TCP/IP, routage, DNS, HTTPS/TLS et bonnes pratiques de sécurité applicative.',
    domain: 'Renforcement UNCHK',
    technology: 'Réseaux',
    level: 'Intermédiaire',
    format: 'Texte',
    status: 'Publié',
    lessonCount: 8,
    quizCount: 3,
    totalDuration: '4 h 15',
    lifetimePriceFcfa: 0,
    accentVariant: 'dark',
    iconText: 'INF354',
    prerequisites: 'Notions de système d’exploitation.',
    objectives: ['Maîtriser le découpage TCP/IP et sous-réseaux', 'Comprendre TLS et les certificats', 'Prévenir les failles XSS et SQLi'],
    tags: ['unchk', 'reseaux', 'securite', 's5'],
    ownerId: 'team_learnity',
    chapters: [
      {
        id: 'inf354_ch1',
        courseId: 'ue_inf354',
        order: 1,
        title: 'Architecture TCP/IP et adressage',
        description: 'Couches réseau, ports et routage.',
        lessons: [
          {
            id: 'inf354_l1',
            chapterId: 'inf354_ch1',
            title: 'Comprendre les masques CIDR et ports TCP',
            type: 'Texte',
            duration: '16 min',
            previewRank: null,
            xpReward: 10,
            summary: 'Calculer rapidement un sous-réseau et diagnostiquer avec ping / traceroute.',
          },
        ],
      },
    ],
  },
];

export const FILIERES: FiliereItem[] = [
  {
    id: 'fil_ida',
    code: 'IDA',
    name: "Informatique, Développement d'Applications (IDA)",
    university: 'UNCHK — Université numérique Cheikh Hamidou Kane',
    status: 'Ouverte',
    semesters: ['S1 · L1', 'S2 · L1', 'S3 · L2', 'S4 · L2', 'S5 · L3', 'S6 · L3'],
  },
  {
    id: 'fil_agn',
    code: 'AGN',
    name: 'Arts graphiques et numériques',
    university: 'UNCHK — Université numérique Cheikh Hamidou Kane',
    status: 'Bientôt',
    semesters: ['S1 · L1', 'S2 · L1'],
  },
];

export const UE_DIRECTORY: UeDirectoryItem[] = [
  // L3 S5
  {
    code: 'INF351',
    title: 'Programmation web avancée',
    university: 'UNCHK',
    filiere: "Informatique, Développement d'Applications (IDA)",
    level: 'L3',
    semester: 'S5',
    credits: 6,
    academicYear: '2026-2027',
    status: 'Publiée',
    examPrepReady: true,
    courseSlug: 'inf351-programmation-web-avancee',
  },
  {
    code: 'INF352',
    title: 'Bases de données avancées',
    university: 'UNCHK',
    filiere: "Informatique, Développement d'Applications (IDA)",
    level: 'L3',
    semester: 'S5',
    credits: 6,
    academicYear: '2026-2027',
    status: 'Publiée',
    examPrepReady: true,
    courseSlug: 'inf352-bases-de-donnees-avancees',
  },
  {
    code: 'INF353',
    title: 'Génie logiciel',
    university: 'UNCHK',
    filiere: "Informatique, Développement d'Applications (IDA)",
    level: 'L3',
    semester: 'S5',
    credits: 5,
    academicYear: '2026-2027',
    status: 'Publiée',
    examPrepReady: false,
    courseSlug: 'inf353-genie-logiciel',
  },
  {
    code: 'INF354',
    title: 'Réseaux et sécurité',
    university: 'UNCHK',
    filiere: "Informatique, Développement d'Applications (IDA)",
    level: 'L3',
    semester: 'S5',
    credits: 5,
    academicYear: '2026-2027',
    status: 'Brouillon',
    examPrepReady: false,
    courseSlug: 'inf354-reseaux-et-securite',
  },
  // L1 S1
  {
    code: 'INF111',
    title: 'Algorithmique et programmation C',
    university: 'UNCHK',
    filiere: "Informatique, Développement d'Applications (IDA)",
    level: 'L1',
    semester: 'S1',
    credits: 6,
    academicYear: '2026-2027',
    status: 'Publiée',
    examPrepReady: true,
    courseSlug: 'inf351-programmation-web-avancee',
  },
  {
    code: 'INF112',
    title: 'Architecture des ordinateurs',
    university: 'UNCHK',
    filiere: "Informatique, Développement d'Applications (IDA)",
    level: 'L1',
    semester: 'S1',
    credits: 5,
    academicYear: '2026-2027',
    status: 'Publiée',
    examPrepReady: true,
    courseSlug: 'inf354-reseaux-et-securite',
  },
  // L1 S2
  {
    code: 'INF121',
    title: 'Initiation au développement web (HTML/CSS)',
    university: 'UNCHK',
    filiere: "Informatique, Développement d'Applications (IDA)",
    level: 'L1',
    semester: 'S2',
    credits: 6,
    academicYear: '2026-2027',
    status: 'Publiée',
    examPrepReady: true,
    courseSlug: 'inf351-programmation-web-avancee',
  },
  // L2 S3
  {
    code: 'INF231',
    title: 'Programmation orientée objet (Java)',
    university: 'UNCHK',
    filiere: "Informatique, Développement d'Applications (IDA)",
    level: 'L2',
    semester: 'S3',
    credits: 6,
    academicYear: '2026-2027',
    status: 'Publiée',
    examPrepReady: true,
    courseSlug: 'inf353-genie-logiciel',
  },
  // L2 S4
  {
    code: 'INF241',
    title: 'Bases de données relationnelles & SQL',
    university: 'UNCHK',
    filiere: "Informatique, Développement d'Applications (IDA)",
    level: 'L2',
    semester: 'S4',
    credits: 6,
    academicYear: '2026-2027',
    status: 'Publiée',
    examPrepReady: true,
    courseSlug: 'inf352-bases-de-donnees-avancees',
  },
];

export const QUIZZES: Quiz[] = [
  {
    id: 'quiz_html_bases',
    courseId: 'course_html_css',
    chapterId: 'hc_ch1',
    chapterTitle: 'Découvrir le HTML5',
    title: 'Quiz · Bases du HTML5',
    courseLabel: 'HTML & CSS : construis ton premier site',
    durationSeconds: 480,
    passScorePercent: 60,
    xpReward: 50,
    questions: [
      {
        id: 'qhb1',
        prompt: 'Combien de balises <h1> est-il recommandé d’utiliser par page HTML ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'Autant que de paragraphes' },
          { id: 'b', label: 'B', text: 'Une seule balise <h1> pour le titre principal' },
          { id: 'c', label: 'C', text: 'Aucune, uniquement <h2>' },
          { id: 'd', label: 'D', text: 'Exactement trois' },
        ],
        correctChoiceIds: ['b'],
        explanation:
          'Une seule balise <h1> par page clarifie la hiérarchie du document pour les lecteurs d’écran et les moteurs de recherche.',
        hint: 'Pense à la hiérarchie d’un livre : il n’y a qu’un seul titre principal par page.',
        chapterTitle: 'Découvrir le HTML5',
      },
      {
        id: 'qhb2',
        prompt: 'Quel attribut permet de définir la destination d’un lien <a> ?',
        code: `<a ____="https://learnity.sn">Découvrir Learnity</a>`,
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'src' },
          { id: 'b', label: 'B', text: 'href' },
          { id: 'c', label: 'C', text: 'link' },
          { id: 'd', label: 'D', text: 'target' },
        ],
        correctChoiceIds: ['b'],
        explanation:
          'L’attribut href (Hypertext Reference) indique l’URL cible d’une balise <a>, alors que src est utilisé pour les images ou scripts.',
        hint: 'Ce sigle vient de « Hypertext Reference ».',
        chapterTitle: 'Découvrir le HTML5',
      },
      {
        id: 'qhb3',
        prompt: 'Quelle balise HTML5 encadre le contenu principal unique de la page ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: '<header>' },
          { id: 'b', label: 'B', text: '<main>' },
          { id: 'c', label: 'C', text: '<nav>' },
          { id: 'd', label: 'D', text: '<footer>' },
        ],
        correctChoiceIds: ['b'],
        explanation:
          'La balise sémantique <main> identifie la zone de contenu central d’une page, distincte de l’en-tête (<header>) et du pied de page (<footer>).',
        hint: 'Son nom anglais signifie littéralement « principal ».',
        chapterTitle: 'Découvrir le HTML5',
      },
    ],
  },
  {
    id: 'quiz_react_bases',
    courseId: 'course_react',
    chapterId: 'react_ch1',
    chapterTitle: 'Les bases de React',
    title: 'Quiz · Les bases de React',
    courseLabel: 'React : de zéro à ta première app',
    durationSeconds: 480,
    passScorePercent: 60,
    xpReward: 50,
    questions: [
      {
        id: 'qrb1',
        prompt: 'Comment doit toujours commencer le nom d’un composant React ?',
        code: `function ____() {
  return <h1>Bienvenue !</h1>;
}`,
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'Par une minuscule' },
          { id: 'b', label: 'B', text: 'Par une majuscule (PascalCase)' },
          { id: 'c', label: 'C', text: 'Par un tiret bas (_)' },
          { id: 'd', label: 'D', text: 'Par le préfixe use' },
        ],
        correctChoiceIds: ['b'],
        explanation:
          'React distingue les balises HTML natives (<div>, <h1>) des composants personnalisés (<CarteCours />) grâce à la majuscule initiale.',
        hint: 'C’est la convention qui permet au JSX de savoir qu’il ne s’agit pas d’une balise HTML standard.',
        chapterTitle: 'Les bases de React',
      },
      {
        id: 'qrb2',
        prompt: 'Dans quel sens circulent les props en React ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'Du composant parent vers le composant enfant, en lecture seule' },
          { id: 'b', label: 'B', text: 'De l’enfant vers le parent automatiquement' },
          { id: 'c', label: 'C', text: 'Les props sont modifiables directement par l’enfant' },
          { id: 'd', label: 'D', text: 'Uniquement via localStorage' },
        ],
        correctChoiceIds: ['a'],
        explanation:
          'Les props sont passées du parent à l’enfant et restent en lecture seule dans le composant qui les reçoit.',
        hint: 'Un flux de données unidirectionnel : pense à l’arbre parent → enfant.',
        chapterTitle: 'Les bases de React',
      },
      {
        id: 'qrb3',
        prompt: 'Que retourne principalement un composant fonctionnel React ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'Du JSX décrivant l’interface' },
          { id: 'b', label: 'B', text: 'Une requête SQL' },
          { id: 'c', label: 'C', text: 'Un fichier CSS compilé' },
          { id: 'd', label: 'D', text: 'Une classe DOM manuelle' },
        ],
        correctChoiceIds: ['a'],
        explanation:
          'Un composant React est une fonction JavaScript qui retourne du JSX (ou null) pour décrire ce qui doit être affiché.',
        hint: 'Cette syntaxe ressemble à du HTML écrit directement dans JavaScript.',
        chapterTitle: 'Les bases de React',
      },
    ],
  },
  {
    id: 'quiz_react_hooks',
    courseId: 'course_react',
    chapterId: 'react_ch2',
    chapterTitle: 'État et hooks',
    title: 'Quiz · État et hooks',
    courseLabel: 'React : de zéro à ta première app',
    durationSeconds: 504,
    passScorePercent: 60,
    xpReward: 50,
    questions: [
      {
        id: 'qr1',
        prompt: 'Quelle est la différence entre props et state dans un composant React ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'Les props viennent du parent ; le state est géré en interne par le composant' },
          { id: 'b', label: 'B', text: 'Le state est toujours constant alors que les props changent toutes seules' },
          { id: 'c', label: 'C', text: 'Il n’y a aucune différence' },
          { id: 'd', label: 'D', text: 'Les props servent uniquement pour le CSS' },
        ],
        correctChoiceIds: ['a'],
        explanation:
          'Les props proviennent du composant parent et sont en lecture seule, tandis que le state représente la mémoire interne modifiable d’un composant.',
        hint: 'Relis la leçon « Les props (révision) » : qui possède la donnée ?',
        chapterTitle: 'État et hooks',
      },
      {
        id: 'qr2',
        prompt: 'Quelle méthode permet de mettre à jour une valeur créée avec useState(0) ?',
        code: `const [count, setCount] = useState(0);`,
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'Modifier la variable directement (count = 1)' },
          { id: 'b', label: 'B', text: 'Appeler la fonction setter (setCount(1))' },
          { id: 'c', label: 'C', text: 'Recharger la page avec window.location' },
          { id: 'd', label: 'D', text: 'Utiliser document.querySelector' },
        ],
        correctChoiceIds: ['b'],
        explanation:
          'Seul l’appel à la fonction setter (setCount) informe React qu’il faut réafficher le composant avec la nouvelle valeur.',
        hint: 'useState renvoie deux éléments dans un tableau : la valeur et une fonction dédiée pour la changer.',
        chapterTitle: 'État et hooks',
      },
      {
        id: 'qr3',
        prompt: 'À quoi sert le deuxième argument [count] de useEffect ?',
        code: `useEffect(() => {
  document.title = \`\${count} clics\`;
}, [count]);`,
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'Ré-exécuter l’effet uniquement quand count change' },
          { id: 'b', label: 'B', text: 'Réinitialiser count à zéro après chaque clic' },
          { id: 'c', label: 'C', text: 'Empêcher l’effet de se lancer au montage' },
          { id: 'd', label: 'D', text: 'Exporter count vers le parent' },
        ],
        correctChoiceIds: ['a'],
        explanation:
          'Le tableau de dépendances indique à React de relancer l’effet uniquement lorsque l’une des valeurs listées (ici count) change.',
        hint: 'On l’appelle le « tableau de dépendances ».',
        chapterTitle: 'État et hooks',
      },
    ],
  },
  {
    id: 'quiz_react_api',
    courseId: 'course_react',
    chapterId: 'react_ch3',
    chapterTitle: 'Données et API',
    title: 'Quiz · Données et API',
    courseLabel: 'React : de zéro à ta première app',
    durationSeconds: 480,
    passScorePercent: 60,
    xpReward: 50,
    questions: [
      {
        id: 'qra1',
        prompt: 'Pourquoi prévoir un état loading lors d’un appel fetch() dans React ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'Pour informer l’utilisateur pendant que la requête réseau est en cours' },
          { id: 'b', label: 'B', text: 'Pour bloquer le navigateur pendant 10 secondes' },
          { id: 'c', label: 'C', text: 'Parce que fetch est synchrone' },
          { id: 'd', label: 'D', text: 'Pour éviter d’écrire du JSX' },
        ],
        correctChoiceIds: ['a'],
        explanation:
          'Un appel réseau est asynchrone : afficher un état de chargement évite un écran vide ou des erreurs de rendu avant l’arrivée des données.',
        hint: 'Pense à l’expérience utilisateur entre l’envoi de la requête et la réponse du serveur.',
        chapterTitle: 'Données et API',
      },
      {
        id: 'qra2',
        prompt: 'Que vérifie response.ok après un await fetch(url) ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'Que le statut HTTP est compris entre 200 et 299' },
          { id: 'b', label: 'B', text: 'Que l’utilisateur est connecté au Wi-Fi' },
          { id: 'c', label: 'C', text: 'Que le JSON contient au moins 10 éléments' },
          { id: 'd', label: 'D', text: 'Que la réponse est en HTML' },
        ],
        correctChoiceIds: ['a'],
        explanation:
          'fetch() ne rejette pas automatiquement les erreurs HTTP 404 ou 500 : il faut vérifier response.ok pour déclencher l’état d’erreur.',
        hint: 'fetch ne lève pas d’exception sur une 404 : quel indicateur booléen de Response faut-il tester ?',
        chapterTitle: 'Données et API',
      },
      {
        id: 'qra3',
        prompt: 'Quel hook lance généralement le chargement initial des données au montage ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'useEffect avec []' },
          { id: 'b', label: 'B', text: 'useStyle' },
          { id: 'c', label: 'C', text: 'useHtml' },
          { id: 'd', label: 'D', text: 'useLoop' },
        ],
        correctChoiceIds: ['a'],
        explanation:
          'useEffect(..., []) exécute la récupération des données juste après le premier affichage du composant.',
        hint: 'C’est le hook dédié aux effets de bord et appels réseau au montage.',
        chapterTitle: 'Données et API',
      },
    ],
  },
  {
    id: 'quiz_react_final',
    courseId: 'course_react',
    chapterTitle: 'Tous les chapitres',
    title: 'Test final · React',
    courseLabel: 'React : de zéro à ta première app',
    durationSeconds: 900,
    passScorePercent: 50,
    xpReward: 100,
    isFinalTest: true,
    questions: [
      {
        id: 'qrf1',
        prompt: 'À quoi sert le tableau de dépendances [] dans useEffect ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'Exécuter l’effet uniquement au premier affichage' },
          { id: 'b', label: 'B', text: 'Désactiver complètement l’effet' },
          { id: 'c', label: 'C', text: 'Stocker des styles CSS' },
          { id: 'd', label: 'D', text: 'Créer des routes API' },
        ],
        correctChoiceIds: ['a'],
        explanation: 'Un tableau vide [] indique à React de n’exécuter l’effet qu’au montage initial.',
        hint: 'Aucune dépendance listée = rien ne peut déclencher une ré-exécution après le montage.',
        chapterTitle: 'État et hooks',
      },
      {
        id: 'qrf2',
        prompt: 'Que doit retourner un composant React valide ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'Du JSX (ou null)' },
          { id: 'b', label: 'B', text: 'Un fichier SQL' },
          { id: 'c', label: 'C', text: 'Toujours un tableau vide' },
          { id: 'd', label: 'D', text: 'Une promesse non résolue' },
        ],
        correctChoiceIds: ['a'],
        explanation: 'Un composant retourne du JSX décrivant l’interface, ou null pour ne rien afficher.',
        hint: 'Revois la toute première leçon « Pourquoi React ? ».',
        chapterTitle: 'Les bases de React',
      },
    ],
  },
  {
    id: 'quiz_js_basics',
    courseId: 'course_js',
    chapterId: 'js_ch1',
    chapterTitle: 'Variables, types et conditions',
    title: 'Quiz · Les bases de JavaScript',
    courseLabel: 'JavaScript moderne : les bases solides',
    durationSeconds: 600,
    passScorePercent: 60,
    xpReward: 50,
    questions: [
      {
        id: 'qj1',
        prompt: 'Que renvoie [12, 15, 9].reduce((a, b) => a + b, 0) ?',
        code: `const notes = [12, 15, 9];
const total = notes.reduce((a, b) => a + b, 0);`,
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: '12' },
          { id: 'b', label: 'B', text: '36' },
          { id: 'c', label: 'C', text: '[12, 15, 9]' },
          { id: 'd', label: 'D', text: 'undefined' },
        ],
        correctChoiceIds: ['b'],
        explanation: 'reduce additionne chaque élément en partant de 0 : 12 + 15 + 9 = 36.',
        hint: 'L’accumulateur démarre à 0 et ajoute chaque note une par une.',
        chapterTitle: 'Variables, types et conditions',
      },
      {
        id: 'qj2',
        prompt: 'Quel opérateur compare à la fois la valeur et le type en JavaScript ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: '==' },
          { id: 'b', label: 'B', text: '===' },
          { id: 'c', label: 'C', text: '=' },
          { id: 'd', label: 'D', text: '!=' },
        ],
        correctChoiceIds: ['b'],
        explanation: '=== vérifie l’égalité stricte sans conversion implicite de type.',
        hint: 'C’est l’opérateur d’égalité stricte à trois signes.',
        chapterTitle: 'Variables, types et conditions',
      },
      {
        id: 'qj3',
        prompt: 'Quelle est la différence entre let et const ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'Aucune : ce sont deux synonymes' },
          { id: 'b', label: 'B', text: 'const empêche de réassigner la variable' },
          { id: 'c', label: 'C', text: 'let a une portée globale uniquement' },
          { id: 'd', label: 'D', text: 'const ne s’utilise qu’avec des nombres' },
        ],
        correctChoiceIds: ['b'],
        explanation:
          'Avec const total = 0; puis total = 5;, JavaScript lève une erreur. Avec let, la réassignation est permise.',
        hint: 'L’un des deux mots-clés interdit de réaffecter une nouvelle valeur avec =.',
        chapterTitle: 'Variables, types et conditions',
      },
    ],
  },
  {
    id: 'quiz_ai_practices',
    courseId: 'course_ai',
    chapterId: 'ai_ch2',
    chapterTitle: 'Tests et débogage assistés',
    title: 'Quiz · Bonnes pratiques IA',
    courseLabel: 'Coder plus vite avec l’IA',
    durationSeconds: 480,
    passScorePercent: 60,
    xpReward: 50,
    questions: [
      {
        id: 'qai1',
        prompt: 'Quels éléments rendent un prompt technique vraiment exploitable ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'Rôle, contexte technique, contraintes et format de sortie attendu' },
          { id: 'b', label: 'B', text: 'Une phrase très vague sans langage précisé' },
          { id: 'c', label: 'C', text: 'Copier uniquement le nom du dossier' },
          { id: 'd', label: 'D', text: 'Éviter de mentionner les cas limites' },
        ],
        correctChoiceIds: ['a'],
        explanation:
          'Préciser le rôle, le stack, les contraintes et la signature attendue réduit fortement les réponses hors-sujet.',
        hint: 'Revois la leçon 1 du chapitre « Prompts techniques et contexte ».',
        chapterTitle: 'Prompts techniques et contexte',
      },
      {
        id: 'qai2',
        prompt: 'Que vérifier impérativement avant d’accepter une URL externe générée par une IA ?',
        code: `const u = new URL(raw);
return u.protocol === 'https:' ? u.toString() : null;`,
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'Que le protocole est bien http/https sûr et qu’il ne s’agit pas d’une API inventée' },
          { id: 'b', label: 'B', text: 'Uniquement la longueur du texte' },
          { id: 'c', label: 'C', text: 'Rien, le code généré est toujours exact' },
          { id: 'd', label: 'D', text: 'Que le commentaire contient un emoji' },
        ],
        correctChoiceIds: ['a'],
        explanation:
          'On doit toujours relire chaque ligne, valider les protocoles (bloquer javascript:) et tester le code avant de l’intégrer.',
        hint: 'Regarde le test effectué sur u.protocol dans l’extrait TypeScript.',
        chapterTitle: 'Prompts techniques et contexte',
      },
      {
        id: 'qai3',
        prompt: 'Comment tirer le meilleur parti de l’IA pour tester une fonction métier ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'Lister les cas limites attendus et demander des tests unitaires vérifiables' },
          { id: 'b', label: 'B', text: 'Supprimer tous les tests existants' },
          { id: 'c', label: 'C', text: 'Tester uniquement quand tout est déjà en production' },
          { id: 'd', label: 'D', text: 'Ignorer les cas invalides' },
        ],
        correctChoiceIds: ['a'],
        explanation:
          'Décrire les cas nominaux et les cas d’erreur permet à l’IA de produire des tests unitaires ciblés avec node:test.',
        hint: 'Pense à l’exercice sur isValidEmail : quels cas avais-tu à préciser ?',
        chapterTitle: 'Tests et débogage assistés',
      },
    ],
  },
  {
    id: 'quiz_figma_design',
    courseId: 'course_figma',
    chapterId: 'fg_ch2',
    chapterTitle: 'Du prototype au code',
    title: 'Quiz · Systèmes de design',
    courseLabel: 'Figma : designer une interface',
    durationSeconds: 480,
    passScorePercent: 60,
    xpReward: 50,
    questions: [
      {
        id: 'qfg1',
        prompt: 'À quoi sert Auto-Layout sur les cartes et boutons dans Figma ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'Gérer automatiquement les espacements, alignements et redimensionnements' },
          { id: 'b', label: 'B', text: 'Convertir automatiquement une image PNG en vidéo' },
          { id: 'c', label: 'C', text: 'Déployer une base de données PostgreSQL' },
          { id: 'd', label: 'D', text: 'Supprimer toutes les couleurs' },
        ],
        correctChoiceIds: ['a'],
        explanation:
          'Auto-Layout fonctionne comme Flexbox : quand le texte change, la carte ou le bouton s’adapte sans décalage manuel.',
        hint: 'Compare son fonctionnement à Flexbox pour éviter les repositionnements à la main.',
        chapterTitle: 'Grilles, typographie et Auto-Layout',
      },
      {
        id: 'qfg2',
        prompt: 'Pourquoi créer des Variants sur un composant Bouton ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'Regrouper Primary, Outline, Hover et Disabled dans un même composant' },
          { id: 'b', label: 'B', text: 'Dupliquer le fichier 10 fois' },
          { id: 'c', label: 'C', text: 'Empêcher les développeurs de voir les espacements' },
          { id: 'd', label: 'D', text: 'Supprimer la grille 12 colonnes' },
        ],
        correctChoiceIds: ['a'],
        explanation:
          'Les Variants centralisent les états d’un composant afin de garder une interface cohérente et facile à maintenir.',
        hint: 'Un bouton a plusieurs états visuels dans une interface (actif, contour, désactivé…).',
        chapterTitle: 'Grilles, typographie et Auto-Layout',
      },
      {
        id: 'qfg3',
        prompt: 'Pourquoi nommer clairement ses tokens et calques avant de passer en Dev Mode ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'Pour accélérer l’intégration CSS (--space-md, --radius-card) sans ambiguïté' },
          { id: 'b', label: 'B', text: 'Pour ralentir l’équipe front-end' },
          { id: 'c', label: 'C', text: 'Pour cacher les marges' },
          { id: 'd', label: 'D', text: 'Pour désactiver le responsive' },
        ],
        correctChoiceIds: ['a'],
        explanation:
          'Des tokens nommés proprement (--space-sm, --space-md) se traduisent directement en variables CSS côté code.',
        hint: 'Regarde les variables CSS présentées dans la section « Grilles, typographie et Auto-Layout ».',
        chapterTitle: 'Du prototype au code',
      },
    ],
  },
  {
    id: 'quiz_ecom_gestion',
    courseId: 'course_ecommerce',
    chapterId: 'ec_ch2',
    chapterTitle: 'Logistique et fidélisation',
    title: 'Quiz · Gestion e-commerce',
    courseLabel: 'Boutique en ligne : vendre avec Wave & Orange Money',
    durationSeconds: 480,
    passScorePercent: 60,
    xpReward: 50,
    questions: [
      {
        id: 'qec1',
        prompt: 'Quand faut-il afficher les frais et délais de livraison sur une boutique en ligne ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'Dès la fiche produit ou avant l’étape de paiement pour rassurer le client' },
          { id: 'b', label: 'B', text: 'Uniquement 3 jours après le paiement Wave' },
          { id: 'c', label: 'C', text: 'Jamais, pour garder la surprise' },
          { id: 'd', label: 'D', text: 'Seulement dans un fichier interne admin' },
        ],
        correctChoiceIds: ['a'],
        explanation:
          'La transparence sur le prix total en FCFA et les délais à Dakar/en région réduit fortement l’abandon de panier.',
        hint: 'Pense à ce qui rassure un acheteur avant de cliquer sur « Payer ».',
        chapterTitle: 'Catalogue et tunnel d’achat',
      },
      {
        id: 'qec2',
        prompt: 'Que confirme le webhook Wave ou Orange Money côté serveur ?',
        code: `{
  "reference": "CMD-2026-402",
  "method": "wave",
  "amountFcfa": 18500,
  "status": "paid"
}`,
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'Que le paiement est bien encaissé et que la commande peut être validée' },
          { id: 'b', label: 'B', text: 'Que le livreur a déjà sonné chez le client' },
          { id: 'c', label: 'C', text: 'Que le stock a doublé automatiquement' },
          { id: 'd', label: 'D', text: 'Que la fiche produit est supprimée' },
        ],
        correctChoiceIds: ['a'],
        explanation:
          'On valide la commande uniquement après confirmation fiable du paiement (statut paid + référence unique), puis on déclenche le reçu et la livraison.',
        hint: 'Regarde le champ "status": "paid" dans le payload JSON de paiement.',
        chapterTitle: 'Catalogue et tunnel d’achat',
      },
      {
        id: 'qec3',
        prompt: 'Quel suivi éviter absolument entre la validation du paiement et le livreur ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'Expédier sans vérifier le rapprochement entre référence commande et encaissement' },
          { id: 'b', label: 'B', text: 'Envoyer une confirmation claire sur WhatsApp avec numéro de commande' },
          { id: 'c', label: 'C', text: 'Mettre à jour le statut de préparation dans le tableau de suivi' },
          { id: 'd', label: 'D', text: 'Confirmer le quartier et le créneau de livraison' },
        ],
        correctChoiceIds: ['a'],
        explanation:
          'Le rapprochement entre la référence de commande, le paiement confirmé et la remise au livreur évite les erreurs de stock et les impayés.',
        hint: 'Quelle erreur provoque des livraisons non payées ou des litiges ?',
        chapterTitle: 'Logistique et fidélisation',
      },
    ],
  },
  {
    id: 'mock_inf351',
    courseId: 'ue_inf351',
    chapterTitle: 'Toutes les séances INF351',
    title: 'Examen blanc · sujet 1',
    courseLabel: 'INF351 · Programmation web avancée',
    durationSeconds: 2652, // 44:12 matching Page 34!
    passScorePercent: 60,
    xpReward: 50,
    isFinalTest: true,
    questions: [
      {
        id: 'ex351_1',
        prompt: "1. Quel code HTTP renvoyer quand une ressource a bien été créée ?",
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: '200 OK' },
          { id: 'b', label: 'B', text: '201 Created' },
          { id: 'c', label: 'C', text: '404 Not Found' },
        ],
        correctChoiceIds: ['b'],
        explanation: '201 Created confirme la création d’une nouvelle ressource suite à un POST.',
        hint: 'C’est un code de la famille 2xx spécifiquement dédié à la création.',
        chapterTitle: "01 Architecture d'une application web",
      },
      {
        id: 'ex351_2',
        prompt: '2. Où stocker un mot de passe utilisateur ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'En clair dans la base' },
          { id: 'b', label: 'B', text: 'Haché avec bcrypt ou argon2' },
          { id: 'c', label: 'C', text: 'Dans un cookie' },
        ],
        correctChoiceIds: ['b'],
        explanation: 'On ne stocke jamais un mot de passe en clair ; on utilise un algorithme de hachage lent avec sel (bcrypt ou argon2).',
        hint: 'Même un administrateur de base de données ne doit pas pouvoir lire le mot de passe en clair.',
        chapterTitle: '03 Authentification et sessions',
      },
      {
        id: 'ex351_3',
        prompt: '3. Que fait le middleware express.json() ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'Il transforme le corps JSON des requêtes en objet' },
          { id: 'b', label: 'B', text: 'Il envoie toutes les réponses en JSON' },
          { id: 'c', label: 'C', text: 'Il valide le schéma des données' },
        ],
        correctChoiceIds: ['a'],
        explanation: 'express.json() parse le payload JSON entrant et l’attache à req.body.',
        hint: 'Il prépare req.body pour que ta route POST puisse lire les champs envoyés par le client.',
        chapterTitle: '02 Créer une API REST avec Node.js et Express',
      },
    ],
  },
];

export const PROBABLE_QUESTIONS: ProbableQuestion[] = [
  {
    id: 'pq1',
    ueCode: 'INF351',
    question: "Expliquez la différence entre authentification par session (cookie httpOnly) et par JWT.",
    modelAnswer:
      "La session stocke l'état côté serveur (Redis/DB) avec un identifiant aléatoire dans un cookie httpOnly révocable instantanément. Le JWT signe les données côté client mais reste valide jusqu'à expiration sans liste noire.",
  },
  {
    id: 'pq2',
    ueCode: 'INF351',
    question: "Pourquoi faut-il toujours utiliser des requêtes préparées ou un ORM (Prisma/Drizzle) ?",
    modelAnswer:
      "Pour séparer la structure de la requête SQL des données saisies par l'utilisateur et bloquer totalement les injections SQL.",
  },
  {
    id: 'pq3',
    ueCode: 'INF352',
    question: "Quelle est la différence entre un index B-Tree et un balayage séquentiel (Seq Scan) ?",
    modelAnswer:
      "Le Seq Scan lit toute la table ligne par ligne, tandis que l'index B-Tree accède directement aux lignes recherchées en complexité logarithmique O(log n).",
  },
];

export const FLASHCARDS: Flashcard[] = [
  {
    id: 'fc1',
    ueCode: 'INF351',
    front: 'Code HTTP 201 vs 200',
    back: '200 OK = succès générique (GET/PUT). 201 Created = nouvelle ressource créée (POST).',
  },
  {
    id: 'fc2',
    ueCode: 'INF351',
    front: 'Cookie httpOnly',
    back: 'Cookie inaccessible via document.cookie en JavaScript, protégeant le jeton de session contre les failles XSS.',
  },
  {
    id: 'fc3',
    ueCode: 'INF351',
    front: 'Idempotence (GET, PUT, DELETE)',
    back: 'Appeler la même requête plusieurs fois produit le même état final côté serveur (contrairement à POST).',
  },
];

export const LIVE_SESSIONS: LiveSession[] = [
  {
    id: 'live1',
    ueCode: 'INF351',
    ueTitle: 'Programmation web avancée',
    title: 'Révision chapitre 3 : authentification',
    dateLabel: 'Mer. 25 nov.',
    timeLabel: '20:00 GMT',
    platform: 'Google Meet',
    meetUrl: 'https://meet.google.com/learnity-inf351-auth',
    status: 'upcoming',
  },
  {
    id: 'live2',
    ueCode: 'INF352',
    ueTitle: 'Bases de données avancées',
    title: "Correction de l'examen blanc",
    dateLabel: 'Ven. 27 nov.',
    timeLabel: '20:30 GMT',
    platform: 'Google Meet',
    meetUrl: 'https://meet.google.com/learnity-inf352-exam',
    status: 'upcoming',
  },
  {
    id: 'live3',
    ueCode: 'INF353',
    ueTitle: 'Génie logiciel',
    title: 'Méthodes agiles : questions-réponses',
    dateLabel: 'Dim. 29 nov.',
    timeLabel: '18:00 GMT',
    platform: 'Google Meet',
    meetUrl: 'https://meet.google.com/learnity-inf353-agile',
    status: 'upcoming',
  },
  {
    id: 'live4',
    ueCode: 'INF351',
    ueTitle: 'Programmation web avancée',
    title: 'Atelier API REST Node.js & Express (Replay)',
    dateLabel: '14 nov. 2026',
    timeLabel: '1h 15',
    platform: 'Google Meet',
    meetUrl: 'https://meet.google.com/learnity-inf351-api',
    replayUrl: '#replay-inf351-ch2',
    status: 'replay',
  },
];

export const BLOG_POSTS: BlogPost[] = [
  {
    id: 'bp1',
    slug: 'apprendre-developpement-web-en-3-mois',
    title: 'Apprendre le développement web en 3 mois : le plan semaine par semaine',
    category: 'Tutoriels',
    excerpt:
      'Un plan réaliste, semaine par semaine : HTML/CSS, JavaScript, React, puis un premier projet à mettre dans ton portfolio.',
    readTime: 'Lecture 8 min',
    publishedAt: '15 nov. 2026',
    featured: true,
    accentVariant: 'orange',
    iconText: '</>',
    associatedCourseSlug: 'javascript-moderne-bases',
    tags: ['JavaScript', 'Débutant', 'Méthode'],
    sections: [
      {
        body: "Trois mois, c'est assez pour construire ton premier site complet si tu t'organises : une notion par jour, du code tous les jours, et un vrai projet dès le deuxième mois.",
      },
      {
        heading: 'Mois 1 : HTML, CSS et JavaScript',
        body: 'Commence par la structure (HTML), la mise en page (CSS), puis la logique (JavaScript). Les notions qui reviennent partout : les variables, les fonctions et les tableaux.',
        codeLanguage: 'JAVASCRIPT',
        code: `const notes = [12, 15, 9];
const moyenne = notes.reduce((a, b) => a + b, 0) / notes.length;
console.log(moyenne); // 12`,
        calloutTitle: 'MÉTHODE',
        calloutBody:
          "Une leçon par jour, suivie de son exercice. Si tu bloques, relis la correction le lendemain avant d'avancer.",
      },
      {
        heading: 'Mois 2 : React et un premier projet',
        body: "Passe à React : composants, état, appels d'API. Choisis un projet simple (une liste de tâches, un catalogue de films) et termine-le, même imparfait.",
      },
      {
        heading: 'Mois 3 : déployer et montrer ton travail',
        body: "Mets ton projet en ligne, écris un README clair et ajoute-le à ton portfolio. C'est ce que regardera un recruteur ou un client.",
      },
    ],
  },
  {
    id: 'bp2',
    slug: '5-erreurs-debutant-javascript',
    title: '5 erreurs de débutant en JavaScript',
    category: 'JavaScript',
    excerpt: 'Évite les pièges classiques autour de ==, typeof null, et des mutations de tableaux.',
    readTime: 'Lecture 6 min',
    publishedAt: '10 nov. 2026',
    accentVariant: 'yellow',
    iconText: '{ }',
    associatedCourseSlug: 'javascript-moderne-bases',
    tags: ['JavaScript', 'Débutant'],
    sections: [
      {
        body: 'Même avec de la pratique, certains comportements de JavaScript surprennent. Voici comment les repérer dès le premier jour.',
      },
      {
        heading: '1. Confondre == et ===',
        body: 'Utilise toujours === pour éviter les conversions de type silencieuses.',
        codeLanguage: 'JAVASCRIPT',
        code: `0 == '0'   // true (piège)
0 === '0'  // false (attendu)`,
      },
    ],
  },
  {
    id: 'bp3',
    slug: 'react-ou-vue-par-quoi-commencer',
    title: 'React ou Vue : par quoi commencer ?',
    category: 'React',
    excerpt: "Comparatif concret selon le marché de l'emploi francophone et les projets freelance.",
    readTime: 'Lecture 7 min',
    publishedAt: '4 nov. 2026',
    accentVariant: 'cream',
    iconText: '⚛',
    associatedCourseSlug: 'react-zero-premiere-app',
    tags: ['React', 'Carrière'],
    sections: [
      {
        body: 'Les deux bibliothèques permettent de construire des interfaces modernes. Choisis selon ton objectif : missions freelance et Next.js favorisent fortement React.',
      },
    ],
  },
  {
    id: 'bp4',
    slug: 'ton-premier-portfolio-developpeur',
    title: 'Ton premier portfolio de développeur',
    category: 'Carrière',
    excerpt: 'Trois projets bien expliqués valent mieux que dix maquettes inachevées.',
    readTime: 'Lecture 5 min',
    publishedAt: '28 oct. 2026',
    accentVariant: 'dark',
    iconText: '▢',
    associatedCourseSlug: 'nextjs-site-pro-rapide',
    tags: ['Carrière', 'Portfolio'],
    sections: [
      {
        body: 'Montre le problème résolu, un extrait de code propre et un lien en ligne qui fonctionne.',
      },
    ],
  },
  {
    id: 'bp5',
    slug: 'coder-avec-ia-sans-perdre-competences',
    title: "Coder avec l'IA sans perdre en compétences",
    category: 'IA',
    excerpt: 'Comment garder la maîtrise de ton architecture tout en allant plus vite.',
    readTime: 'Lecture 4 min',
    publishedAt: '20 oct. 2026',
    accentVariant: 'peach',
    iconText: 'AI',
    associatedCourseSlug: 'coder-plus-vite-avec-ia',
    tags: ['IA', 'Méthode'],
    sections: [
      {
        body: 'Demande d’abord un plan et lis chaque ligne générée avant de l’intégrer dans ton projet.',
      },
    ],
  },
  {
    id: 'bp6',
    slug: 'trouver-premiers-clients-freelance',
    title: 'Trouver ses premiers clients en freelance',
    category: 'Carrière',
    excerpt: 'Comment structurer une offre claire pour les PME locales à Dakar et à distance.',
    readTime: 'Lecture 6 min',
    publishedAt: '12 oct. 2026',
    accentVariant: 'cream',
    iconText: '₣',
    associatedCourseSlug: 'html-css-premier-site',
    tags: ['Carrière', 'Freelance'],
    sections: [
      {
        body: 'Parle de résultats concrets pour le client (prise de rendez-vous, catalogue, vitesse) plutôt que de jargon technique.',
      },
    ],
  },
];

export const DEFAULT_USER: User = {
  id: 'user_aminata',
  name: 'Aminata Diallo',
  initials: 'AD',
  email: 'aminata@exemple.com',
  emailVerified: true,
  role: 'learner',
  goal: 'Devenir développeur front-end',
  level: 'Intermédiaire',
  technologies: ['JavaScript', 'React', 'Flutter'],
  academic: {
    isStudent: true,
    university: 'UNCHK',
    filiere: "Informatique, Développement d'Applications (IDA)",
    level: 'L3',
    semester: 'S5',
  },
  streakDays: 5,
  notifications: {
    emailReminders: true,
    liveSessionAlerts: true,
    weeklyTip: true,
    questionReplies: true,
  },
};

// Default entitlements: Premium expiring in 3 days (matches Page 14 banner),
// Pass Renforcement annuel (matches Page 17), and Node.js lifetime (matches Page 17).
export function createDefaultEntitlements(): Entitlement[] {
  const now = new Date();
  const in3Days = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000).toISOString();
  const nextYear = new Date(now.getTime() + 180 * 24 * 60 * 60 * 1000).toISOString();
  const sixMonthsAgo = new Date(now.getTime() - 185 * 24 * 60 * 60 * 1000).toISOString();

  return [
    {
      id: 'ent_prem_1',
      userId: 'user_aminata',
      scope: 'all_courses',
      planId: 'premium_monthly',
      startsAt: new Date(now.getTime() - 27 * 24 * 60 * 60 * 1000).toISOString(),
      endsAt: in3Days,
      source: 'payment',
      active: true,
    },
    {
      id: 'ent_renfo_1',
      userId: 'user_aminata',
      scope: 'reinforcement',
      planId: 'renfo_annual',
      startsAt: sixMonthsAgo,
      endsAt: nextYear,
      source: 'payment',
      active: true,
    },
    {
      id: 'ent_lifetime_node',
      userId: 'user_aminata',
      scope: 'course',
      courseId: 'course_nodejs',
      startsAt: '2025-10-02T00:00:00.000Z',
      endsAt: null,
      source: 'payment',
      active: true,
    },
  ];
}

export const INITIAL_XP_EVENTS: XpEvent[] = [
  {
    id: 'xp_seed_1',
    userId: 'user_aminata',
    reason: 'course_complete',
    targetId: 'seed_base',
    courseId: 'course_react',
    amount: 360,
    createdAt: '2026-11-15T10:00:00.000Z',
  },
  {
    id: 'xp_seed_2',
    userId: 'user_aminata',
    reason: 'lesson_complete',
    targetId: 'seed_js',
    courseId: 'course_js',
    amount: 540,
    createdAt: '2026-11-16T10:00:00.000Z',
  },
  {
    id: 'xp_seed_3',
    userId: 'user_aminata',
    reason: 'quiz_pass',
    targetId: 'seed_flutter',
    courseId: 'course_flutter',
    amount: 350,
    createdAt: '2026-11-18T10:00:00.000Z',
  },
];

export const INITIAL_PAYMENTS: PaymentRecord[] = [
  {
    id: 'pay_1',
    reference: 'LRN-2025-8841',
    userId: 'user_aminata',
    userName: 'Aminata Diallo',
    planId: 'renfo_annual',
    label: 'Pass Renforcement annuel',
    method: 'wave',
    amountFcfa: 28800,
    status: 'paid',
    date: '23 nov. 2025',
    phoneOrLast4: '77 450 12 34',
  },
  {
    id: 'pay_2',
    reference: 'LRN-2025-7712',
    userId: 'user_aminata',
    userName: 'Aminata Diallo',
    courseId: 'course_nodejs',
    label: 'Node.js & API REST (à vie)',
    method: 'orange_money',
    amountFcfa: 15000,
    status: 'paid',
    date: '2 oct. 2025',
    phoneOrLast4: '77 450 12 34',
  },
  {
    id: 'pay_3',
    reference: 'LRN-2025-7710',
    userId: 'user_aminata',
    userName: 'Aminata Diallo',
    courseId: 'course_nodejs',
    label: 'Node.js & API REST (à vie)',
    method: 'orange_money',
    amountFcfa: 15000,
    status: 'expired',
    date: '2 oct. 2025',
    phoneOrLast4: '77 450 12 34',
  },
];

export const INITIAL_QUIZ_ATTEMPTS: QuizAttempt[] = [
  {
    id: 'qa_1',
    quizId: 'quiz_react_hooks',
    quizTitle: 'Quiz · Les bases de React',
    courseTitle: 'React : de zéro à ta première app',
    scorePercent: 90,
    passed: true,
    xpEarned: 50,
    date: '18 nov. 2026',
  },
  {
    id: 'qa_2',
    quizId: 'quiz_js_basics',
    quizTitle: 'Quiz · Les bases de JavaScript',
    courseTitle: 'JavaScript moderne : les bases solides',
    scorePercent: 83,
    passed: true,
    xpEarned: 50,
    date: '14 nov. 2026',
  },
];

export const INITIAL_REVIEWS: CourseReview[] = [];

export const INITIAL_LESSON_QUESTIONS: LessonQuestion[] = [];

export const LEADERBOARD_PEERS = [
  { name: 'Moussa N.', xp: 420 },
  { name: 'Fatou S.', xp: 385 },
  { name: 'Toi', xp: 360, isCurrentUser: true },
  { name: 'Ibrahima D.', xp: 310 },
  { name: 'Awa B.', xp: 290 },
  { name: 'Cheikh T.', xp: 260 },
  { name: 'Mariama K.', xp: 240 },
];
