import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import type { Course, Lesson } from './types';
import {
  addWorkspaceFile,
  applyCourseSectionCheckpoint,
  applySnippetAsCheckpoint,
  buildMultiFilePreviewDocument,
  createInitialCourseWorkspace,
  deleteWorkspaceFile,
  detectCoursePracticeRuntime,
  extractLessonCodeSnippets,
  hydrateCourseWorkspaceForLesson,
  isLessonEligibleForBrowserIde,
  normalizeWorkspaceFilePath,
  renameWorkspaceFile,
  restoreWorkspacePreviousSnapshot,
  updateWorkspaceFileContent,
} from './lesson-workspace.ts';
import { buildSandboxedSrcDoc } from './preview-sandbox.ts';

function buildCoraMockCourse(): { course: Course; section1: Lesson; section2: Lesson } {
  const section1: Lesson = {
    id: 'cora_s1',
    chapterId: 'ch_1',
    title: 'Section 1 — Structure HTML & Header de Cora',
    type: 'Texte',
    duration: '15 min',
    previewRank: 1,
    xpReward: 20,
    summary: 'Création du header et de la section hero du projet fil rouge Cora.',
    contentBlocks: [
      {
        type: 'code',
        title: 'index.html — Squelette Cora',
        language: 'html',
        code: `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <header class="cora-header"><h1>Cora Boutique</h1></header>
  <script src="script.js"></script>
</body>
</html>`,
      },
      {
        type: 'code',
        title: 'style.css — Styles de base Cora',
        language: 'css',
        code: `.cora-header { background: #141413; color: #fff; padding: 16px; }`,
      },
    ],
  };

  const section2: Lesson = {
    id: 'cora_s2',
    chapterId: 'ch_2',
    title: 'Section 2 — Grille Catalogue & Page Produits Cora',
    type: 'Texte',
    duration: '20 min',
    previewRank: null,
    xpReward: 25,
    summary: 'Ajout de la grille produits et création de catalogue.html.',
    contentBlocks: [
      {
        type: 'code',
        title: 'Extrait HTML — Grille produits à ajouter dans index.html',
        language: 'html',
        code: `<section class="cora-grid"><article class="card">Sac Cora</article></section>`,
      },
      {
        type: 'code',
        title: 'catalogue.html — Nouvelle page catalogue',
        language: 'html',
        code: `<!DOCTYPE html><html><head><link rel="stylesheet" href="style.css" /></head><body><h1>Catalogue Cora</h1><a href="index.html">Accueil</a></body></html>`,
      },
      {
        type: 'code',
        title: 'style.css — Grille CSS',
        language: 'css',
        code: `.cora-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }`,
      },
    ],
  };

  const course: Course = {
    id: 'course_cora',
    slug: 'projet-cora-web',
    kind: 'training',
    title: 'Projet Fil Rouge Cora',
    subtitle: 'Construire une boutique moderne de A à Z',
    domain: 'Développement Web',
    technology: 'HTML/CSS',
    level: 'Débutant',
    format: 'Texte',
    status: 'Publié',
    lessonCount: 2,
    quizCount: 0,
    totalDuration: '35 min',
    lifetimePriceFcfa: 15000,
    accentVariant: 'orange',
    iconText: 'CO',
    prerequisites: 'Aucun',
    objectives: ['Créer Cora étape par étape'],
    tags: ['HTML', 'CSS', 'JS'],
    ownerId: 'user_admin',
    chapters: [
      {
        id: 'ch_1',
        courseId: 'course_cora',
        order: 1,
        title: 'Chapitre 1 — Fondations Cora',
        lessons: [section1],
      },
      {
        id: 'ch_2',
        courseId: 'course_cora',
        order: 2,
        title: 'Chapitre 2 — Catalogue Cora',
        lessons: [section2],
      },
    ],
  };

  return { course, section1, section2 };
}

test('normalizeWorkspaceFilePath sanitizes paths and blocks directory traversal', () => {
  assert.equal(normalizeWorkspaceFilePath('  ./pages\\Catalogue.html '), 'pages/Catalogue.html');
  assert.equal(normalizeWorkspaceFilePath('hero', 'css'), 'hero.css');
  assert.equal(normalizeWorkspaceFilePath('../secret.js'), null);
  assert.equal(normalizeWorkspaceFilePath(''), null);
});

