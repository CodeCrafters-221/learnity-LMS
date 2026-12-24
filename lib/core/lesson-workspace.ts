import type {
  CoursePracticeRuntime,
  CourseProjectWorkspace,
  CourseWorkspaceFile,
  WorkspaceFileLanguage,
} from './lab-types';
import type { LiveCodingAtelierBlock } from './lesson-blocks';
import type { Course, Lesson } from './types';

export type WorkspaceTab = 'html' | 'css' | 'js';

export const MAX_WORKSPACE_FILES = 20;
export const MAX_WORKSPACE_FILE_CHARS = 48_000;

export interface ResolvedLessonWorkspace {
  html: string;
  css: string;
  js: string;
  importedSources: {
    html: string | null;
    css: string | null;
    js: string | null;
  };
  initialTab: WorkspaceTab;
  projectFolder: string;
  atelier: LiveCodingAtelierBlock | null;
  hasCourseCode: boolean;
}

export interface LessonCodeSnippet {
  id: string;
  title: string;
  language: WorkspaceFileLanguage;
  rawLanguage: string;
  code: string;
  suggestedFilePath: string;
  isFullDocument: boolean;
}

export type WorkspaceMutationResult =
  | { ok: true; workspace: CourseProjectWorkspace }
  | { ok: false; error: string };

interface RawCodeCandidate {
  language: string;
  title?: string;
  code: string;
  sourceLabel: string;
}

function isDirectoryTree(code: string, title?: string): boolean {
  const t = (title ?? '').toLowerCase();
  if (t.includes('arborescence') || t.includes('dossier de travail')) return true;
  return (
    /[├└]──/.test(code) &&
    !/<[a-z][\s\S]*>/i.test(code) &&
    !/\{[\s\S]*:[\s\S]*\}/.test(code)
  );
}

function classifyCodeLanguage(c: RawCodeCandidate): WorkspaceFileLanguage | null {
  const code = c.code.trim();
  if (!code || isDirectoryTree(code, c.title)) return null;

  const lang = c.language.toLowerCase();
  const title = (c.title ?? '').toLowerCase();

  if (lang === 'json' || title.includes('.json')) {
    return 'json';
  }

  if (lang === 'tsx' || title.includes('.tsx')) {
    return 'tsx';
  }

  if (lang === 'jsx' || lang === 'react' || title.includes('.jsx')) {
    return 'jsx';
  }

  if (
    lang.includes('css') ||
    lang.includes('scss') ||
    title.includes('.css') ||
    title.includes('style') ||
    title.includes('@layer') ||
    title.includes('oklch')
  ) {
    return 'css';
  }

  if (
    lang === 'html' ||
    lang === 'htm' ||
    lang === 'xml' ||
    title.includes('.html') ||
    title.includes('squelette') ||
    title.includes('balise') ||
    title.includes('figure') ||
    title.includes('liens')
  ) {
    return 'html';
  }

  if (lang === 'ts' || lang === 'typescript' || title.includes('.ts')) {
    return 'typescript';
  }

  if (
    lang.includes('js') ||
    lang.includes('javascript') ||
    title.includes('.js')
  ) {
    return 'javascript';
  }

  // Content heuristics if language tag is generic
  if (
    /<!doctype\s+html|<html|<body|<h[1-6]|<p>|<div|<section|<figure|<a\s+href=/i.test(
      code
    )
  ) {
    return 'html';
  }
  if (/@layer\b|:root\b|[.#a-z0-9_-]+\s*\{[^}]*:[^}]*;/i.test(code)) {
    return 'css';
  }
  if (
    /\b(const|let|var|function|document\.|console\.log|addEventListener)\b/.test(
      code
    )
  ) {
    return 'javascript';
  }

  return null;
}

function classifyCodeCandidate(c: RawCodeCandidate): WorkspaceTab | null {
  const lang = classifyCodeLanguage(c);
  if (!lang) return null;
  if (lang === 'html') return 'html';
  if (lang === 'css') return 'css';
  return 'js';
}

function extractFencedBlocksFromMarkdown(
  markdown: string,
  sourceLabel: string
): RawCodeCandidate[] {
  const results: RawCodeCandidate[] = [];
  const regex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(markdown)) !== null) {
    const lang = match[1]?.trim() || 'text';
    const code = match[2]?.trim() || '';
    if (code) {
      results.push({ language: lang, code, sourceLabel });
    }
  }
  return results;
}

function collectLessonCandidates(lesson: Lesson): RawCodeCandidate[] {
  const list: RawCodeCandidate[] = [];

  if (lesson.contentBlocks && lesson.contentBlocks.length > 0) {
    for (const block of lesson.contentBlocks) {
      if (block.type === 'code' && block.code.trim()) {
        list.push({
          language: block.language || 'text',
          title: block.title,
          code: block.code,
          sourceLabel: block.title || lesson.title,
        });
      } else if (block.type === 'markdown' && block.content.includes('```')) {
        list.push(
          ...extractFencedBlocksFromMarkdown(
            block.content,
            block.title || lesson.title
          )
        );
      }
    }
  }

  if (lesson.codeSnippet && lesson.codeSnippet.trim()) {
    list.push({
      language: lesson.codeLanguage || 'html',
      title: lesson.title,
      code: lesson.codeSnippet,
      sourceLabel: lesson.title,
    });
  }

  if (
    list.length === 0 &&
    lesson.contentMarkdown &&
    lesson.contentMarkdown.includes('```')
  ) {
    list.push(
      ...extractFencedBlocksFromMarkdown(lesson.contentMarkdown, lesson.title)
    );
  }

  return list;
}

export function findAtelierInLesson(lesson: Lesson): LiveCodingAtelierBlock | null {
  if (!lesson.contentBlocks) return null;
  for (const block of lesson.contentBlocks) {
    if (block.type === 'live_coding_atelier') return block;
  }
  return null;
}

function findAtelierForCourseLesson(
  course: Course | undefined,
  currentLesson: Lesson | undefined
): LiveCodingAtelierBlock | null {
  if (!currentLesson) return null;
  const direct = findAtelierInLesson(currentLesson);
  if (direct || !course) return direct;

  const currentChapter = course.chapters.find(
    (ch) =>
      ch.id === currentLesson.chapterId ||
      ch.lessons.some((l) => l.id === currentLesson.id)
  );
  if (!currentChapter) return null;

  for (const sibling of currentChapter.lessons) {
    const found = findAtelierInLesson(sibling);
    if (found) return found;
  }
  return null;
}

