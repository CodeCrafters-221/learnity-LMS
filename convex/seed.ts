import { internalMutation } from './_generated/server';
import type { Id } from './_generated/dataModel';
import { ROLE_DEFINITIONS, type PlatformRole } from '../lib/core/rbac';
import {
  CODING_CHALLENGES,
  CODING_EXERCISES,
  GUIDED_PROJECTS,
} from '../lib/data/lab-seed';

const INITIAL_CATEGORIES = [
  {
    seedKey: 'cat_dev_web',
    domain: 'Développement web',
    slug: 'developpement-web',
    description: 'HTML/CSS, JavaScript, React, Next.js et Node.js',
    technologies: ['HTML/CSS', 'JavaScript', 'React', 'Next.js', 'Node.js'],
    order: 1,
  },
  {
    seedKey: 'cat_ia',
    domain: 'Intelligence artificielle',
    slug: 'intelligence-artificielle',
    description: 'Prompts, agents, APIs multimodales et automatisation IA',
    technologies: ['IA', 'Python', 'Prompt Engineering'],
    order: 2,
  },
  {
    seedKey: 'cat_web_design',
    domain: 'Web design',
    slug: 'web-design',
    description: 'Design system, UI/UX et prototypage avec Figma',
    technologies: ['Figma', 'UI/UX'],
    order: 3,
  },
  {
    seedKey: 'cat_dev_mobile',
    domain: 'Développement mobile',
    slug: 'developpement-mobile',
    description: 'Applications iOS et Android avec Flutter et React Native',
    technologies: ['Flutter', 'React Native'],
    order: 4,
  },
  {
    seedKey: 'cat_ecommerce',
    domain: 'E-commerce',
    slug: 'e-commerce',
    description: 'Création de boutique en ligne et intégration Wave & Orange Money',
    technologies: ['Boutique en ligne', 'Wave', 'Orange Money'],
    order: 5,
  },
  {
    seedKey: 'cat_marketing_digital',
    domain: 'Marketing digital',
    slug: 'marketing-digital',
    description: 'Acquisition, SEO, contenu et campagnes digitales',
    technologies: ['SEO', 'Analytics', 'Social Media'],
    order: 6,
  },
] as const;

const INITIAL_SEMESTERS: Array<{
  seedKey: string;
  code: 'S1' | 'S2' | 'S3' | 'S4' | 'S5';
  level: 'L1' | 'L2' | 'L3';
  label: string;
  order: number;
}> = [
  { seedKey: 'sem_ida_s1', code: 'S1', level: 'L1', label: 'IDA · S1 · L1', order: 1 },
  { seedKey: 'sem_ida_s2', code: 'S2', level: 'L1', label: 'IDA · S2 · L1', order: 2 },
  { seedKey: 'sem_ida_s3', code: 'S3', level: 'L2', label: 'IDA · S3 · L2', order: 3 },
  { seedKey: 'sem_ida_s4', code: 'S4', level: 'L2', label: 'IDA · S4 · L2', order: 4 },
  { seedKey: 'sem_ida_s5', code: 'S5', level: 'L3', label: 'IDA · S5 · L3', order: 5 },
];

const INITIAL_UES = [
  {
    seedKey: 'ue_inf111',
    code: 'INF111',
    title: 'Algorithmique et programmation C',
    credits: 6,
    semester: 'S1',
    semCode: 'S1' as const,
    academicYear: '2026-2027',
    description: 'Bases de l’algorithmique, structures conditionnelles, boucles et langage C.',
    matiereCode: 'MAT-INF111',
    matiereTitle: 'Algorithmique fondamentale & C',
    order: 1,
  },
  {
    seedKey: 'ue_inf121',
    code: 'INF121',
    title: 'Initiation au développement web (HTML/CSS)',
    credits: 6,
    semester: 'S2',
    semCode: 'S2' as const,
    academicYear: '2026-2027',
    description: 'Structure HTML5 sémantique, mise en page CSS3 et responsive design.',
    matiereCode: 'MAT-INF121',
    matiereTitle: 'Technologies Web I',
    order: 2,
  },
  {
    seedKey: 'ue_inf231',
    code: 'INF231',
    title: 'Programmation orientée objet (Java)',
    credits: 6,
    semester: 'S3',
    semCode: 'S3' as const,
    academicYear: '2026-2027',
    description: 'Classes, objets, héritage, polymorphisme et interfaces en Java.',
    matiereCode: 'MAT-INF231',
    matiereTitle: 'Conception & POO Java',
    order: 3,
  },
  {
    seedKey: 'ue_inf241',
    code: 'INF241',
    title: 'Bases de données relationnelles & SQL',
    credits: 6,
    semester: 'S4',
    semCode: 'S4' as const,
    academicYear: '2026-2027',
    description: 'Modélisation Merise/UML, normalisation et requêtes SQL avancées.',
    matiereCode: 'MAT-INF241',
    matiereTitle: 'Systèmes de Gestion de Bases de Données',
    order: 4,
  },
  {
    seedKey: 'ue_inf351',
    code: 'INF351',
    title: 'Architecture logicielle & Génie logiciel',
    credits: 6,
    semester: 'S5',
    semCode: 'S5' as const,
    academicYear: '2026-2027',
    description: 'Patterns d’architecture, tests automatisés et gestion de projet agile.',
    matiereCode: 'MAT-INF351',
    matiereTitle: 'Génie Logiciel Avancé',
    order: 5,
  },
];

