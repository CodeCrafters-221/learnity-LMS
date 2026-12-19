import { internalMutation } from './_generated/server';
import { ROLE_DEFINITIONS, type PlatformRole } from '../lib/core/rbac';
import {
  CODING_CHALLENGES,
  CODING_EXERCISES,
  GUIDED_PROJECTS,
} from '../lib/data/lab-seed';

const INITIAL_CATEGORIES = [
  {
    domain: 'Développement web',
    slug: 'developpement-web',
    description: 'HTML/CSS, JavaScript, React, Next.js et Node.js',
    technologies: ['HTML/CSS', 'JavaScript', 'React', 'Next.js', 'Node.js'],
    order: 1,
  },
  {
    domain: 'Développement mobile',
    slug: 'developpement-mobile',
    description: 'Applications iOS et Android avec Flutter et React Native',
    technologies: ['Flutter', 'React Native'],
    order: 2,
  },
  {
    domain: 'IA',
    slug: 'intelligence-artificielle',
    description: 'Prompts, agents, APIs multimodales et automatisation',
    technologies: ['IA'],
    order: 3,
  },
  {
    domain: 'Web design',
    slug: 'web-design',
    description: 'Design system et prototypage UI avec Figma',
    technologies: ['Figma'],
    order: 4,
  },
  {
    domain: 'E-commerce',
    slug: 'e-commerce',
    description: 'Création et paiement local sur boutique en ligne',
    technologies: ['Boutique en ligne'],
    order: 5,
  },
];

export const seedLearnity = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const roleEntries = Object.values(ROLE_DEFINITIONS);
    let rolesUpserted = 0;

    for (const def of roleEntries) {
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
        rolesUpserted += 1;
      }
    }

    let categoriesUpserted = 0;
    let firstCategoryId = null as string | null;

    for (const cat of INITIAL_CATEGORIES) {
      const existing = await ctx.db
        .query('categories')
        .withIndex('by_slug', (q) => q.eq('slug', cat.slug))
        .unique();
      if (!existing) {
        const id = await ctx.db.insert('categories', {
          domain: cat.domain,
          slug: cat.slug,
          description: cat.description,
          technologies: cat.technologies,
          order: cat.order,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        });
        if (!firstCategoryId) firstCategoryId = id;
        categoriesUpserted += 1;
      } else if (!firstCategoryId) {
        firstCategoryId = existing._id;
      }
    }

    // Ensure system seed admin owner exists so starter courses have a valid ownerId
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

    let starterCoursesCreated = 0;
    const existingHtmlCourse = await ctx.db
      .query('courses')
      .withIndex('by_slug', (q) => q.eq('slug', 'html-css-premier-site'))
      .unique();

    if (!existingHtmlCourse && seedOwner) {
      const webCategory = await ctx.db
        .query('categories')
        .withIndex('by_slug', (q) => q.eq('slug', 'developpement-web'))
        .unique();

      const courseId = await ctx.db.insert('courses', {
        slug: 'html-css-premier-site',
        kind: 'training',
        title: 'HTML & CSS : construis ton premier site',
        subtitle:
          'Maîtrise la structure sémantique HTML5, Flexbox, Grid et le responsive design sur un projet complet.',
        categoryId: webCategory?._id,
        domain: 'Développement web',
        technology: 'HTML/CSS',
        level: 'Débutant',
        format: 'Texte',
        status: 'Publié',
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
        lessonCount: 2,
        quizCount: 1,
        hasFinalTest: false,
        totalDuration: '1h 30min',
        publishedAt: now,
        createdAt: now,
        updatedAt: now,
      });

      const ch1 = await ctx.db.insert('chapters', {
        courseId,
        order: 1,
        title: 'Fondations HTML5 & sémantique',
        description: 'Balises structurantes et accessibilité de base.',
        isPublished: true,
        createdAt: now,
        updatedAt: now,
      });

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

      const quizId = await ctx.db.insert('quizzes', {
        courseId,
        chapterId: ch1,
        chapterTitle: 'Fondations HTML5 & sémantique',
        title: 'Quiz · Bases HTML5 & Flexbox',
        courseLabel: 'HTML/CSS',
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

      starterCoursesCreated += 1;
    }

    let exercisesUpserted = 0;
    let challengesUpserted = 0;
    let projectsUpserted = 0;

    if (seedOwner) {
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
          exercisesUpserted += 1;
        } else if (ex.courseSlug && (!existing.courseSlug || existing.courseSlug === 'javascript-moderne-es2024')) {
          await ctx.db.patch(existing._id, {
            courseSlug: ex.courseSlug,
            updatedAt: now,
          });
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
          challengesUpserted += 1;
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
          projectsUpserted += 1;
        } else if (proj.courseSlug && !existing.courseSlug) {
          await ctx.db.patch(existing._id, {
            courseSlug: proj.courseSlug,
            updatedAt: now,
          });
        }
      }
    }

    return {
      rolesUpserted,
      categoriesUpserted,
      starterCoursesCreated,
      exercisesUpserted,
      challengesUpserted,
      projectsUpserted,
    };
  },
});