export function getDefaultStarterCode(
  tab: WorkspaceTab,
  useTailwind: boolean
): string {
  if (tab === 'html') {
    return useTailwind
      ? `<div class="p-6 max-w-md mx-auto bg-white rounded-2xl border border-stone-200 space-y-3">\n  <h2 class="text-lg font-bold text-stone-900">Mon atelier Tailwind</h2>\n  <p class="text-sm text-stone-600">Modifie ce HTML et teste tes classes utilitaires en direct.</p>\n  <button id="btn" class="px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold">Tester</button>\n</div>`
      : `<!DOCTYPE html>\n<html lang="fr">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>Atelier Learnity</title>\n</head>\n<body>\n  <main class="carte">\n    <h1>Mon atelier Live-Coding</h1>\n    <p>Écris ton code ici puis appuie sur Ctrl+S pour sauvegarder et voir le rendu instantané.</p>\n    <button id="btn">Tester</button>\n  </main>\n</body>\n</html>`;
  }
  if (tab === 'css') {
    return useTailwind
      ? `/* Ajoute ici tes styles CSS personnalisés si besoin */`
      : `@layer base, components, utilities;\n\n@layer components {\n  .carte {\n    padding: 24px;\n    border-radius: 14px;\n    background: #ffffff;\n    border: 1px solid #e8e5de;\n    font-family: system-ui, sans-serif;\n  }\n\n  #btn {\n    margin-top: 12px;\n    padding: 10px 16px;\n    border-radius: 10px;\n    background: #ff5218;\n    color: white;\n    border: none;\n    font-weight: 700;\n    cursor: pointer;\n  }\n}`;
  }
  return `// Console interactive — tes console.log() s'affichent dans le terminal ci-dessous\nconst btn = document.getElementById('btn');\nif (btn) {\n  btn.addEventListener('click', () => {\n    console.log('Action exécutée avec succès.');\n  });\n}`;
}

function defaultPathForLanguage(lang: WorkspaceFileLanguage): string {
  if (lang === 'html') return 'index.html';
  if (lang === 'css') return 'style.css';
  if (lang === 'jsx') return 'App.jsx';
  if (lang === 'tsx') return 'App.tsx';
  if (lang === 'json') return 'data.json';
  if (lang === 'typescript') return 'main.ts';
  return 'script.js';
}

function defaultExtForLanguage(lang: WorkspaceFileLanguage): string {
  if (lang === 'html') return '.html';
  if (lang === 'css') return '.css';
  if (lang === 'jsx') return '.jsx';
  if (lang === 'tsx') return '.tsx';
  if (lang === 'json') return '.json';
  if (lang === 'typescript') return '.ts';
  return '.js';
}

export function detectLanguageFromPath(filePath: string): WorkspaceFileLanguage {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.tsx')) return 'tsx';
  if (lower.endsWith('.jsx')) return 'jsx';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.ts')) return 'typescript';
  return 'javascript';
}

export function normalizeWorkspaceFilePath(
  rawPath: string,
  fallbackLanguage?: WorkspaceFileLanguage
): string | null {
  let cleaned = rawPath
    .trim()
    .replace(/\\/g, '/')
    .replace(/^(\.\/)+/, '')
    .replace(/^\/+/, '')
    .replace(/\/+/g, '/');

  if (!cleaned || cleaned.length > 80) return null;

  const segments = cleaned.split('/');
  if (segments.length > 4) return null;

  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..' || !/^[a-zA-Z0-9._-]+$/.test(seg)) {
      return null;
    }
  }

  const lastSeg = segments[segments.length - 1];
  const extMatch = lastSeg.match(/\.(html|htm|css|js|jsx|ts|tsx|json)$/i);

  if (extMatch) {
    const rawExt = extMatch[1].toLowerCase();
    const canonicalExt = rawExt === 'htm' ? 'html' : rawExt;
    segments[segments.length - 1] =
      lastSeg.slice(0, lastSeg.length - extMatch[0].length) + '.' + canonicalExt;
    cleaned = segments.join('/');
    return cleaned;
  }

  if (fallbackLanguage && !lastSeg.includes('.')) {
    return `${segments.join('/')}${defaultExtForLanguage(fallbackLanguage)}`;
  }

  return null;
}