const INITIAL_PLANS = [
  {
    planId: 'free',
    name: 'Découverte',
    priceFcfa: 0,
    durationDays: 3650,
    periodLabel: 'Gratuit',
    description: 'Accès aux 2 premières leçons gratuites de chaque formation.',
    features: [
      '2 premières leçons gratuites par cours',
      'Aperçu des quiz et exercices',
      'Suivi de progression de base',
    ],
    scopes: ['all_courses'] as ('all_courses' | 'reinforcement')[],
    displayOn: 'public' as const,
    highlighted: false,
  },
  {
    planId: 'premium_monthly',
    name: 'Pass Mensuel',
    priceFcfa: 5000,
    durationDays: 30,
    periodLabel: '/ mois',
    description: 'Accès illimité à toutes les formations, quiz, projets et tuteur IA.',
    features: [
      'Toutes les formations du catalogue',
      'Quiz illimités & certificats vérifiés',
      'Tuteur IA & Lab de code interactif',
    ],
    scopes: ['all_courses', 'reinforcement'] as ('all_courses' | 'reinforcement')[],
    displayOn: 'public' as const,
    highlighted: true,
  },
  {
    planId: 'premium_annual',
    name: 'Pass Annuel',
    priceFcfa: 45000,
    originalPriceFcfa: 60000,
    discountBadge: '-25%',
    durationDays: 365,
    periodLabel: '/ an',
    monthlyEquivalent: '3 750 F / mois',
    description: 'Un an d’accès complet aux formations et au Renforcement UNCHK.',
    features: [
      'Catalogue complet + Renforcement UNCHK',
      'Séances live & replays',
      'Certificats & portfolio public',
    ],
    scopes: ['all_courses', 'reinforcement'] as ('all_courses' | 'reinforcement')[],
    displayOn: 'public' as const,
    highlighted: false,
  },
];