test('Initial workspace seeds starter files from Section 1 and preserves student edits in Section 2', () => {
  const { course, section1, section2 } = buildCoraMockCourse();

  // 1. Student opens IDE in Section 1 for the first time
  const firstOpen = hydrateCourseWorkspaceForLesson({
    existingWorkspace: null,
    course,
    currentLesson: section1,
    defaultTailwind: false,
    nowIso: '2026-12-18T10:00:00.000Z',
  });

  assert.equal(firstOpen.isNewlyCreated, true);
  const indexFileS1 = firstOpen.workspace.files.find((f) => f.path === 'index.html');
  assert.ok(indexFileS1);
  assert.ok(indexFileS1.content.includes('Cora Boutique'));

  // 2. Student customizes index.html and style.css in Section 1
  const editedHtmlResult = updateWorkspaceFileContent(
    firstOpen.workspace,
    'index.html',
    indexFileS1.content.replace(
      '<h1>Cora Boutique</h1>',
      '<h1>Cora Boutique par Aminata</h1><nav><a href="catalogue.html">Catalogue</a></nav>'
    ),
    '2026-12-18T10:05:00.000Z'
  );
  assert.equal(editedHtmlResult.ok, true);
  if (!editedHtmlResult.ok) return;

  // 3. Student moves to Section 2 — student code from Section 1 MUST NOT be overwritten!
  const secondOpen = hydrateCourseWorkspaceForLesson({
    existingWorkspace: editedHtmlResult.workspace,
    course,
    currentLesson: section2,
    defaultTailwind: false,
    nowIso: '2026-12-18T10:15:00.000Z',
  });

  assert.equal(secondOpen.isNewlyCreated, false);
  const indexFileS2 = secondOpen.workspace.files.find((f) => f.path === 'index.html');
  assert.ok(indexFileS2);
  assert.ok(
    indexFileS2.content.includes('Cora Boutique par Aminata'),
    'Student code from Section 1 must remain intact in Section 2'
  );
  assert.ok(
    !indexFileS2.content.includes('cora-grid') || indexFileS2.content.includes('Cora Boutique par Aminata'),
    'Section 2 snippet must not wipe Section 1 header'
  );

  // 4. Section 2 snippets are cleanly extracted with target file suggestions
  assert.equal(secondOpen.sectionSnippets.length, 3);
  assert.equal(secondOpen.sectionSnippets[0].suggestedFilePath, 'index.html');
  assert.equal(secondOpen.sectionSnippets[1].suggestedFilePath, 'catalogue.html');
  assert.equal(secondOpen.sectionSnippets[2].suggestedFilePath, 'style.css');
});

test('Multi-file operations: create, rename, protect index.html from deletion', () => {
  const { course, section1 } = buildCoraMockCourse();
  const ws = createInitialCourseWorkspace({
    course,
    initialLesson: section1,
    useTailwind: false,
  });

  const added = addWorkspaceFile(ws, 'catalogue.html', '<h1>Catalogue</h1>');
  assert.equal(added.ok, true);
  if (!added.ok) return;
  assert.ok(added.workspace.files.some((f) => f.path === 'catalogue.html'));

  // Duplicate check
  const dup = addWorkspaceFile(added.workspace, 'catalogue.html', '<h1>Dup</h1>');
  assert.equal(dup.ok, false);

  // Rename
  const renamed = renameWorkspaceFile(added.workspace, 'catalogue.html', 'produits.html');
  assert.equal(renamed.ok, true);
  if (!renamed.ok) return;
  assert.ok(renamed.workspace.files.some((f) => f.path === 'produits.html'));
  assert.ok(!renamed.workspace.files.some((f) => f.path === 'catalogue.html'));

  // Cannot delete index.html
  const delIndex = deleteWorkspaceFile(renamed.workspace, 'index.html');
  assert.equal(delIndex.ok, false);

  // Can delete produits.html
  const delProd = deleteWorkspaceFile(renamed.workspace, 'produits.html');
  assert.equal(delProd.ok, true);
  if (!delProd.ok) return;
  assert.ok(!delProd.workspace.files.some((f) => f.path === 'produits.html'));
});

