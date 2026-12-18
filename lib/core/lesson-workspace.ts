import type { LiveCodingAtelierBlock } from './lesson-blocks';
import type { Course, Lesson } from './types';

export type WorkspaceTab = 'html' | 'css' | 'js';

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

interface RawCodeCandidate {
  language: string;
  title?: string;
  code: string;
  sourceLabel: string;
}

function isDirectoryTree(code: string, title?: string): boolean {
  const t = (title ?? '').toLowerCase();
  if (t.includes('arborescence') || t.includes('dossier de travail')) return true;
  return /[├└]──/.test(code) && !/<[a-z][\s\S]*>/i.test(code) && !/\{[\s\S]*:[\s\S]*\}/.test(code);
}

function classifyCodeCandidate(c: RawCodeCandidate): WorkspaceTab | null {
  const code = c.code.trim();
  if (!code || isDirectoryTree(code, c.title)) return null;

  const lang = c.language.toLowerCase();
  const title = (c.title ?? '').toLowerCase();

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

  if (
    lang.includes('js') ||
    lang.includes('javascript') ||
    lang.includes('ts') ||
    lang.includes('typescript') ||
    title.includes('.js') ||
    title.includes('.ts')
  ) {
    return 'js';
  }

  // Content heuristics if language tag is generic
  if (/<!doctype\s+html|<html|<body|<h[1-6]|<p>|<div|<section|<figure|<a\s+href=/i.test(code)) {
    return 'html';
  }
  if (/@layer\b|:root\b|[.#a-z0-9_-]+\s*\{[^}]*:[^}]*;/i.test(code)) {
    return 'css';
  }
  if (/\b(const|let|var|function|document\.|console\.log|addEventListener)\b/.test(code)) {
    return 'js';
  }

  return null;
}

function extractFencedBlocksFromMarkdown(markdown: string, sourceLabel: string): RawCodeCandidate[] {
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
        list.push(...extractFencedBlocksFromMarkdown(block.content, block.title || lesson.title));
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

  if (list.length === 0 && lesson.contentMarkdown && lesson.contentMarkdown.includes('```')) {
    list.push(...extractFencedBlocksFromMarkdown(lesson.contentMarkdown, lesson.title));
  }

  return list;
}

function findAtelierInLesson(lesson: Lesson): LiveCodingAtelierBlock | null {
  if (!lesson.contentBlocks) return null;
  for (const block of lesson.contentBlocks) {
    if (block.type === 'live_coding_atelier') return block;
  }
  return null;
}

export function getDefaultStarterCode(tab: WorkspaceTab, useTailwind: boolean): string {
  if (tab === 'html') {
    return useTailwind
      ? `<div class="p-6 max-w-md mx-auto bg-white rounded-2xl border border-stone-200 space-y-3">\n  <h2 class="text-lg font-bold text-stone-900">Mon atelier Tailwind</h2>\n  <p class="text-sm text-stone-600">Modifie ce HTML et teste tes classes utilitaires en direct.</p>\n  <button id="btn" class="px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold">Tester</button>\n</div>`
      : `<!DOCTYPE html>\n<html lang="fr">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>Atelier Learnity</title>\n</head>\n<body>\n  <main class="carte">\n    <h1>Mon atelier Live-Coding</h1>\n    <p>Écris ton code ici puis appuie sur Ctrl+S pour voir le rendu instantané.</p>\n    <button id="btn">Tester</button>\n  </main>\n</body>\n</html>`;
  }
  if (tab === 'css') {
    return useTailwind
      ? `/* Ajoute ici tes styles CSS personnalisés si besoin */`
      : `@layer base, components, utilities;\n\n@layer components {\n  .carte {\n    padding: 24px;\n    border-radius: 14px;\n    background: #ffffff;\n    border: 1px solid #e8e5de;\n    font-family: system-ui, sans-serif;\n  }\n\n  #btn {\n    margin-top: 12px;\n    padding: 10px 16px;\n    border-radius: 10px;\n    background: #ff5218;\n    color: white;\n    border: none;\n    font-weight: 700;\n    cursor: pointer;\n  }\n}`;
  }
  return `// Console interactive — tes console.log() s'affichent dans le terminal ci-dessous\nconst btn = document.getElementById('btn');\nif (btn) {\n  btn.addEventListener('click', () => {\n    console.log('Action exécutée avec succès.');\n  });\n}`;
}

/**
 * Extracts starter HTML, CSS, and JS files for the Live-Coding IDE from:
 * 1. The current lesson's code blocks / codeSnippet
 * 2. Sibling lessons in the same chapter (e.g., Theory lesson paired with an Atelier lesson)
 * 3. Previous chapters in the same course (so progressive projects like Carnets de Voyage carry forward)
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
    (ch) => ch.id === currentLesson.chapterId || ch.lessons.some((l) => l.id === currentLesson.id)
  );
  const currentChapter = currentChapterIndex >= 0 ? course.chapters[currentChapterIndex] : undefined;

  // Locate Live-Coding atelier in current lesson or sibling lessons of the same chapter
  let atelier = findAtelierInLesson(currentLesson);
  if (!atelier && currentChapter) {
    for (const sibling of currentChapter.lessons) {
      const found = findAtelierInLesson(sibling);
      if (found) {
        atelier = found;
        break;
      }
    }
  }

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

  // Pick initial tab based on atelier target file, then lesson language, then what was imported
  let initialTab: WorkspaceTab = 'html';
  const targetFile = (atelier?.fileTarget ?? '').toLowerCase();
  const lessonHint = `${currentLesson.codeLanguage ?? ''} ${currentLesson.title}`.toLowerCase();

  if (targetFile.includes('.css') || (lessonHint.includes('css') && !lessonHint.includes('html'))) {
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

  const projectFolder =
    course.slug
      .replace(/-\d{4}$/, '')
      .slice(0, 28) || 'learnity-workspace';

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
    projectFolder,
    atelier,
    hasCourseCode: Boolean(foundHtml || foundCss || foundJs),
  };
}

/**
 * Builds the live preview HTML document, gracefully handling both full <!DOCTYPE html>
 * documents imported from PDFs and body-only HTML fragments.
 */
export function buildLivePreviewDocument(params: {
  html: string;
  css: string;
  js: string;
  useTailwind: boolean;
  channelId: string;
}): string {
  const tailwindTag = params.useTailwind
    ? '<script src="https://cdn.tailwindcss.com"></script>'
    : '';
  const safeJs = params.js.replace(/<\/script>/gi, '<\\/script>');
  const runtimeBridge = `
  <script>
    (function() {
      var channel = ${JSON.stringify(params.channelId)};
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
    })();
  </script>
  <script>
    try {
      ${safeJs}
    } catch (err) {
      console.error(err && err.message ? err.message : String(err));
    }
  </script>`;

  const styleBlock = `
  ${tailwindTag}
  <style>
    body { margin: 20px; font-family: system-ui, -apple-system, sans-serif; background: #faf8f5; color: #141413; }
    ${params.css}
  </style>`;

  const trimmedHtml = params.html.trim();
  const isFullHtmlDoc = /<html[\s>]/i.test(trimmedHtml) && /<\/body>/i.test(trimmedHtml);

  if (isFullHtmlDoc) {
    // Strip external style.css <link> so our live CSS tab takes effect without 404s
    let doc = trimmedHtml.replace(
      /<link[^>]+rel=["']stylesheet["'][^>]*href=["'][^"']*style\.css["'][^>]*>/gi,
      ''
    );
    if (/<\/head>/i.test(doc)) {
      doc = doc.replace(/<\/head>/i, `${styleBlock}\n</head>`);
    } else {
      doc = `${styleBlock}\n${doc}`;
    }
    return doc.replace(/<\/body>/i, `${runtimeBridge}\n</body>`);
  }

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  ${styleBlock}
</head>
<body>
  ${params.html}
  ${runtimeBridge}
</body>
</html>`;
}