function extractExplicitFilePathFromLabel(label?: string): string | null {
  if (!label) return null;
  const match = label.match(
    /(?:^|[\s"'`(])([a-zA-Z0-9_./-]+\.(?:html|htm|css|js|jsx|ts|tsx|json))(?=$|[\s"'`),:;—–-])/i
  );
  if (!match) return null;
  return normalizeWorkspaceFilePath(match[1]);
}

export function extractLessonCodeSnippets(
  lesson: Lesson | undefined
): LessonCodeSnippet[] {
  if (!lesson) return [];
  const candidates = collectLessonCandidates(lesson);
  const snippets: LessonCodeSnippet[] = [];

  candidates.forEach((candidate, idx) => {
    const lang = classifyCodeLanguage(candidate);
    if (!lang) return;
    const trimmed = candidate.code.trim();
    if (!trimmed) return;

    const explicitPath = extractExplicitFilePathFromLabel(candidate.title);
    const suggestedFilePath = explicitPath ?? defaultPathForLanguage(lang);
    const effectiveLang = explicitPath
      ? detectLanguageFromPath(explicitPath)
      : lang;
    const isFullDocument =
      effectiveLang === 'html' &&
      (/<!doctype\s+html/i.test(trimmed) || /<html[\s>]/i.test(trimmed));

    snippets.push({
      id: `${lesson.id}-snip-${idx + 1}`,
      title: candidate.title || `Extrait ${effectiveLang.toUpperCase()} #${idx + 1}`,
      language: effectiveLang,
      rawLanguage: candidate.language || effectiveLang,
      code: trimmed,
      suggestedFilePath,
      isFullDocument,
    });
  });

  return snippets;
}

function computeProjectFolderName(course: Course | undefined): string {
  if (!course) return 'learnity-workspace';
  return (
    course.slug.replace(/-\d{4}$/, '').slice(0, 28) || 'learnity-workspace'
  );
}

/**
 * Extracts starter HTML, CSS, and JS files for the Live-Coding IDE from:
 * 1. The current lesson's code blocks / codeSnippet
 * 2. Sibling lessons in the same chapter (e.g., Theory lesson paired with an Atelier lesson)
 * 3. Previous chapters in the same course (so progressive projects carry forward)
 */
export function resolveLessonWorkspace(
  course: Course | undefined,
  currentLesson: Lesson | undefined,
  useTailwind: boolean
): ResolvedLessonWorkspace {
  const fallback: ResolvedLessonWorkspace = {
    html: getDefaultStarterCode('html', useTailwind),
    css: getDefaultStarterCode('css', useTailwind),
    js: getDefaultStarterCode('js', useTailwind),
    importedSources: { html: null, css: null, js: null },
    initialTab: 'html',
    projectFolder: 'learnity-workspace',
    atelier: null,
    hasCourseCode: false,
  };

  if (!course || !currentLesson) return fallback;

  const currentChapterIndex = course.chapters.findIndex(
    (ch) =>
      ch.id === currentLesson.chapterId ||
      ch.lessons.some((l) => l.id === currentLesson.id)
  );
  const currentChapter =
    currentChapterIndex >= 0 ? course.chapters[currentChapterIndex] : undefined;

  const atelier = findAtelierForCourseLesson(course, currentLesson);

  // Priority order: current lesson -> same chapter siblings -> earlier chapters (newest first)
  const orderedLessons: Lesson[] = [currentLesson];
  if (currentChapter) {
    for (const sibling of currentChapter.lessons) {
      if (sibling.id !== currentLesson.id) orderedLessons.push(sibling);
    }
  }
  if (currentChapterIndex > 0) {
    for (let i = currentChapterIndex - 1; i >= 0; i--) {
      const prevLessons = [...course.chapters[i].lessons].reverse();
      orderedLessons.push(...prevLessons);
    }
  }

  let foundHtml: { code: string; source: string } | null = null;
  let foundCss: { code: string; source: string } | null = null;
  let foundJs: { code: string; source: string } | null = null;

  for (const lesson of orderedLessons) {
    const candidates = collectLessonCandidates(lesson);
    for (const candidate of candidates) {
      const tab = classifyCodeCandidate(candidate);
      if (tab === 'html' && !foundHtml) {
        foundHtml = { code: candidate.code.trim(), source: candidate.sourceLabel };
      } else if (tab === 'css' && !foundCss) {
        foundCss = { code: candidate.code.trim(), source: candidate.sourceLabel };
      } else if (tab === 'js' && !foundJs) {
        foundJs = { code: candidate.code.trim(), source: candidate.sourceLabel };
      }
    }
    if (foundHtml && foundCss && foundJs) break;
  }

  let initialTab: WorkspaceTab = 'html';
  const targetFile = (atelier?.fileTarget ?? '').toLowerCase();
  const lessonHint =
    `${currentLesson.codeLanguage ?? ''} ${currentLesson.title}`.toLowerCase();

  if (
    targetFile.includes('.css') ||
    (lessonHint.includes('css') && !lessonHint.includes('html'))
  ) {
    initialTab = 'css';
  } else if (
    targetFile.includes('.js') ||
    targetFile.includes('.ts') ||
    lessonHint.includes('javascript') ||
    lessonHint.includes('typescript')
  ) {
    initialTab = 'js';
  } else if (!foundHtml && foundCss) {
    initialTab = 'css';
  } else if (!foundHtml && !foundCss && foundJs) {
    initialTab = 'js';
  }

  return {
    html: foundHtml?.code ?? getDefaultStarterCode('html', useTailwind),
    css: foundCss?.code ?? getDefaultStarterCode('css', useTailwind),
    js: foundJs?.code ?? getDefaultStarterCode('js', useTailwind),
    importedSources: {
      html: foundHtml?.source ?? null,
      css: foundCss?.source ?? null,
      js: foundJs?.source ?? null,
    },
    initialTab,
    projectFolder: computeProjectFolderName(course),
    atelier,
    hasCourseCode: Boolean(foundHtml || foundCss || foundJs),
  };
}

function findFirstCodeLessonInCourse(course: Course): Lesson | undefined {
  for (const ch of course.chapters) {
    for (const l of ch.lessons) {
      if (extractLessonCodeSnippets(l).length > 0) {
        return l;
      }
    }
  }
  return course.chapters[0]?.lessons[0];
}

function buildReactStarterCss(): string {
  return `body {
  margin: 0;
  padding: 24px;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  background: #faf8f5;
  color: #141413;
}

.carte {
  max-width: 480px;
  padding: 24px;
  border-radius: 16px;
  background: #ffffff;
  border: 1px solid #e8e5de;
  box-shadow: 0 2px 10px rgba(20, 20, 19, 0.04);
}

.badge {
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border-radius: 999px;
  background: #fff1eb;
  color: #ff5218;
  font-size: 12px;
  font-weight: 700;
}

button {
  margin-top: 12px;
  padding: 10px 16px;
  border-radius: 10px;
  background: #ff5218;
  color: #ffffff;
  border: none;
  font-weight: 700;
  cursor: pointer;
}

button:hover {
  background: #e0430f;
}`;
}

function buildReactStarterAppCode(params: {
  snippet?: LessonCodeSnippet;
  lessonTitle?: string;
}): string {
  const code = params.snippet?.code?.trim();
  if (code) {
    if (/\bexport\s+default\b/.test(code)) {
      return code.includes('.css') ? code : `import './styles.css';\n\n${code}`;
    }

    const compMatch = code.match(
      /(?:export\s+)?(?:function|const)\s+([A-Z][A-Za-z0-9_]*)\b/
    );
    if (compMatch) {
      const compName = compMatch[1];
      return `import './styles.css';\n\n${code}\n\nexport default function App() {\n  return (\n    <main className="carte">\n      <${compName} prenom="Aminata" titre="React sur Learnity" duree="15 min" label="React" />\n    </main>\n  );\n}\n`;
    }
  }

  const heading = params.lessonTitle || 'Atelier React Learnity';
  return `import { useState } from 'react';
import './styles.css';

export default function App() {
  const [count, setCount] = useState(0);

  return (
    <main className="carte">
      <span className="badge">React · Learnity</span>
      <h1>${heading.replace(/`/g, "'")}</h1>
      <p>Modifie ce composant et observe le rendu en direct.</p>
      <button type="button" onClick={() => setCount((c) => c + 1)}>
        Compteur : {count}
      </button>
    </main>
  );
}
`;
}

function buildNextjsStarterLayoutCode(courseTitle: string): string {
  const safeTitle = courseTitle.replace(/`/g, "'");
  return `import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: ${JSON.stringify(`${safeTitle} · Learnity`)},
  description: 'Atelier pratique Next.js généré depuis Learnity LMS',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
`;
}