test('Checkpoint creates a non-destructive snapshot and allows 1-click rollback', () => {
  const { course, section1, section2 } = buildCoraMockCourse();
  let ws = createInitialCourseWorkspace({
    course,
    initialLesson: section1,
    useTailwind: false,
  });

  const edited = updateWorkspaceFileContent(ws, 'style.css', '.mon-style-perso { color: orange; }');
  assert.equal(edited.ok, true);
  if (!edited.ok) return;
  ws = edited.workspace;

  // Student applies a snippet checkpoint on style.css
  const snippets = extractLessonCodeSnippets(section2);
  const cssSnippet = snippets.find((s) => s.suggestedFilePath === 'style.css')!;
  const afterCheckpoint = applySnippetAsCheckpoint({
    workspace: ws,
    targetPath: 'style.css',
    code: cssSnippet.code,
    label: 'Avant checkpoint Section 2',
  });

  assert.ok(afterCheckpoint.previousSnapshot);
  assert.equal(
    afterCheckpoint.files.find((f) => f.path === 'style.css')?.content,
    cssSnippet.code
  );

  // Student clicks "Undo / Restore previous code"
  const restored = restoreWorkspacePreviousSnapshot(afterCheckpoint);
  assert.equal(
    restored.files.find((f) => f.path === 'style.css')?.content,
    '.mon-style-perso { color: orange; }'
  );
  assert.equal(restored.previousSnapshot, null);

  // Full section checkpoint also preserves snapshot
  const fullCheckpointed = applyCourseSectionCheckpoint({
    workspace: restored,
    course,
    currentLesson: section2,
    useTailwind: false,
  });
  assert.ok(fullCheckpointed.previousSnapshot);
  assert.ok(fullCheckpointed.files.some((f) => f.path === 'catalogue.html'));
});

test('buildMultiFilePreviewDocument resolves linked CSS/JS once and enables multi-page HTML navigation', () => {
  const { course, section1 } = buildCoraMockCourse();
  let ws = createInitialCourseWorkspace({
    course,
    initialLesson: section1,
    useTailwind: false,
  });

  const withJs = updateWorkspaceFileContent(ws, 'script.js', 'console.log("Cora ready");');
  assert.equal(withJs.ok, true);
  if (!withJs.ok) return;
  ws = withJs.workspace;

  const withPage = addWorkspaceFile(
    ws,
    'catalogue.html',
    '<!DOCTYPE html><html><head><link rel="stylesheet" href="style.css"></head><body><h2>Page Catalogue Cora</h2></body></html>'
  );
  assert.equal(withPage.ok, true);
  if (!withPage.ok) return;
  ws = withPage.workspace;

  const indexPreview = buildMultiFilePreviewDocument({
    files: ws.files,
    entryHtmlPath: 'index.html',
    useTailwind: false,
    channelId: 'chan-cora',
  });

  // Linked style.css and script.js resolved without external 404 <link> or duplicate injection
  assert.ok(!indexPreview.includes('href="style.css"'));
  assert.ok(!indexPreview.includes('src="script.js"'));
  assert.equal(indexPreview.split('.cora-header').length - 1, 1, 'CSS injected once');
  assert.equal(indexPreview.split('Cora ready').length - 1, 1, 'JS injected once');
  // Multi-page navigation bridge present
  assert.ok(indexPreview.includes('catalogue.html'));
  assert.ok(indexPreview.includes("type: 'navigate'"));

  // Switching entryHtmlPath renders catalogue.html with shared style.css!
  const cataloguePreview = buildMultiFilePreviewDocument({
    files: ws.files,
    entryHtmlPath: 'catalogue.html',
    useTailwind: false,
    channelId: 'chan-cora',
  });
  assert.ok(cataloguePreview.includes('Page Catalogue Cora'));
  assert.ok(cataloguePreview.includes('.cora-header'));
});