export const seedLearnity = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const errors: string[] = [];

    let rolesCreated = 0;
    let categoriesCreated = 0;
    let coursesCreated = 0;
    let chaptersCreated = 0;
    let lessonsCreated = 0;
    let quizzesCreated = 0;
    let questionsCreated = 0;
    let universitiesCreated = 0;
    let filieresCreated = 0;
    let semestersCreated = 0;
    let uesCreated = 0;
    let matieresCreated = 0;
    let probableQuestionsCreated = 0;
    let flashcardsCreated = 0;
    let plansCreated = 0;
    let exercisesCreated = 0;
    let challengesCreated = 0;
    let projectsCreated = 0;
    let skippedExisting = 0;

    // ── 1. Roles ─────────────────────────────────────────────────────────────
    for (const def of Object.values(ROLE_DEFINITIONS)) {
      const existing = await ctx.db
        .query('roles')
        .withIndex('by_name', (q) => q.eq('name', def.name))
        .unique();
      if (!existing) {
        await ctx.db.insert('roles', {
          name: def.name as PlatformRole,
          label: def.label,
          description: def.description,
          permissions: def.permissions,
          rank: def.rank,
          isSystem: true,
          updatedAt: now,
        });
        rolesCreated += 1;
      } else {
        skippedExisting += 1;
      }
    }

    // ── 2. Seed Owner (Admin user for starter documents) ─────────────────────
    let seedOwner = await ctx.db
      .query('users')
      .withIndex('by_email', (q) => q.eq('email', 'admin@learnity.sn'))
      .unique();

    if (!seedOwner) {
      const superAdminRole = await ctx.db
        .query('roles')
        .withIndex('by_name', (q) => q.eq('name', 'SuperAdmin'))
        .unique();
      const ownerId = await ctx.db.insert('users', {
        authUserId: 'seed_superadmin_learnity',
        email: 'admin@learnity.sn',
        name: 'Équipe Pédagogique Learnity',
        initials: 'LP',
        avatarColor: '#141413',
        roleName: 'SuperAdmin',
        roleId: superAdminRole?._id,
        emailVerified: true,
        goal: 'Accompagner les apprenants francophones',
        level: 'Avancé',
        technologies: ['React', 'Next.js', 'TypeScript'],
        academic: {
          isStudent: false,
          university: 'Learnity',
          filiere: 'Ingénierie logicielle',
          level: 'L3',
          semester: 'S5',
        },
        streakDays: 1,
        notifications: {
          emailReminders: true,
          liveSessionAlerts: true,
          weeklyTip: true,
          questionReplies: true,
        },
        isActive: true,
        createdAt: now,
        updatedAt: now,
      });
      seedOwner = await ctx.db.get(ownerId);
    }

    if (!seedOwner) {
      errors.push('Impossible de créer ou retrouver seedOwner.');
      return {
        rolesCreated,
        categoriesCreated,
        coursesCreated,
        chaptersCreated,
        lessonsCreated,
        quizzesCreated,
        questionsCreated,
        universitiesCreated,
        filieresCreated,
        semestersCreated,
        uesCreated,
        matieresCreated,
        probableQuestionsCreated,
        flashcardsCreated,
        plansCreated,
        exercisesCreated,
        challengesCreated,
        projectsCreated,
        skippedExisting,
        errors,
      };
    }

    // ── 3. Categories ────────────────────────────────────────────────────────
    const categoryIdBySeedKey = new Map<string, Id<'categories'>>();
    for (const cat of INITIAL_CATEGORIES) {
      const bySeed = await ctx.db
        .query('categories')
        .withIndex('by_seed_key', (q) => q.eq('seedKey', cat.seedKey))
        .first();
      const bySlug =
        bySeed ??
        (await ctx.db
          .query('categories')
          .withIndex('by_slug', (q) => q.eq('slug', cat.slug))
          .unique());

      if (!bySlug) {
        const id = await ctx.db.insert('categories', {
          seedKey: cat.seedKey,
          domain: cat.domain,
          slug: cat.slug,
          description: cat.description,
          technologies: [...cat.technologies],
          order: cat.order,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        });
        categoryIdBySeedKey.set(cat.seedKey, id);
        categoriesCreated += 1;
      } else {
        categoryIdBySeedKey.set(cat.seedKey, bySlug._id);
        skippedExisting += 1;
      }
    }

    // ── 4. Model Formations (with Chapters, Lessons, Quizzes, Questions) ─────
    const existingHtmlCourse =
      (await ctx.db
        .query('courses')
        .withIndex('by_seed_key', (q) => q.eq('seedKey', 'course_html_css_model'))
        .first()) ??
      (await ctx.db
        .query('courses')
        .withIndex('by_slug', (q) => q.eq('slug', 'html-css-premier-site'))
        .unique());

    if (!existingHtmlCourse) {
      const webCategoryId = categoryIdBySeedKey.get('cat_dev_web');
      const courseId = await ctx.db.insert('courses', {
        seedKey: 'course_html_css_model',
        slug: 'html-css-premier-site',
        kind: 'training',
        title: 'HTML & CSS : construis ton premier site',
        subtitle:
          'Maîtrise la structure sémantique HTML5, Flexbox, Grid et le responsive design sur un projet complet.',
        categoryId: webCategoryId,
        domain: 'Développement web',
        technology: 'HTML/CSS',
        level: 'Débutant',
        format: 'Texte',
        status: 'Publié',
        isAvailable: true,
        showOnLanding: true,
        accessType: 'freemium',
        isNew: true,
        lifetimePriceFcfa: 12000,
        accentVariant: 'orange',
        iconText: '</>',
        prerequisites: 'Aucun prérequis technique',
        objectives: [
          'Structurer une page web sémantique en HTML5',
          'Créer des mises en page modernes avec Flexbox et Grid',
          'Rendre un site responsive mobile-first',
        ],
        tags: ['HTML5', 'CSS3', 'Responsive'],
        ownerId: seedOwner._id,
        lessonCount: 3,
        quizCount: 1,
        hasFinalTest: false,
        totalDuration: '1h 30min',
        publishedAt: now,
        createdAt: now,
        updatedAt: now,
      });
      coursesCreated += 1;

      const ch1 = await ctx.db.insert('chapters', {
        courseId,
        order: 1,
        title: 'Fondations HTML5 & sémantique',
        description: 'Balises structurantes et accessibilité de base.',
        isPublished: true,
        createdAt: now,
        updatedAt: now,
      });
      chaptersCreated += 1;

      await ctx.db.insert('lessons', {
        courseId,
        chapterId: ch1,
        order: 1,
        title: 'Anatomie d’une page HTML5',
        type: 'Texte',
        duration: '12 min',
        previewRank: 1,
        isFreePreview: true,
        xpReward: 15,
        summary:
          'Découvre DOCTYPE, header, main, section et footer pour structurer proprement une page.',
        contentMarkdown:
          'Une page HTML5 bien structurée améliore l’accessibilité et le référencement naturel.',
        codeLanguage: 'html',
        codeSnippet:
          '<!DOCTYPE html>\n<html lang="fr">\n  <body>\n    <main><h1>Learnity</h1></main>\n  </body>\n</html>',
        keyTakeaway: 'Utilise toujours une seule balise <h1> par page.',
        createdAt: now,
        updatedAt: now,
      });
      lessonsCreated += 1;

      await ctx.db.insert('lessons', {
        courseId,
        chapterId: ch1,
        order: 2,
        title: 'Flexbox et alignements modernes',
        type: 'Texte',
        duration: '18 min',
        previewRank: 2,
        isFreePreview: true,
        xpReward: 15,
        summary: 'Aligner des cartes et barres de navigation sans effort.',
        contentMarkdown:
          'display: flex transforme un conteneur pour aligner ses enfants sur l’axe principal et transversal.',
        codeLanguage: 'css',
        codeSnippet:
          '.cards { display: flex; gap: 1rem; justify-content: space-between; }',
        createdAt: now,
        updatedAt: now,
      });
      lessonsCreated += 1;

      const quizId = await ctx.db.insert('quizzes', {
        seedKey: 'quiz_html_css_model_1',
        courseId,
        chapterId: ch1,
        chapterTitle: 'Fondations HTML5 & sémantique',
        title: 'Quiz · Bases HTML5 & Flexbox',
        courseLabel: 'HTML & CSS : construis ton premier site',
        durationSeconds: 300,
        passScorePercent: 60,
        xpReward: 50,
        isFinalTest: false,
        isFreePreview: true,
        isPublished: true,
        createdBy: seedOwner._id,
        createdAt: now,
        updatedAt: now,
      });
      quizzesCreated += 1;

      await ctx.db.insert('lessons', {
        courseId,
        chapterId: ch1,
        order: 3,
        title: 'Quiz · Bases HTML5 & Flexbox',
        type: 'Quiz',
        duration: '2 questions',
        previewRank: 3,
        isFreePreview: true,
        xpReward: 50,
        summary: 'Vérifie tes acquis sur les balises sémantiques et Flexbox.',
        quizId,
        createdAt: now,
        updatedAt: now,
      });
      lessonsCreated += 1;

      await ctx.db.insert('questions', {
        quizId,
        courseId,
        order: 1,
        prompt: 'Quelle balise représente le contenu principal unique d’une page HTML5 ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: '<div class="main">' },
          { id: 'b', label: 'B', text: '<main>' },
          { id: 'c', label: 'C', text: '<section>' },
        ],
        correctChoiceIds: ['b'],
        explanation:
          'La balise <main> identifie nativement le contenu principal pour les lecteurs d’écran.',
        hint: 'Son nom anglais signifie directement « principal ».',
        chapterTitle: 'Fondations HTML5 & sémantique',
        createdAt: now,
        updatedAt: now,
      });
      questionsCreated += 1;

      await ctx.db.insert('questions', {
        quizId,
        courseId,
        order: 2,
        prompt: 'Quelle propriété Flexbox gère l’espacement entre les éléments ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'gap' },
          { id: 'b', label: 'B', text: 'float' },
          { id: 'c', label: 'C', text: 'z-index' },
        ],
        correctChoiceIds: ['a'],
        explanation: 'gap définit l’espace uniforme entre lignes et colonnes flex.',
        hint: 'C’est un mot de 3 lettres très utilisé en Flexbox et Grid.',
        chapterTitle: 'Fondations HTML5 & sémantique',
        createdAt: now,
        updatedAt: now,
      });
      questionsCreated += 1;
    } else {
      skippedExisting += 1;
    }

    const existingIaCourse =
      (await ctx.db
        .query('courses')
        .withIndex('by_seed_key', (q) => q.eq('seedKey', 'course_ia_model'))
        .first()) ??
      (await ctx.db
        .query('courses')
        .withIndex('by_slug', (q) => q.eq('slug', 'coder-plus-vite-avec-ia'))
        .unique());

    if (!existingIaCourse) {
      const iaCategoryId = categoryIdBySeedKey.get('cat_ia');
      const courseId = await ctx.db.insert('courses', {
        seedKey: 'course_ia_model',
        slug: 'coder-plus-vite-avec-ia',
        kind: 'training',
        title: "Coder plus vite avec l'IA",
        subtitle:
          'Structure tes prompts, génère du code fiable et automatise tes revues techniques.',
        categoryId: iaCategoryId,
        domain: 'Intelligence artificielle',
        technology: 'IA',
        level: 'Débutant',
        format: 'Texte',
        status: 'Publié',
        isAvailable: true,
        showOnLanding: true,
        accessType: 'freemium',
        isNew: true,
        lifetimePriceFcfa: 14000,
        accentVariant: 'dark',
        iconText: 'AI',
        prerequisites: 'Notions de base en programmation',
        objectives: [
          'Rédiger des prompts structurés avec contexte et contraintes',
          'Relire et tester efficacement le code généré',
        ],
        tags: ['IA', 'Productivité', 'Prompts'],
        ownerId: seedOwner._id,
        lessonCount: 2,
        quizCount: 1,
        hasFinalTest: false,
        totalDuration: '1h 00min',
        publishedAt: now,
        createdAt: now,
        updatedAt: now,
      });
      coursesCreated += 1;

      const ch1 = await ctx.db.insert('chapters', {
        courseId,
        order: 1,
        title: 'Principes du Prompt Engineering pour développeurs',
        description: 'Contexte, exemples et critères de validation.',
        isPublished: true,
        createdAt: now,
        updatedAt: now,
      });
      chaptersCreated += 1;

      await ctx.db.insert('lessons', {
        courseId,
        chapterId: ch1,
        order: 1,
        title: 'Structurer un prompt technique efficace',
        type: 'Texte',
        duration: '15 min',
        previewRank: 1,
        isFreePreview: true,
        xpReward: 20,
        summary: 'Les 4 piliers d’un prompt précis : rôle, contexte, contraintes et format.',
        contentMarkdown:
          'Plus le contexte et les contraintes techniques sont explicites, plus la réponse est exploitable en production.',
        keyTakeaway: 'Toujours préciser le langage, les types et les cas limites.',
        createdAt: now,
        updatedAt: now,
      });
      lessonsCreated += 1;

      const quizId = await ctx.db.insert('quizzes', {
        seedKey: 'quiz_ia_model_1',
        courseId,
        chapterId: ch1,
        chapterTitle: 'Principes du Prompt Engineering pour développeurs',
        title: 'Quiz · Prompt Engineering',
        courseLabel: "Coder plus vite avec l'IA",
        durationSeconds: 300,
        passScorePercent: 60,
        xpReward: 50,
        isFinalTest: false,
        isFreePreview: true,
        isPublished: true,
        createdBy: seedOwner._id,
        createdAt: now,
        updatedAt: now,
      });
      quizzesCreated += 1;

      await ctx.db.insert('lessons', {
        courseId,
        chapterId: ch1,
        order: 2,
        title: 'Quiz · Prompt Engineering',
        type: 'Quiz',
        duration: '1 question',
        previewRank: 2,
        isFreePreview: false,
        xpReward: 50,
        summary: 'Valide tes acquis sur la rédaction de prompts techniques.',
        quizId,
        createdAt: now,
        updatedAt: now,
      });
      lessonsCreated += 1;

      await ctx.db.insert('questions', {
        quizId,
        courseId,
        order: 1,
        prompt: 'Quel élément améliore le plus la fiabilité d’un code généré par IA ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'Fournir le contexte, les types et des critères de test' },
          { id: 'b', label: 'B', text: 'Écrire un prompt d’un seul mot' },
          { id: 'c', label: 'C', text: 'Ignorer la relecture' },
        ],
        correctChoiceIds: ['a'],
        explanation: 'Un contexte précis et des critères de validation réduisent les ambiguïtés.',
        chapterTitle: 'Principes du Prompt Engineering pour développeurs',
        createdAt: now,
        updatedAt: now,
      });
      questionsCreated += 1;
    } else {
      skippedExisting += 1;
    }

    // ── 5. Renforcement UNCHK Hierarchy ──────────────────────────────────────
    let university =
      (await ctx.db
        .query('universities')
        .withIndex('by_seed_key', (q) => q.eq('seedKey', 'univ_unchk'))
        .first()) ??
      (await ctx.db
        .query('universities')
        .withIndex('by_code', (q) => q.eq('code', 'UNCHK'))
        .unique());

    if (!university) {
      const uId = await ctx.db.insert('universities', {
        seedKey: 'univ_unchk',
        code: 'UNCHK',
        name: 'Université Numérique Cheikh Hamidou Kane',
        description: 'Référentiel académique officiel du module Renforcement UNCHK.',
        isActive: true,
        order: 1,
        createdAt: now,
        updatedAt: now,
      });
      university = await ctx.db.get(uId);
      universitiesCreated += 1;
    } else {
      skippedExisting += 1;
    }

    let filiereIda =
      (await ctx.db
        .query('filieres')
        .withIndex('by_seed_key', (q) => q.eq('seedKey', 'filiere_ida'))
        .first()) ??
      (await ctx.db
        .query('filieres')
        .withIndex('by_code', (q) => q.eq('code', 'IDA'))
        .unique());

    if (!filiereIda) {
      const fId = await ctx.db.insert('filieres', {
        seedKey: 'filiere_ida',
        universityId: university?._id,
        code: 'IDA',
        name: "Informatique, Développement d'Applications",
        description:
          'Licence Informatique, Développement d’Applications (L1 à L3) — UNCHK.',
        semesters: ['S1 · L1', 'S2 · L1', 'S3 · L2', 'S4 · L2', 'S5 · L3'],
        isActive: true,
        order: 1,
        createdAt: now,
        updatedAt: now,
      });
      filiereIda = await ctx.db.get(fId);
      filieresCreated += 1;
    } else {
      skippedExisting += 1;
    }

    const semesterIdByCode = new Map<string, Id<'semesters'>>();
    if (filiereIda) {
      for (const sem of INITIAL_SEMESTERS) {
        const existingSem =
          (await ctx.db
            .query('semesters')
            .withIndex('by_seed_key', (q) => q.eq('seedKey', sem.seedKey))
            .first()) ??
          (await ctx.db
            .query('semesters')
            .withIndex('by_filiere_code', (q) =>
              q.eq('filiereId', filiereIda!._id).eq('code', sem.code)
            )
            .unique());

        if (!existingSem) {
          const sId = await ctx.db.insert('semesters', {
            seedKey: sem.seedKey,
            universityId: university?._id,
            filiereId: filiereIda._id,
            code: sem.code,
            level: sem.level,
            label: sem.label,
            order: sem.order,
            createdAt: now,
            updatedAt: now,
          });
          semesterIdByCode.set(sem.code, sId);
          semestersCreated += 1;
        } else {
          semesterIdByCode.set(sem.code, existingSem._id);
          skippedExisting += 1;
        }
      }
    }

    const ueByCode = new Map<string, Id<'ues'>>();
    const matiereByUeCode = new Map<string, Id<'matieres'>>();

    for (const ue of INITIAL_UES) {
      const semId = semesterIdByCode.get(ue.semCode);
      let existingUe =
        (await ctx.db
          .query('ues')
          .withIndex('by_seed_key', (q) => q.eq('seedKey', ue.seedKey))
          .first()) ??
        (await ctx.db
          .query('ues')
          .withIndex('by_code', (q) => q.eq('code', ue.code))
          .unique());

      if (!existingUe) {
        const ueId = await ctx.db.insert('ues', {
          seedKey: ue.seedKey,
          universityId: university?._id,
          filiereId: filiereIda?._id,
          semesterId: semId,
          code: ue.code,
          title: ue.title,
          credits: ue.credits,
          semester: ue.semester,
          filiere: 'IDA',
          academicYear: ue.academicYear,
          description: ue.description,
          isPublished: true,
          order: ue.order,
          createdAt: now,
          updatedAt: now,
        });
        existingUe = await ctx.db.get(ueId);
        uesCreated += 1;
      } else {
        skippedExisting += 1;
      }

      if (existingUe) {
        ueByCode.set(ue.code, existingUe._id);
        const existingMat = await ctx.db
          .query('matieres')
          .withIndex('by_code', (q) => q.eq('code', ue.matiereCode))
          .unique();
        if (!existingMat) {
          const matId = await ctx.db.insert('matieres', {
            seedKey: `mat_${ue.code.toLowerCase()}`,
            ueId: existingUe._id,
            code: ue.matiereCode,
            title: ue.matiereTitle,
            description: ue.description,
            credits: ue.credits,
            order: 1,
            createdAt: now,
            updatedAt: now,
          });
          matiereByUeCode.set(ue.code, matId);
          matieresCreated += 1;
        } else {
          matiereByUeCode.set(ue.code, existingMat._id);
          skippedExisting += 1;
        }
      }
    }

    // Model Renforcement Course for INF111
    const existingRenfoCourse =
      (await ctx.db
        .query('courses')
        .withIndex('by_seed_key', (q) => q.eq('seedKey', 'course_unchk_inf111_model'))
        .first()) ??
      (await ctx.db
        .query('courses')
        .withIndex('by_slug', (q) => q.eq('slug', 'inf111-algorithmique-c'))
        .unique());

    if (!existingRenfoCourse) {
      const inf111UeId = ueByCode.get('INF111');
      const inf111MatId = matiereByUeCode.get('INF111');
      const s1Id = semesterIdByCode.get('S1');
      const courseId = await ctx.db.insert('courses', {
        seedKey: 'course_unchk_inf111_model',
        slug: 'inf111-algorithmique-c',
        kind: 'reinforcement',
        title: 'INF111 · Algorithmique & Programmation C',
        subtitle:
          'Cours de renforcement UNCHK : variables, boucles, tableaux et pointeurs en langage C.',
        domain: 'Renforcement UNCHK',
        technology: 'Langage C',
        level: 'Débutant',
        format: 'Texte',
        status: 'Publié',
        isAvailable: true,
        accessType: 'freemium',
        isNew: true,
        lifetimePriceFcfa: 0,
        accentVariant: 'cream',
        iconText: 'C',
        prerequisites: 'Aucun prérequis',
        objectives: [
          'Écrire des algorithmes structurés en pseudo-code et en C',
          'Maîtriser les boucles, fonctions et tableaux',
        ],
        tags: ['UNCHK', 'IDA', 'INF111', 'C'],
        ownerId: seedOwner._id,
        filiereId: filiereIda?._id,
        semesterId: s1Id,
        ueId: inf111UeId,
        matiereId: inf111MatId,
        ueCode: 'INF111',
        semester: 'S1',
        credits: 6,
        examPrepReady: true,
        lessonCount: 2,
        quizCount: 1,
        hasFinalTest: false,
        totalDuration: '1h 15min',
        publishedAt: now,
        createdAt: now,
        updatedAt: now,
      });
      coursesCreated += 1;

      const ch1 = await ctx.db.insert('chapters', {
        courseId,
        order: 1,
        title: 'Variables, conditions et boucles en C',
        description: 'Bases du langage C pour le semestre 1.',
        isPublished: true,
        createdAt: now,
        updatedAt: now,
      });
      chaptersCreated += 1;

      await ctx.db.insert('lessons', {
        courseId,
        chapterId: ch1,
        order: 1,
        title: 'Structure d’un programme C',
        type: 'Texte',
        duration: '15 min',
        previewRank: 1,
        isFreePreview: true,
        xpReward: 20,
        summary: 'Comprendre #include, main() et printf/scanf.',
        contentMarkdown:
          'Tout programme C démarre par la fonction `main()` et utilise `#include <stdio.h>` pour les entrées/sorties.',
        codeLanguage: 'c',
        codeSnippet:
          '#include <stdio.h>\nint main(void) {\n  printf("Bonjour UNCHK!\\n");\n  return 0;\n}',
        createdAt: now,
        updatedAt: now,
      });
      lessonsCreated += 1;

      const quizId = await ctx.db.insert('quizzes', {
        seedKey: 'quiz_inf111_model_1',
        courseId,
        chapterId: ch1,
        chapterTitle: 'Variables, conditions et boucles en C',
        title: 'Quiz · INF111 Langage C',
        courseLabel: 'INF111 · Algorithmique & Programmation C',
        durationSeconds: 300,
        passScorePercent: 60,
        xpReward: 50,
        isFinalTest: false,
        isFreePreview: true,
        isPublished: true,
        createdBy: seedOwner._id,
        createdAt: now,
        updatedAt: now,
      });
      quizzesCreated += 1;

      await ctx.db.insert('lessons', {
        courseId,
        chapterId: ch1,
        order: 2,
        title: 'Quiz · INF111 Langage C',
        type: 'Quiz',
        duration: '1 question',
        previewRank: 2,
        isFreePreview: false,
        xpReward: 50,
        summary: 'Vérifie tes acquis sur la syntaxe de base en C.',
        quizId,
        createdAt: now,
        updatedAt: now,
      });
      lessonsCreated += 1;

      await ctx.db.insert('questions', {
        quizId,
        courseId,
        order: 1,
        prompt: 'Quelle fonction est le point d’entrée obligatoire d’un programme C ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'start()' },
          { id: 'b', label: 'B', text: 'main()' },
          { id: 'c', label: 'C', text: 'init()' },
        ],
        correctChoiceIds: ['b'],
        explanation: 'L’exécution d’un programme C commence toujours par la fonction main().',
        chapterTitle: 'Variables, conditions et boucles en C',
        createdAt: now,
        updatedAt: now,
      });
      questionsCreated += 1;
    } else {
      skippedExisting += 1;
    }

    // Probable Question & Flashcard for INF111
    const existingPq = await ctx.db
      .query('probableQuestions')
      .withIndex('by_seed_key', (q) => q.eq('seedKey', 'pq_inf111_1'))
      .first();
    if (!existingPq) {
      await ctx.db.insert('probableQuestions', {
        seedKey: 'pq_inf111_1',
        ueId: ueByCode.get('INF111'),
        ueCode: 'INF111',
        chapterTitle: 'Variables, conditions et boucles en C',
        question: 'Quelle est la différence entre une boucle while et une boucle do...while en C ?',
        answerOutline:
          'while teste la condition avant la première itération (0 ou N exécutions), tandis que do...while exécute le bloc au moins 1 fois avant de tester la condition.',
        frequency: 'Très fréquent',
        difficulty: 'Débutant',
        createdAt: now,
        updatedAt: now,
      });
      probableQuestionsCreated += 1;
    } else {
      skippedExisting += 1;
    }

    const existingFc = await ctx.db
      .query('flashcards')
      .withIndex('by_seed_key', (q) => q.eq('seedKey', 'fc_inf111_1'))
      .first();
    if (!existingFc) {
      await ctx.db.insert('flashcards', {
        seedKey: 'fc_inf111_1',
        ueId: ueByCode.get('INF111'),
        ueCode: 'INF111',
        front: 'Quel en-tête inclure pour printf et scanf en C ?',
        back: '#include <stdio.h>',
        topic: 'Entrées / Sorties',
        createdAt: now,
        updatedAt: now,
      });
      flashcardsCreated += 1;
    } else {
      skippedExisting += 1;
    }

    // ── 6. Plans ─────────────────────────────────────────────────────────────
    for (const plan of INITIAL_PLANS) {
      const existing = await ctx.db
        .query('plans')
        .withIndex('by_plan_id', (q) => q.eq('planId', plan.planId))
        .unique();
      if (!existing) {
        await ctx.db.insert('plans', {
          ...plan,
          updatedAt: now,
        });
        plansCreated += 1;
      } else {
        skippedExisting += 1;
      }
    }

    // ── 7. Lab Exercises, Challenges, Guided Projects ────────────────────────
    for (const ex of CODING_EXERCISES) {
      const existing = await ctx.db
        .query('codingExercises')
        .withIndex('by_slug', (q) => q.eq('slug', ex.slug))
        .unique();
      if (!existing) {
        await ctx.db.insert('codingExercises', {
          slug: ex.slug,
          title: ex.title,
          description: ex.description,
          category: ex.category,
          primaryLanguage: ex.primaryLanguage,
          difficulty: ex.difficulty,
          durationMinutes: ex.durationMinutes,
          xpReward: ex.xpReward,
          courseSlug: ex.courseSlug,
          objectives: ex.objectives,
          instructions: ex.instructions,
          validationCriteria: ex.validationCriteria,
          starterFiles: ex.starterFiles,
          tests: ex.tests,
          solutionFiles: ex.solutionFiles,
          solutionExplanation: ex.solutionExplanation,
          isPublished: ex.isPublished,
          createdBy: seedOwner._id,
          createdAt: now,
          updatedAt: now,
        });
        exercisesCreated += 1;
      } else {
        skippedExisting += 1;
      }
    }

    for (const ch of CODING_CHALLENGES) {
      const existing = await ctx.db
        .query('codingChallenges')
        .withIndex('by_slug', (q) => q.eq('slug', ch.slug))
        .unique();
      if (!existing) {
        await ctx.db.insert('codingChallenges', {
          slug: ch.slug,
          title: ch.title,
          description: ch.description,
          primaryLanguage: ch.primaryLanguage,
          difficulty: ch.difficulty,
          estimatedMinutes: ch.estimatedMinutes,
          xpReward: ch.xpReward,
          tags: ch.tags,
          objectives: ch.objectives,
          instructions: ch.instructions,
          validationCriteria: ch.validationCriteria,
          starterFiles: ch.starterFiles,
          tests: ch.tests,
          solutionFiles: ch.solutionFiles,
          solutionExplanation: ch.solutionExplanation,
          isPublished: ch.isPublished,
          createdBy: seedOwner._id,
          createdAt: now,
          updatedAt: now,
        });
        challengesCreated += 1;
      } else {
        skippedExisting += 1;
      }
    }

    for (const proj of GUIDED_PROJECTS) {
      const existing = await ctx.db
        .query('projects')
        .withIndex('by_slug', (q) => q.eq('slug', proj.slug))
        .unique();
      if (!existing) {
        await ctx.db.insert('projects', {
          slug: proj.slug,
          title: proj.title,
          tagline: proj.tagline,
          description: proj.description,
          difficulty: proj.difficulty,
          estimatedHours: proj.estimatedHours,
          xpReward: proj.xpReward,
          courseSlug: proj.courseSlug,
          skills: proj.skills,
          accentVariant: proj.accentVariant,
          objectives: proj.objectives,
          instructions: proj.instructions,
          validationCriteria: proj.validationCriteria,
          starterFiles: proj.starterFiles,
          tests: proj.tests,
          solutionFiles: proj.solutionFiles,
          solutionExplanation: proj.solutionExplanation,
          isPublished: proj.isPublished,
          createdBy: seedOwner._id,
          createdAt: now,
          updatedAt: now,
        });
        projectsCreated += 1;
      } else {
        skippedExisting += 1;
      }
    }

    return {
      rolesCreated,
      categoriesCreated,
      coursesCreated,
      chaptersCreated,
      lessonsCreated,
      quizzesCreated,
      questionsCreated,
      universitiesCreated,
      filieresCreated,
      semestersCreated,
      uesCreated,
      matieresCreated,
      probableQuestionsCreated,
      flashcardsCreated,
      plansCreated,
      exercisesCreated,
      challengesCreated,
      projectsCreated,
      skippedExisting,
      errors,
    };
  },
});