function buildNextjsStarterPageCode(params: {
  snippet?: LessonCodeSnippet;
  lessonTitle?: string;
}): string {
  const code = params.snippet?.code?.trim();
  if (code) {
    if (/\bexport\s+default\b/.test(code)) {
      return code;
    }
    const compMatch = code.match(
      /(?:export\s+)?(?:async\s+)?(?:function|const)\s+([A-Z][A-Za-z0-9_]*)\b/
    );
    if (compMatch) {
      const compName = compMatch[1];
      return `${code}\n\nexport default function Page() {\n  return (\n    <main className="carte">\n      <${compName} />\n    </main>\n  );\n}\n`;
    }
  }

  const heading = (params.lessonTitle || 'Atelier Next.js Learnity').replace(/`/g, "'");
  return `export default function Page() {
  return (
    <main className="carte">
      <span className="badge">Next.js · App Router</span>
      <h1>${heading}</h1>
      <p>
        Modifie <code>app/page.tsx</code> ici puis clique sur « Lancer dans CodeSandbox » pour exécuter le serveur Next.js.
      </p>
    </main>
  );
}
`;
}

export function createInitialCourseWorkspace(params: {
  course: Course;
  initialLesson?: Lesson;
  useTailwind: boolean;
  nowIso?: string;
}): CourseProjectWorkspace {
  const now = params.nowIso ?? new Date().toISOString();
  const seedLesson =
    findFirstCodeLessonInCourse(params.course) ?? params.initialLesson;
  const runtime = detectCoursePracticeRuntime(params.course, seedLesson);

  const fileMap = new Map<string, CourseWorkspaceFile>();
  const setFile = (
    path: string,
    language: WorkspaceFileLanguage,
    content: string
  ) => {
    const key = path.toLowerCase();
    const existing = fileMap.get(key);
    fileMap.set(key, {
      path: existing?.path ?? path,
      language: existing?.language ?? language,
      content: content.slice(0, MAX_WORKSPACE_FILE_CHARS),
      updatedAt: now,
    });
  };

  if (runtime === 'nextjs-sandbox') {
    const snippets = seedLesson ? extractLessonCodeSnippets(seedLesson) : [];
    const primarySnippet = snippets.find(
      (s) =>
        s.language === 'tsx' ||
        s.language === 'jsx' ||
        s.language === 'typescript' ||
        s.language === 'javascript'
    );
    const cssSnippet = snippets.find((s) => s.language === 'css');

    setFile(
      'app/page.tsx',
      'tsx',
      buildNextjsStarterPageCode({
        snippet: primarySnippet,
        lessonTitle: seedLesson?.title ?? params.course.title,
      })
    );
    setFile(
      'app/layout.tsx',
      'tsx',
      buildNextjsStarterLayoutCode(params.course.title)
    );
    setFile(
      'app/globals.css',
      'css',
      cssSnippet?.code ?? buildReactStarterCss()
    );

    for (const snip of snippets) {
      if (snip === primarySnippet || snip === cssSnippet) continue;
      if (
        !fileMap.has(snip.suggestedFilePath.toLowerCase()) &&
        fileMap.size < MAX_WORKSPACE_FILES
      ) {
        setFile(snip.suggestedFilePath, snip.language, snip.code);
      }
    }

    return {
      courseId: params.course.id,
      courseSlug: params.course.slug,
      projectFolder: computeProjectFolderName(params.course),
      files: Array.from(fileMap.values()),
      activeFilePath: 'app/page.tsx',
      previewEntryPath: 'app/page.tsx',
      useTailwind: params.useTailwind,
      lastLessonId: params.initialLesson?.id ?? seedLesson?.id,
      previousSnapshot: null,
      updatedAt: now,
    };
  }

  if (runtime === 'react-sandpack') {
    const snippets = seedLesson ? extractLessonCodeSnippets(seedLesson) : [];
    const primaryReactSnippet = snippets.find(
      (s) =>
        s.language === 'tsx' ||
        s.language === 'jsx' ||
        s.language === 'typescript' ||
        s.language === 'javascript'
    );
    const useTsx =
      primaryReactSnippet?.language === 'tsx' ||
      /typescript|\btsx\b/i.test(
        `${params.course.technology ?? ''} ${seedLesson?.codeLanguage ?? ''}`
      );
    const entryPath = useTsx ? 'App.tsx' : 'App.jsx';
    const entryLang: WorkspaceFileLanguage = useTsx ? 'tsx' : 'jsx';

    setFile(
      entryPath,
      entryLang,
      buildReactStarterAppCode({
        snippet: primaryReactSnippet,
        lessonTitle: seedLesson?.title ?? params.course.title,
      })
    );

    const cssSnippet = snippets.find((s) => s.language === 'css');
    setFile('styles.css', 'css', cssSnippet?.code ?? buildReactStarterCss());

    for (const snip of snippets) {
      if (snip === primaryReactSnippet || snip === cssSnippet) continue;
      if (
        !fileMap.has(snip.suggestedFilePath.toLowerCase()) &&
        fileMap.size < MAX_WORKSPACE_FILES
      ) {
        setFile(snip.suggestedFilePath, snip.language, snip.code);
      }
    }

    return {
      courseId: params.course.id,
      courseSlug: params.course.slug,
      projectFolder: computeProjectFolderName(params.course),
      files: Array.from(fileMap.values()),
      activeFilePath: entryPath,
      previewEntryPath: entryPath,
      useTailwind: params.useTailwind,
      lastLessonId: params.initialLesson?.id ?? seedLesson?.id,
      previousSnapshot: null,
      updatedAt: now,
    };
  }

  const resolved = resolveLessonWorkspace(
    params.course,
    seedLesson,
    params.useTailwind
  );

  setFile('index.html', 'html', resolved.html);
  setFile('style.css', 'css', resolved.css);
  setFile('script.js', 'javascript', resolved.js);

  // Also include any explicitly named files from the opening lesson (e.g. reset.css or data.js)
  if (seedLesson) {
    for (const snip of extractLessonCodeSnippets(seedLesson)) {
      if (
        !fileMap.has(snip.suggestedFilePath.toLowerCase()) &&
        fileMap.size < MAX_WORKSPACE_FILES
      ) {
        setFile(snip.suggestedFilePath, snip.language, snip.code);
      }
    }
  }

  const initialActive =
    resolved.initialTab === 'css'
      ? 'style.css'
      : resolved.initialTab === 'js'
        ? 'script.js'
        : 'index.html';

  return {
    courseId: params.course.id,
    courseSlug: params.course.slug,
    projectFolder: computeProjectFolderName(params.course),
    files: Array.from(fileMap.values()),
    activeFilePath: initialActive,
    previewEntryPath: 'index.html',
    useTailwind: params.useTailwind,
    lastLessonId: params.initialLesson?.id ?? seedLesson?.id,
    previousSnapshot: null,
    updatedAt: now,
  };
}

export function dedupeWorkspaceFiles(
  files: CourseWorkspaceFile[]
): CourseWorkspaceFile[] {
  const seen = new Map<string, CourseWorkspaceFile>();
  for (const file of files) {
    const key = file.path.toLowerCase();
    const existing = seen.get(key);
    if (!existing) {
      seen.set(key, file);
    } else if ((file.updatedAt || '') > (existing.updatedAt || '')) {
      // Preserve the first/canonical path casing (e.g. script.js over SCRIPT.js)
      seen.set(key, {
        ...file,
        path: existing.path,
        language: detectLanguageFromPath(existing.path),
      });
    }
  }
  return Array.from(seen.values());
}

function ensureValidWorkspacePointers(
  workspace: CourseProjectWorkspace
): CourseProjectWorkspace {
  const files = dedupeWorkspaceFiles(workspace.files);
  const filesChanged = files.length !== workspace.files.length;

  const prevSnap = workspace.previousSnapshot;
  const dedupedPrevSnapFiles = prevSnap
    ? dedupeWorkspaceFiles(prevSnap.files)
    : null;
  const snapChanged = Boolean(
    prevSnap && dedupedPrevSnapFiles && dedupedPrevSnapFiles.length !== prevSnap.files.length
  );

  const hasActive = files.some((f) => f.path === workspace.activeFilePath);
  const htmlFiles = files.filter((f) => f.language === 'html');
  const reactEntryFile = files.find((f) =>
    /^(src\/)?app\.(jsx|tsx|js|ts)$/i.test(f.path)
  );
  const hasPreview =
    htmlFiles.some((f) => f.path === workspace.previewEntryPath) ||
    (htmlFiles.length === 0 &&
      files.some((f) => f.path === workspace.previewEntryPath));

  const nextActive = hasActive
    ? workspace.activeFilePath
    : files[0]?.path ?? 'index.html';
  const nextPreview = hasPreview
    ? workspace.previewEntryPath
    : htmlFiles.find((f) => f.path === 'index.html')?.path ??
      htmlFiles[0]?.path ??
      reactEntryFile?.path ??
      files[0]?.path ??
      'index.html';

  if (
    !filesChanged &&
    !snapChanged &&
    nextActive === workspace.activeFilePath &&
    nextPreview === workspace.previewEntryPath
  ) {
    return workspace;
  }

  return {
    ...workspace,
    files,
    activeFilePath: nextActive,
    previewEntryPath: nextPreview,
    ...(snapChanged && prevSnap && dedupedPrevSnapFiles
      ? {
          previousSnapshot: {
            ...prevSnap,
            files: dedupedPrevSnapFiles,
          },
        }
      : {}),
  };
}

/**
 * Hydrates the course workspace when opening any section of a course.
 * CRITICAL RULE: Never overwrites existing student files when advancing to later sections!
 */
export function hydrateCourseWorkspaceForLesson(params: {
  existingWorkspace: CourseProjectWorkspace | null | undefined;
  course: Course;
  currentLesson: Lesson | undefined;
  defaultTailwind: boolean;
  nowIso?: string;
}): {
  workspace: CourseProjectWorkspace;
  sectionSnippets: LessonCodeSnippet[];
  atelier: LiveCodingAtelierBlock | null;
  isNewlyCreated: boolean;
} {
  const sectionSnippets = extractLessonCodeSnippets(params.currentLesson);
  const atelier = findAtelierForCourseLesson(params.course, params.currentLesson);

  if (params.existingWorkspace && params.existingWorkspace.files.length > 0) {
    const preserved = ensureValidWorkspacePointers({
      ...params.existingWorkspace,
      courseId: params.course.id,
      courseSlug: params.course.slug,
      projectFolder:
        params.existingWorkspace.projectFolder ||
        computeProjectFolderName(params.course),
      lastLessonId:
        params.currentLesson?.id ?? params.existingWorkspace.lastLessonId,
    });

    return {
      workspace: preserved,
      sectionSnippets,
      atelier,
      isNewlyCreated: false,
    };
  }

  const created = createInitialCourseWorkspace({
    course: params.course,
    initialLesson: params.currentLesson,
    useTailwind: params.defaultTailwind,
    nowIso: params.nowIso,
  });

  return {
    workspace: created,
    sectionSnippets,
    atelier,
    isNewlyCreated: true,
  };
}

export function addWorkspaceFile(
  workspace: CourseProjectWorkspace,
  rawPath: string,
  initialContent = '',
  nowIso?: string
): WorkspaceMutationResult {
  if (workspace.files.length >= MAX_WORKSPACE_FILES) {
    return {
      ok: false,
      error: `Limite atteinte (${MAX_WORKSPACE_FILES} fichiers maximum par projet).`,
    };
  }

  const defaultFallbackLang: WorkspaceFileLanguage = workspace.files.some(
    (f) => f.language === 'tsx'
  )
    ? 'tsx'
    : workspace.files.some((f) => f.language === 'jsx')
      ? 'jsx'
      : 'html';

  const normalized = normalizeWorkspaceFilePath(rawPath, defaultFallbackLang);
  if (!normalized) {
    return {
      ok: false,
      error:
        'Nom de fichier invalide. Utilise une extension .html, .css, .js, .jsx, .ts, .tsx ou .json.',
    };
  }

  if (
    workspace.files.some(
      (f) => f.path.toLowerCase() === normalized.toLowerCase()
    )
  ) {
    return {
      ok: false,
      error: `Le fichier « ${normalized} » existe déjà dans ce projet.`,
    };
  }

  const now = nowIso ?? new Date().toISOString();
  const language = detectLanguageFromPath(normalized);
  const compBaseName =
    normalized
      .split('/')
      .pop()
      ?.replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9]/g, '') || 'Composant';
  const pascalName =
    compBaseName.charAt(0).toUpperCase() + compBaseName.slice(1);
  const defaultBody =
    initialContent ||
    (language === 'html'
      ? `<!DOCTYPE html>\n<html lang="fr">\n<head>\n  <meta charset="UTF-8" />\n  <title>${normalized}</title>\n  <link rel="stylesheet" href="style.css" />\n</head>\n<body>\n  <h1>${normalized}</h1>\n</body>\n</html>`
      : language === 'jsx' || language === 'tsx'
        ? `export function ${pascalName}() {\n  return (\n    <section>\n      <h2>${pascalName}</h2>\n    </section>\n  );\n}\n`
        : language === 'json'
          ? `{\n  "items": []\n}\n`
          : '');

  const newFile: CourseWorkspaceFile = {
    path: normalized,
    language,
    content: defaultBody.slice(0, MAX_WORKSPACE_FILE_CHARS),
    updatedAt: now,
  };

  return {
    ok: true,
    workspace: {
      ...workspace,
      files: [...workspace.files, newFile],
      activeFilePath: normalized,
      previewEntryPath:
        language === 'html' ? normalized : workspace.previewEntryPath,
      updatedAt: now,
    },
  };
}

export function renameWorkspaceFile(
  workspace: CourseProjectWorkspace,
  oldPath: string,
  newRawPath: string,
  nowIso?: string
): WorkspaceMutationResult {
  if (oldPath.toLowerCase() === 'index.html') {
    return {
      ok: false,
      error: 'Le fichier principal index.html ne peut pas être renommé.',
    };
  }

  const target = workspace.files.find((f) => f.path === oldPath);
  if (!target) {
    return { ok: false, error: 'Fichier introuvable.' };
  }

  const normalized = normalizeWorkspaceFilePath(newRawPath, target.language);
  if (!normalized) {
    return {
      ok: false,
      error:
        'Nouveau nom invalide. Utilise une extension .html, .css, .js ou .ts.',
    };
  }

  if (
    normalized.toLowerCase() !== oldPath.toLowerCase() &&
    workspace.files.some(
      (f) => f.path.toLowerCase() === normalized.toLowerCase()
    )
  ) {
    return {
      ok: false,
      error: `Un fichier nommé « ${normalized} » existe déjà.`,
    };
  }

  const now = nowIso ?? new Date().toISOString();
  const nextLang = detectLanguageFromPath(normalized);
  const nextFiles = workspace.files.map((f) =>
    f.path === oldPath
      ? { ...f, path: normalized, language: nextLang, updatedAt: now }
      : f
  );

  return {
    ok: true,
    workspace: ensureValidWorkspacePointers({
      ...workspace,
      files: nextFiles,
      activeFilePath:
        workspace.activeFilePath === oldPath
          ? normalized
          : workspace.activeFilePath,
      previewEntryPath:
        workspace.previewEntryPath === oldPath
          ? nextLang === 'html'
            ? normalized
            : 'index.html'
          : workspace.previewEntryPath,
      updatedAt: now,
    }),
  };
}

export function deleteWorkspaceFile(
  workspace: CourseProjectWorkspace,
  targetPath: string,
  nowIso?: string
): WorkspaceMutationResult {
  if (targetPath.toLowerCase() === 'index.html') {
    return {
      ok: false,
      error: 'Le fichier principal index.html ne peut pas être supprimé.',
    };
  }

  if (!workspace.files.some((f) => f.path === targetPath)) {
    return { ok: false, error: 'Fichier introuvable.' };
  }

  const now = nowIso ?? new Date().toISOString();
  const nextFiles = workspace.files.filter((f) => f.path !== targetPath);

  return {
    ok: true,
    workspace: ensureValidWorkspacePointers({
      ...workspace,
      files: nextFiles,
      updatedAt: now,
    }),
  };
}

export function updateWorkspaceFileContent(
  workspace: CourseProjectWorkspace,
  targetPath: string,
  content: string,
  nowIso?: string
): WorkspaceMutationResult {
  if (content.length > MAX_WORKSPACE_FILE_CHARS) {
    return {
      ok: false,
      error: 'Taille maximale autorisée par fichier dépassée (48 Ko).',
    };
  }

  if (!workspace.files.some((f) => f.path === targetPath)) {
    return { ok: false, error: `Fichier « ${targetPath} » introuvable.` };
  }

  const now = nowIso ?? new Date().toISOString();
  const nextFiles = workspace.files.map((f) =>
    f.path === targetPath ? { ...f, content, updatedAt: now } : f
  );

  return {
    ok: true,
    workspace: {
      ...workspace,
      files: nextFiles,
      updatedAt: now,
    },
  };
}

function cloneWorkspaceFiles(files: CourseWorkspaceFile[]): CourseWorkspaceFile[] {
  return files.map((f) => ({ ...f }));
}

export function applySnippetAsCheckpoint(params: {
  workspace: CourseProjectWorkspace;
  targetPath: string;
  code: string;
  label: string;
  nowIso?: string;
}): CourseProjectWorkspace {
  const now = params.nowIso ?? new Date().toISOString();
  const normalized =
    normalizeWorkspaceFilePath(params.targetPath, 'html') ?? 'index.html';
  const normalizedLower = normalized.toLowerCase();
  const existingFile = params.workspace.files.find(
    (f) => f.path.toLowerCase() === normalizedLower
  );
  const targetPath = existingFile?.path ?? normalized;
  const lang = detectLanguageFromPath(targetPath);
  const clamped = params.code.slice(0, MAX_WORKSPACE_FILE_CHARS);

  const snapshot = {
    label: params.label,
    createdAt: now,
    files: dedupeWorkspaceFiles(cloneWorkspaceFiles(params.workspace.files)),
  };

  const nextFiles = existingFile
    ? params.workspace.files.map((f) =>
        f.path.toLowerCase() === normalizedLower
          ? { ...f, path: targetPath, language: lang, content: clamped, updatedAt: now }
          : f
      )
    : [
        ...params.workspace.files,
        { path: targetPath, language: lang, content: clamped, updatedAt: now },
      ].slice(0, MAX_WORKSPACE_FILES);

  return ensureValidWorkspacePointers({
    ...params.workspace,
    files: nextFiles,
    activeFilePath: targetPath,
    previewEntryPath:
      lang === 'html' ? targetPath : params.workspace.previewEntryPath,
    previousSnapshot: snapshot,
    updatedAt: now,
  });
}

export function applyCourseSectionCheckpoint(params: {
  workspace: CourseProjectWorkspace;
  course: Course;
  currentLesson: Lesson;
  useTailwind: boolean;
  nowIso?: string;
}): CourseProjectWorkspace {
  const now = params.nowIso ?? new Date().toISOString();
  const snapshot = {
    label: `Avant rattrapage « ${params.currentLesson.title} »`,
    createdAt: now,
    files: dedupeWorkspaceFiles(cloneWorkspaceFiles(params.workspace.files)),
  };

  const fileMap = new Map<string, CourseWorkspaceFile>(
    dedupeWorkspaceFiles(params.workspace.files).map((f) => [
      f.path.toLowerCase(),
      { ...f },
    ])
  );

  // Walk lessons in chronological course order up to currentLesson so full documents & named files accumulate cleanly
  const flatLessons = params.course.chapters.flatMap((ch) => ch.lessons);
  const stopIdx = flatLessons.findIndex((l) => l.id === params.currentLesson.id);
  const sliceEnd = stopIdx >= 0 ? stopIdx + 1 : flatLessons.length;

  for (let i = 0; i < sliceEnd; i++) {
    const lesson = flatLessons[i];
    const snippets = extractLessonCodeSnippets(lesson);
    for (const snip of snippets) {
      const key = snip.suggestedFilePath.toLowerCase();
      const existing = fileMap.get(key);
      const targetPath = existing?.path ?? snip.suggestedFilePath;
      const isHtmlFragmentOnExistingFullDoc =
        snip.language === 'html' &&
        !snip.isFullDocument &&
        existing &&
        /<html[\s>]|<!doctype\s+html/i.test(existing.content);

      if (isHtmlFragmentOnExistingFullDoc && existing) {
        // Inject HTML fragment right before </body> if not already present
        if (!existing.content.includes(snip.code)) {
          const merged = /<\/body>/i.test(existing.content)
            ? existing.content.replace(/<\/body>/i, `  ${snip.code}\n</body>`)
            : `${existing.content}\n${snip.code}`;
          fileMap.set(key, {
            ...existing,
            content: merged.slice(0, MAX_WORKSPACE_FILE_CHARS),
            updatedAt: now,
          });
        }
      } else if (
        snip.language === 'css' &&
        existing &&
        i > 0 &&
        !existing.content.includes(snip.code)
      ) {
        // Accumulate CSS rules across sections cleanly during checkpoint catch-up
        const mergedCss = `${existing.content.trim()}\n\n/* ${lesson.title} */\n${snip.code}`;
        fileMap.set(key, {
          ...existing,
          content: mergedCss.slice(0, MAX_WORKSPACE_FILE_CHARS),
          updatedAt: now,
        });
      } else if (existing || fileMap.size < MAX_WORKSPACE_FILES) {
        fileMap.set(key, {
          path: targetPath,
          language: existing?.language ?? snip.language,
          content: snip.code.slice(0, MAX_WORKSPACE_FILE_CHARS),
          updatedAt: now,
        });
      }
    }
  }

  return ensureValidWorkspacePointers({
    ...params.workspace,
    files: Array.from(fileMap.values()),
    previousSnapshot: snapshot,
    updatedAt: now,
  });
}

export function restoreWorkspacePreviousSnapshot(
  workspace: CourseProjectWorkspace,
  nowIso?: string
): CourseProjectWorkspace {
  if (!workspace.previousSnapshot || workspace.previousSnapshot.files.length === 0) {
    return workspace;
  }
  const now = nowIso ?? new Date().toISOString();
  return ensureValidWorkspacePointers({
    ...workspace,
    files: cloneWorkspaceFiles(workspace.previousSnapshot.files),
    previousSnapshot: null,
    updatedAt: now,
  });
}

function resolveRelativePathInWorkspace(
  fromHtmlPath: string,
  rawHref: string,
  files: CourseWorkspaceFile[]
): CourseWorkspaceFile | null {
  const trimmed = rawHref.trim();
  if (
    !trimmed ||
    trimmed.startsWith('#') ||
    /^(https?:|data:|mailto:|tel:|javascript:|\/\/)/i.test(trimmed)
  ) {
    return null;
  }

  const cleanTarget = trimmed.split('#')[0].split('?')[0].trim();
  if (!cleanTarget) return null;

  const baseDirParts = fromHtmlPath.includes('/')
    ? fromHtmlPath.split('/').slice(0, -1)
    : [];
  const relParts = cleanTarget.replace(/\\/g, '/').split('/');

  const stack = cleanTarget.startsWith('/') ? [] : [...baseDirParts];
  for (const part of relParts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      stack.pop();
    } else {
      stack.push(part);
    }
  }

  const resolvedPath = stack.join('/').toLowerCase();
  const exact = files.find((f) => f.path.toLowerCase() === resolvedPath);
  if (exact) return exact;

  // Beginner-friendly fallback: match by basename if unique
  const baseName = (stack[stack.length - 1] ?? '').toLowerCase();
  if (!baseName) return null;
  return (
    files.find((f) => f.path.split('/').pop()?.toLowerCase() === baseName) ??
    null
  );
}

function buildPreviewRuntimeBridge(params: {
  channelId: string;
  currentHtmlPath: string;
  htmlPaths: string[];
}): string {
  return `<script>
  (function() {
    var channel = ${JSON.stringify(params.channelId)};
    var currentPath = ${JSON.stringify(params.currentHtmlPath)};
    var htmlPaths = ${JSON.stringify(params.htmlPaths)};
    function formatArg(arg) {
      if (typeof arg === 'string') return arg;
      try { return JSON.stringify(arg); } catch (e) { return String(arg); }
    }
    function send(level, args) {
      var text = Array.prototype.slice.call(args).map(formatArg).join(' ');
      window.parent.postMessage({ channel: channel, type: 'console', level: level, text: text }, '*');
    }
    var origLog = console.log;
    var origWarn = console.warn;
    var origErr = console.error;
    console.log = function() { send('log', arguments); origLog.apply(console, arguments); };
    console.warn = function() { send('warn', arguments); origWarn.apply(console, arguments); };
    console.error = function() { send('error', arguments); origErr.apply(console, arguments); };
    window.addEventListener('error', function(ev) {
      send('error', [ev.message || 'Erreur JavaScript']);
    });

    function resolveHtmlLink(rawHref) {
      if (!rawHref) return null;
      var trimmed = rawHref.trim();
      if (!trimmed || trimmed.charAt(0) === '#' || /^(https?:|mailto:|tel:|javascript:|data:|\\/\\/)/i.test(trimmed)) {
        return null;
      }
      var clean = trimmed.split('#')[0].split('?')[0];
      if (!clean) return null;
      var baseParts = currentPath.indexOf('/') >= 0 ? currentPath.split('/').slice(0, -1) : [];
      var stack = clean.charAt(0) === '/' ? [] : baseParts.slice();
      var parts = clean.split('/');
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        if (!p || p === '.') continue;
        if (p === '..') stack.pop();
        else stack.push(p);
      }
      var candidate = stack.join('/').toLowerCase();
      for (var j = 0; j < htmlPaths.length; j++) {
        if (htmlPaths[j].toLowerCase() === candidate) return htmlPaths[j];
      }
      var base = stack.length > 0 ? stack[stack.length - 1].toLowerCase() : '';
      for (var k = 0; k < htmlPaths.length; k++) {
        var fname = htmlPaths[k].split('/').pop().toLowerCase();
        if (fname === base) return htmlPaths[k];
      }
      return null;
    }

    document.addEventListener('click', function(ev) {
      var el = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
      if (!el) return;
      var href = el.getAttribute('href') || '';
      var targetHtml = resolveHtmlLink(href);
      if (targetHtml) {
        ev.preventDefault();
        window.parent.postMessage({ channel: channel, type: 'navigate', path: targetHtml }, '*');
      }
    });
  })();
</script>`;
}

/**
 * Multi-file Live Server bundler:
 * - Resolves local <link rel="stylesheet" href="..."> and <script src="..."> against the virtual folder
 * - Auto-links style.css / script.js when beginners write HTML fragments without <head>
 * - Enables multi-page navigation across workspace .html files via postMessage
 */
export function buildMultiFilePreviewDocument(params: {
  files: CourseWorkspaceFile[];
  entryHtmlPath?: string;
  useTailwind: boolean;
  channelId: string;
  transpileTs?: (tsSource: string) => string;
}): string {
  const htmlFiles = params.files.filter((f) => f.language === 'html');
  const entryFile =
    htmlFiles.find((f) => f.path === params.entryHtmlPath) ??
    htmlFiles.find((f) => f.path === 'index.html') ??
    htmlFiles[0];

  const currentHtmlPath = entryFile?.path ?? 'index.html';
  const rawHtml = entryFile?.content ?? '';
  const tailwindTag = params.useTailwind
    ? '<script src="https://cdn.tailwindcss.com"></script>'
    : '';
  const baseResetStyle = `<style data-learnity-base>body { margin: 20px; font-family: system-ui, -apple-system, sans-serif; background: #faf8f5; color: #141413; }</style>`;

  const bridgeScript = buildPreviewRuntimeBridge({
    channelId: params.channelId,
    currentHtmlPath,
    htmlPaths: htmlFiles.map((f) => f.path),
  });

  const escapeStyle = (css: string) => css.replace(/<\/style>/gi, '<\\/style>');
  const wrapRunnableJs = (jsCode: string, fileLabel: string) => {
    const safeJs = jsCode.replace(/<\/script>/gi, '<\\/script>');
    return `<script data-workspace-file=${JSON.stringify(fileLabel)}>
  try {
    ${safeJs}
  } catch (err) {
    console.error(err && err.message ? err.message : String(err));
  }
</script>`;
  };

  const toRunnableCode = (file: CourseWorkspaceFile): string => {
    if (file.language === 'typescript') {
      return params.transpileTs ? params.transpileTs(file.content) : file.content;
    }
    return file.content;
  };

  const trimmedHtml = rawHtml.trim();
  const isFullHtmlDoc =
    /<html[\s>]/i.test(trimmedHtml) && /<\/body>/i.test(trimmedHtml);

  if (isFullHtmlDoc) {
    let matchedLocalCss = 0;
    let matchedLocalScripts = 0;

    // 1. Resolve local <link ... href="...css"> in place
    let doc = trimmedHtml.replace(
      /<link\b[^>]*>/gi,
      (linkTag) => {
        const hrefMatch = linkTag.match(/\bhref=["']([^"']+)["']/i);
        const isStylesheet =
          /rel=["']stylesheet["']/i.test(linkTag) ||
          (hrefMatch && /\.css(\?|#|$)/i.test(hrefMatch[1]));
        if (!isStylesheet || !hrefMatch) return linkTag;

        const targetCss = resolveRelativePathInWorkspace(
          currentHtmlPath,
          hrefMatch[1],
          params.files
        );
        if (!targetCss || targetCss.language !== 'css') {
          // Keep external CDN stylesheets (Google Fonts, RemixIcon, etc.), strip missing local .css to avoid 404
          return /^(https?:|\/\/)/i.test(hrefMatch[1].trim()) ? linkTag : '';
        }

        matchedLocalCss++;
        return `<style data-workspace-file=${JSON.stringify(targetCss.path)}>\n${escapeStyle(targetCss.content)}\n</style>`;
      }
    );

    // 2. Resolve local <script ... src="..."></script> in place
    doc = doc.replace(
      /<script\b([^>]*)>([\s\S]*?)<\/script>/gi,
      (fullTag, attrs: string) => {
        const srcMatch = attrs.match(/\bsrc=["']([^"']+)["']/i);
        if (!srcMatch) return fullTag;

        const targetScript = resolveRelativePathInWorkspace(
          currentHtmlPath,
          srcMatch[1],
          params.files
        );
        if (
          !targetScript ||
          (targetScript.language !== 'javascript' &&
            targetScript.language !== 'typescript')
        ) {
          return /^(https?:|\/\/)/i.test(srcMatch[1].trim()) ? fullTag : '';
        }

        matchedLocalScripts++;
        return wrapRunnableJs(toRunnableCode(targetScript), targetScript.path);
      }
    );

    // Fallback auto-link if full HTML doc had zero <link rel="stylesheet"> tags
    const fallbackCssBlock =
      matchedLocalCss === 0
        ? params.files
            .filter((f) => f.language === 'css' && f.content.trim())
            .map(
              (f) =>
                `<style data-workspace-file=${JSON.stringify(f.path)}>\n${escapeStyle(f.content)}\n</style>`
            )
            .join('\n')
        : '';

    const headInjection = [tailwindTag, baseResetStyle, fallbackCssBlock, bridgeScript]
      .filter(Boolean)
      .join('\n');

    if (/<head[\s>]/i.test(doc)) {
      doc = doc.replace(/<head([^>]*)>/i, `<head$1>\n${headInjection}`);
    } else if (/<\/head>/i.test(doc)) {
      doc = doc.replace(/<\/head>/i, `${headInjection}\n</head>`);
    } else {
      doc = `${headInjection}\n${doc}`;
    }

    // Fallback auto-run script.js / main.ts only if no <script src="..."> was referenced
    if (matchedLocalScripts === 0) {
      const defaultScripts = params.files
        .filter(
          (f) =>
            (f.path === 'script.js' || f.path === 'main.ts') &&
            f.content.trim().length > 0
        )
        .map((f) => wrapRunnableJs(toRunnableCode(f), f.path))
        .join('\n');
      if (defaultScripts) {
        doc = doc.replace(/<\/body>/i, `${defaultScripts}\n</body>`);
      }
    }

    return doc;
  }

  // Body-only HTML fragment mode
  const allCssBlocks = params.files
    .filter((f) => f.language === 'css' && f.content.trim())
    .map(
      (f) =>
        `<style data-workspace-file=${JSON.stringify(f.path)}>\n${escapeStyle(f.content)}\n</style>`
    )
    .join('\n');

  const allScriptBlocks = params.files
    .filter(
      (f) =>
        (f.language === 'javascript' || f.language === 'typescript') &&
        f.content.trim()
    )
    .map((f) => wrapRunnableJs(toRunnableCode(f), f.path))
    .join('\n');

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  ${tailwindTag}
  ${baseResetStyle}
  ${allCssBlocks}
  ${bridgeScript}
</head>
<body>
  ${rawHtml}
  ${allScriptBlocks}
</body>
</html>`;
}

/**
 * Backwards-compatible 3-file Live Preview builder.
 */
export function buildLivePreviewDocument(params: {
  html: string;
  css: string;
  js: string;
  useTailwind: boolean;
  channelId: string;
}): string {
  const now = '';
  return buildMultiFilePreviewDocument({
    files: [
      { path: 'index.html', language: 'html', content: params.html, updatedAt: now },
      { path: 'style.css', language: 'css', content: params.css, updatedAt: now },
      {
        path: 'script.js',
        language: 'javascript',
        content: params.js,
        updatedAt: now,
      },
    ],
    entryHtmlPath: 'index.html',
    useTailwind: params.useTailwind,
    channelId: params.channelId,
  });
}

const NEXTJS_STACK_REGEX = /\b(next\.?js|nextjs)\b/i;

const REACT_STACK_REGEX = /\breact\b/i;

const REACT_CODE_LANG_REGEX = /^(jsx|tsx|react)$/i;

const NON_BROWSER_STACK_REGEX =
  /\b(node\.?js|nodejs|express|python|django|flask|sql|postgres|mysql|mongodb|flutter|dart|java|php|c\+\+|c#|rust|golang|figma|ui\/ux|design|e-commerce|shopify|réseaux|sécurité|génie logiciel)\b/i;

const BROWSER_EXECUTABLE_STACK_REGEX =
  /\b(html|css|tailwind|javascript|js|typescript|ts|dom|react|next\.?js|nextjs)\b/i;

const BROWSER_CODE_LANG_REGEX =
  /^(html|htm|css|scss|tailwind|javascript|js|jsx|typescript|ts|tsx|react|nextjs|next\.js)$/i;

function hasValidExternalSandboxUrl(rawUrl: string | undefined | null): boolean {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.replace(/\/+$/, '');
    if (host === 'codesandbox.io' || host === 'www.codesandbox.io') {
      return (
        path.startsWith('/p/') ||
        path.startsWith('/s/') ||
        path.startsWith('/embed/')
      );
    }
    if (host === 'github.com' || host === 'www.github.com') {
      return path.split('/').filter(Boolean).length >= 2;
    }
    if (host === 'stackblitz.com' || host === 'www.stackblitz.com') {
      return path.startsWith('/edit/') || path.startsWith('/github/');
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Determines which runtime executes a course's practice studio:
 * - 'codesandbox-embed' when the lesson specifies a valid external sandbox URL
 * - 'nextjs-sandbox' for Next.js courses (Monaco + AI Tutor + auto CodeSandbox Next.js export)
 * - 'react-sandpack' for React courses / JSX-TSX lessons
 * - 'web-static' for HTML/CSS/JS/TS courses
 */
export function detectCoursePracticeRuntime(
  course: Pick<Course, 'technology'>,
  lesson?: Pick<Lesson, 'codeLanguage' | 'sandboxUrl'>
): CoursePracticeRuntime {
  if (hasValidExternalSandboxUrl(lesson?.sandboxUrl)) {
    return 'codesandbox-embed';
  }
  const tech = (course.technology ?? '').trim();
  if (tech && NEXTJS_STACK_REGEX.test(tech)) {
    return 'nextjs-sandbox';
  }
  if (tech && REACT_STACK_REGEX.test(tech)) {
    return 'react-sandpack';
  }
  const lessonLang = (lesson?.codeLanguage ?? '').trim();
  if (lessonLang && REACT_CODE_LANG_REGEX.test(lessonLang)) {
    return 'react-sandpack';
  }
  return 'web-static';
}

/**
 * Determines whether a lesson should expose the built-in browser IDE
 * (HTML/CSS/JS/TS static preview, React Sandpack, or embedded CodeSandbox Devbox).
 * Keeps Next.js, Node, Python, SQL, or Flutter lessons excluded unless
 * the lesson configures a `sandboxUrl` or explicitly includes a `live_coding_atelier` block.
 */
export function isLessonEligibleForBrowserIde(
  course: Pick<Course, 'technology'>,
  lesson: Lesson
): boolean {
  if (lesson.type === 'Quiz') return false;

  if (hasValidExternalSandboxUrl(lesson.sandboxUrl)) {
    return true;
  }

  const hasAtelierBlock = Boolean(
    lesson.contentBlocks?.some((b) => b.type === 'live_coding_atelier')
  );
  if (hasAtelierBlock) return true;

  const tech = (course.technology ?? '').trim();
  if (tech && NON_BROWSER_STACK_REGEX.test(tech)) {
    return false;
  }

  const lessonLang = (lesson.codeLanguage ?? '').trim();
  const isBrowserCourse = Boolean(tech && BROWSER_EXECUTABLE_STACK_REGEX.test(tech));
  const hasBrowserCodeLang = Boolean(lessonLang && BROWSER_CODE_LANG_REGEX.test(lessonLang));

  if (!isBrowserCourse && !hasBrowserCodeLang) {
    return false;
  }

  const hasCodeBlock = Boolean(
    lesson.contentBlocks?.some((b) => b.type === 'code' && b.code.trim().length > 0)
  );
  const hasMarkdownCode = Boolean(
    lesson.contentMarkdown && /```/.test(lesson.contentMarkdown)
  );

  return (
    Boolean(lesson.codeSnippet?.trim()) ||
    hasCodeBlock ||
    hasMarkdownCode ||
    Boolean(lesson.exercise?.solutionCode?.trim())
  );
}