test('isLessonEligibleForBrowserIde gates HTML/CSS/JS/TS lessons and excludes non-browser stacks', () => {
  const baseLesson: Lesson = {
    id: 'l_test',
    chapterId: 'ch_1',
    title: 'Test lesson',
    type: 'Texte',
    duration: '10 min',
    xpReward: 15,
    previewRank: 1,
    summary: '',
    codeSnippet: 'const x = 1;',
    codeLanguage: 'javascript',
    resources: [],
  };

  assert.equal(isLessonEligibleForBrowserIde({ technology: 'HTML & CSS' }, baseLesson), true);
  assert.equal(isLessonEligibleForBrowserIde({ technology: 'JavaScript' }, baseLesson), true);
  assert.equal(isLessonEligibleForBrowserIde({ technology: 'React' }, baseLesson), true);
  assert.equal(isLessonEligibleForBrowserIde({ technology: 'Next.js' }, baseLesson), true);
  assert.equal(isLessonEligibleForBrowserIde({ technology: 'Node.js' }, baseLesson), false);
  assert.equal(isLessonEligibleForBrowserIde({ technology: 'Flutter' }, baseLesson), false);
  assert.equal(
    isLessonEligibleForBrowserIde({ technology: 'HTML & CSS' }, { ...baseLesson, type: 'Quiz' }),
    false
  );
  // Lesson with codeLanguage set but NO actual code must NOT expose the editor
  assert.equal(
    isLessonEligibleForBrowserIde(
      { technology: 'HTML & CSS' },
      { ...baseLesson, codeSnippet: '', contentBlocks: [], contentMarkdown: '' }
    ),
    false
  );
  // Lesson with empty exercise (no solutionCode) must NOT expose the editor
  assert.equal(
    isLessonEligibleForBrowserIde(
      { technology: 'JavaScript' },
      {
        ...baseLesson,
        codeSnippet: '',
        exercise: { prompt: 'Réponds à l’oral', hint: '', solutionCode: '   ' },
      }
    ),
    false
  );
  // Explicit live_coding_atelier overrides stack restriction
  assert.equal(
    isLessonEligibleForBrowserIde(
      { technology: 'Node.js' },
      {
        ...baseLesson,
        contentBlocks: [
          {
            type: 'live_coding_atelier',
            title: 'Atelier',
            steps: [],
          },
        ],
      }
    ),
    true
  );
});

test('detectCoursePracticeRuntime and React starter workspace creation', () => {
  assert.equal(detectCoursePracticeRuntime({ technology: 'React' }), 'react-sandpack');
  assert.equal(detectCoursePracticeRuntime({ technology: 'React & TypeScript' }), 'react-sandpack');
  assert.equal(detectCoursePracticeRuntime({ technology: 'Next.js' }), 'nextjs-sandbox');
  assert.equal(detectCoursePracticeRuntime({ technology: 'HTML/CSS' }), 'web-static');
  assert.equal(
    detectCoursePracticeRuntime({ technology: 'JavaScript' }, { codeLanguage: 'JSX' }),
    'react-sandpack'
  );

  // Path normalization supports .jsx, .tsx, .json
  assert.equal(normalizeWorkspaceFilePath('components/Carte.jsx'), 'components/Carte.jsx');
  assert.equal(normalizeWorkspaceFilePath('App.tsx'), 'App.tsx');
  assert.equal(normalizeWorkspaceFilePath('data.json'), 'data.json');

  const reactLesson: Lesson = {
    id: 'react_l1',
    chapterId: 'ch_r1',
    title: 'Ton premier composant',
    type: 'Vidéo',
    duration: '12 min',
    previewRank: 1,
    xpReward: 15,
    summary: 'Créer un composant fonctionnel.',
    codeLanguage: 'JSX',
    codeSnippet: `function Bienvenue({ prenom }) {\n  return <h1>Bienvenue {prenom} !</h1>;\n}`,
  };
  const reactCourse: Course = {
    ...buildCoraMockCourse().course,
    id: 'course_react_test',
    slug: 'react-zero-app',
    technology: 'React',
    chapters: [
      {
        id: 'ch_r1',
        courseId: 'course_react_test',
        order: 1,
        title: 'Bases React',
        lessons: [reactLesson],
      },
    ],
  };

  const ws = createInitialCourseWorkspace({
    course: reactCourse,
    initialLesson: reactLesson,
    useTailwind: false,
  });

  assert.equal(ws.activeFilePath, 'App.jsx');
  assert.equal(ws.previewEntryPath, 'App.jsx');
  const appFile = ws.files.find((f) => f.path === 'App.jsx');
  assert.ok(appFile, 'App.jsx should be created');
  assert.equal(appFile.language, 'jsx');
  assert.ok(appFile.content.includes('function Bienvenue'));
  assert.ok(appFile.content.includes('export default function App()'));
  assert.ok(ws.files.some((f) => f.path === 'styles.css'));

  // Adding a new component file in a React workspace defaults to .jsx
  const added = addWorkspaceFile(ws, 'Carte');
  assert.equal(added.ok, true);
  if (added.ok) {
    assert.ok(added.workspace.files.some((f) => f.path === 'Carte.jsx'));
  }

  // Next.js lesson without sandboxUrl automatically generates App Router starter workspace
  const nextjsAutoLesson: Lesson = {
    ...reactLesson,
    id: 'next_auto_l1',
    codeLanguage: 'TSX',
    codeSnippet: `export default function Page() { return <h1>Bonjour Next.js</h1>; }`,
  };
  const nextjsCourse: Course = {
    ...reactCourse,
    id: 'course_next_test',
    slug: 'nextjs-app-router',
    technology: 'Next.js',
    chapters: [
      {
        id: 'ch_n1',
        courseId: 'course_next_test',
        order: 1,
        title: 'App Router',
        lessons: [nextjsAutoLesson],
      },
    ],
  };
  const nextWs = createInitialCourseWorkspace({
    course: nextjsCourse,
    initialLesson: nextjsAutoLesson,
    useTailwind: true,
  });
  assert.equal(nextWs.activeFilePath, 'app/page.tsx');
  assert.ok(nextWs.files.some((f) => f.path === 'app/page.tsx'));
  assert.ok(nextWs.files.some((f) => f.path === 'app/layout.tsx'));
  assert.ok(nextWs.files.some((f) => f.path === 'app/globals.css'));

  // Next.js lesson with explicit sandboxUrl still overrides to codesandbox-embed
  const nextjsEmbedLesson: Lesson = {
    ...nextjsAutoLesson,
    id: 'next_l1',
    sandboxUrl: 'https://github.com/learnity/nextjs-starter',
  };
  assert.equal(
    detectCoursePracticeRuntime({ technology: 'Next.js' }, nextjsEmbedLesson),
    'codesandbox-embed'
  );
  assert.equal(
    isLessonEligibleForBrowserIde({ technology: 'Next.js' }, nextjsEmbedLesson),
    true
  );
});

test('prevents and heals case-insensitive duplicate workspace files like SCRIPT.js vs script.js', () => {
  const { course, section1 } = buildCoraMockCourse();
  const uppercaseLesson: Lesson = {
    ...section1,
    id: 'lesson_upper_js',
    contentBlocks: [
      {
        type: 'code',
        title: 'SCRIPT.JS',
        language: 'javascript',
        code: 'console.log("uppercase title");',
      },
    ],
  };
  const uppercaseCourse: Course = {
    ...course,
    chapters: [
      {
        ...course.chapters[0],
        lessons: [uppercaseLesson],
      },
    ],
  };

  // 1. createInitialCourseWorkspace must not produce both script.js and SCRIPT.js
  const created = createInitialCourseWorkspace({
    course: uppercaseCourse,
    initialLesson: uppercaseLesson,
    useTailwind: false,
  });
  const lowerCreated = created.files.map((f) => f.path.toLowerCase());
  assert.equal(new Set(lowerCreated).size, lowerCreated.length);
  assert.equal(
    created.files.filter((f) => f.path.toLowerCase() === 'script.js').length,
    1
  );

  // 2. applySnippetAsCheckpoint must update script.js in place instead of appending SCRIPT.js
  const afterSnippet = applySnippetAsCheckpoint({
    workspace: created,
    targetPath: 'SCRIPT.js',
    code: 'console.log("updated via checkpoint");',
    label: 'Test snippet',
  });
  assert.equal(
    afterSnippet.files.filter((f) => f.path.toLowerCase() === 'script.js').length,
    1
  );
  assert.equal(afterSnippet.activeFilePath, 'script.js');

  // 3. applyCourseSectionCheckpoint must not introduce SCRIPT.js alongside script.js
  const afterSection = applyCourseSectionCheckpoint({
    workspace: afterSnippet,
    course: uppercaseCourse,
    currentLesson: uppercaseLesson,
    useTailwind: false,
  });
  assert.equal(
    afterSection.files.filter((f) => f.path.toLowerCase() === 'script.js').length,
    1
  );

  // 4. hydrateCourseWorkspaceForLesson heals pre-existing workspaces with duplicate paths
  const corrupted = {
    ...created,
    files: [
      ...created.files,
      {
        path: 'SCRIPT.js',
        language: 'javascript' as const,
        content: 'console.log("newer duplicate");',
        updatedAt: '2099-01-01T00:00:00.000Z',
      },
    ],
    activeFilePath: 'SCRIPT.js',
    previousSnapshot: {
      label: 'old',
      createdAt: '2026-01-01T00:00:00.000Z',
      files: [
        ...created.files,
        {
          path: 'SCRIPT.js',
          language: 'javascript' as const,
          content: 'console.log("dup in snapshot");',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    },
  };
  const hydrated = hydrateCourseWorkspaceForLesson({
    existingWorkspace: corrupted,
    course: uppercaseCourse,
    currentLesson: uppercaseLesson,
    defaultTailwind: false,
  });
  assert.equal(
    hydrated.workspace.files.filter((f) => f.path.toLowerCase() === 'script.js')
      .length,
    1
  );
  assert.equal(
    hydrated.workspace.files.find((f) => f.path === 'script.js')?.content,
    'console.log("newer duplicate");'
  );
  assert.equal(hydrated.workspace.activeFilePath, 'index.html');
  assert.equal(
    hydrated.workspace.previousSnapshot?.files.filter(
      (f) => f.path.toLowerCase() === 'script.js'
    ).length,
    1
  );
});

test('preview runtime intercepts external, unknown relative, hash, and form navigations to prevent iframe crash', () => {
  const doc = buildMultiFilePreviewDocument({
    files: [
      {
        path: 'index.html',
        language: 'html',
        content:
          '<a href="catalogue.html">Cat</a><a href="https://learnity.sn">Ext</a><a href="/a-propos">Rel</a><a href="#projets">Hash</a>',
        updatedAt: '',
      },
      {
        path: 'catalogue.html',
        language: 'html',
        content: '<h1>Catalogue</h1>',
        updatedAt: '',
      },
    ],
    entryHtmlPath: 'index.html',
    useTailwind: false,
    channelId: 'chan-nav-guard',
  });

  const scriptMatches = [...doc.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.ok(scriptMatches.length > 0, 'Expected preview bridge script');
  const bridgeCode = scriptMatches[0][1];

  const listeners: Record<string, Array<(ev: unknown) => void>> = {};
  const postedMessages: unknown[] = [];
  let scrolledIntoView = false;

  const mockDocument = {
    body: { appendChild: () => {} },
    addEventListener: (type: string, fn: (ev: unknown) => void) => {
      listeners[type] = listeners[type] ?? [];
      listeners[type].push(fn);
    },
    getElementById: (id: string) =>
      id === 'projets'
        ? {
            scrollIntoView: () => {
              scrolledIntoView = true;
            },
          }
        : null,
    querySelector: () => null,
    createElement: () => ({
      id: '',
      style: {},
      setAttribute: () => {},
      appendChild: () => {},
    }),
  };

  const mockWindow: Record<string, unknown> = {
    parent: {
      postMessage: (msg: unknown) => postedMessages.push(msg),
    },
    addEventListener: () => {},
    scrollTo: () => {},
    setTimeout: () => 1,
    clearTimeout: () => {},
  };

  vm.runInNewContext(bridgeCode, {
    window: mockWindow,
    document: mockDocument,
    console: { log: () => {}, warn: () => {}, error: () => {} },
  });

  const simulateAnchorClick = (href: string) => {
    let prevented = false;
    const anchor = {
      getAttribute: (name: string) => (name === 'href' ? href : null),
    };
    const ev = {
      defaultPrevented: false,
      preventDefault() {
        prevented = true;
        this.defaultPrevented = true;
      },
      target: {
        closest: () => anchor,
      },
    };
    for (const fn of listeners.click ?? []) fn(ev);
    return prevented;
  };

  // 1. Existing workspace HTML file navigates via postMessage
  assert.equal(simulateAnchorClick('catalogue.html'), true);
  assert.ok(
    postedMessages.some(
      (m) =>
        typeof m === 'object' &&
        m !== null &&
        (m as { type?: string; path?: string }).type === 'navigate' &&
        (m as { path?: string }).path === 'catalogue.html'
    )
  );

  // 2. External URL MUST be prevented so sandboxed iframe never loads learnity.sn -> GlobalError
  assert.equal(
    simulateAnchorClick('https://learnity.sn'),
    true,
    'External link click must call preventDefault()'
  );

  // 3. Unknown relative URL MUST be prevented so sandboxed iframe never loads /a-propos -> GlobalError
  assert.equal(
    simulateAnchorClick('/a-propos'),
    true,
    'Relative link click must call preventDefault()'
  );

  // 4. Unknown local HTML file MUST be prevented
  assert.equal(
    simulateAnchorClick('contact.html'),
    true,
    'Missing workspace HTML link click must call preventDefault()'
  );

  // 5. In-page hash anchor MUST be prevented and scroll to target element
  assert.equal(
    simulateAnchorClick('#projets'),
    true,
    'Hash link click must call preventDefault()'
  );
  assert.equal(scrolledIntoView, true, 'Hash link must scroll target into view');

  // 6. Unhandled form submit MUST be prevented
  let formPrevented = false;
  const submitEv = {
    defaultPrevented: false,
    preventDefault() {
      formPrevented = true;
      this.defaultPrevented = true;
    },
  };
  for (const fn of listeners.submit ?? []) fn(submitEv);
  assert.equal(formPrevented, true, 'Unhandled form submit must call preventDefault()');
});

test('buildSandboxedSrcDoc intercepts external/relative links and unhandled form submits', () => {
  const doc = buildSandboxedSrcDoc({
    html: '<a href="https://learnity.sn">Learnity</a><a href="/cours">Cours</a>',
    css: 'body { color: red; }',
    js: '',
    ts: '',
  });
  const scriptMatches = [...doc.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.ok(scriptMatches.length > 0);
  const listeners: Record<string, Array<(ev: unknown) => void>> = {};
  const mockDocument = {
    body: { appendChild: () => {} },
    addEventListener: (type: string, fn: (ev: unknown) => void) => {
      listeners[type] = listeners[type] ?? [];
      listeners[type].push(fn);
    },
    getElementById: () => null,
    querySelector: () => null,
    createElement: () => ({
      id: '',
      style: {},
      setAttribute: () => {},
      appendChild: () => {},
    }),
  };
  vm.runInNewContext(scriptMatches[0][1], {
    window: {
      scrollTo: () => {},
      setTimeout: () => 1,
      clearTimeout: () => {},
    },
    document: mockDocument,
    console: { log: () => {}, warn: () => {}, error: () => {} },
  });

  for (const href of ['https://learnity.sn', '/cours', 'mailto:test@learnity.sn', '#']) {
    let prevented = false;
    const ev = {
      defaultPrevented: false,
      preventDefault() {
        prevented = true;
        this.defaultPrevented = true;
      },
      target: {
        closest: () => ({ getAttribute: () => href }),
      },
    };
    for (const fn of listeners.click ?? []) fn(ev);
    assert.equal(prevented, true, `Expected preventDefault() for href="${href}"`);
  }
});
