# AI Real-Time Blog Studio Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a 2-column real-time AI Blog Authoring Studio in Learnity Admin with automated draft generation (from topic, Learnity course/chapter, or raw notes), word-by-word SSE streaming, `Tab` ghost-text autocomplete, per-section AI actions with 1-click snapshot restore, live `/blog/[slug]` preview, auto-computed reading time & SEO metadata, and debounced Convex draft autosave.

**Architecture:** Ephemeral low-latency AI streaming runs over a Next.js Route Handler (`POST /api/admin/ai-blog`) powered by `streamAiWithFailover` (Gemini `generateContentStream` with Groq SSE failover and `AbortSignal` propagation). Pure incremental stream parsing, ghost-text merging, reading-time computation, and accent palette mapping live in `lib/core/blog-ai-stream.ts`, while durable reactive draft autosave, slug deduplication, RBAC (`course:publish`), and SEO fields live in Convex (`convex/blog.ts`).

**Tech Stack:** Next.js 16 (App Router, Route Handlers, SSE `ReadableStream`), React 19, Convex 1.52 (`blogPosts` table), `@google/genai` 2.32 + Groq OpenAI-compatible SSE failover, Tailwind CSS 4, `node:test` + `convex-test`.

**Spec Reference:** `docs/superpowers/specs/2026-12-26-ai-realtime-blog-studio-design.md`

---

## File Structure Map

- **Create:** `lib/core/blog-ai-stream.ts` — Pure TypeScript types (`BlogAccentVariant`, `BlogSectionDraft`, `BlogSeoDraft`, `BlogDraftState`, `BlogAutomationStartConfig`, `BlogSectionAiAction`), shared constants (`BLOG_CATEGORIES`, `BLOG_ACCENT_STYLES`, `BLOG_STUDIO_AUTORUN_STORAGE_KEY`), `computeBlogReadTime`, `mergeGhostSuggestion`, `parseSectionCodeStream`, `parseSectionCalloutStream`, and `createArticleStreamParser`.
- **Create:** `lib/core/blog-ai-stream.test.ts` — Unit tests (`node:test`) covering incremental char-by-char and chunk-by-chunk article stream parsing, Markdown fence stripping, category normalization, SEO extraction, reading-time computation, and ghost-text merging.
- **Modify:** `lib/navigation/matcher.ts` — Allow `matchPrefixes` fallback when `item.matchTab` does not match the current pathname so `/admin/blog/studio` highlights the `Blog` sidebar link.
- **Modify:** `lib/navigation/admin-nav.ts` — Add `matchPrefixes: ['/admin/blog']` to the `blog` sidebar entry.
- **Modify:** `lib/navigation/matcher.test.ts` — Add assertions verifying `/admin/blog/studio` and `/admin/blog/studio/[postId]` activate the `blog` link and `content` group without breaking other `/admin/gestion` tabs.
- **Modify:** `convex/blog.ts` — Use explicit table names (`ctx.db.get('blogPosts', ...)`), add `getPostForAdmin`, add `seo` field support (`seoFieldsValidator`), support partial draft autosaves (`'Brouillon sans titre'` fallback + automatic slug deduplication when `status === 'draft'`), and enforce strict effective-document completeness when `status === 'published'`.
- **Create:** `lib/core/blog-convex.test.ts` — Integration tests (`convex-test` + `node:test`) covering RBAC on `getPostForAdmin`, draft autosave & slug collision deduplication, partial updates (`featured`), and strict publish validation.
- **Modify:** `lib/server/ai-gateway.ts` — Add `streamAiWithFailover` async generator supporting `abortSignal`, `maxOutputTokens`, Gemini `generateContentStream`, and Groq `stream: true` SSE failover.
- **Create:** `app/api/admin/ai-blog/route.ts` — Secure staff-only endpoint implementing `generate_article` (SSE), `section_assist` (SSE), `autocomplete` (SSE, quota-exempt micro-completion), and `generate_metadata` (JSON).
- **Modify:** `app/blog/[slug]/page.tsx` — Apply shared `BLOG_ACCENT_STYLES[post.accentVariant]`, render `post.iconText` consistently, and preserve paragraph breaks via `whitespace-pre-line` on `{sec.body}` to match the Studio live preview.
- **Create:** `components/admin/blog/BlogLivePreview.tsx` — Real-time right-column preview mirroring `app/blog/[slug]/page.tsx` plus a collapsible Google SERP SEO preview card.
- **Create:** `components/admin/blog/GhostTextarea.tsx` — Controlled textarea with transparent mirror overlay rendering gray ghost-text inline after cursor, 700 ms pause trigger, `AbortController` cancellation on keystroke/blur, `Tab` / mobile button accept, and `Escape` dismiss.
- **Create:** `components/admin/blog/BlogSectionCard.tsx` — Single section editor card (`heading`, `GhostTextarea` body, optional code & callout drawers, per-section AI action bar, inline custom AI prompt, *Stop* button, *Restaurer avant IA* rollback button, and move/delete controls).
- **Create:** `components/admin/blog/BlogAutomationModal.tsx` — Quick AI bootstrap modal supporting 3 sources (*Sujet libre*, *Formation / Chapitre Learnity*, *Notes brutes*), tone, section count (3–6), and code toggle.
- **Create:** `components/admin/blog/BlogAuthoringStudio.tsx` — 2-column Studio orchestrator handling SSE streaming consumption, section/article snapshots, debounced Convex autosave (paused while streaming), URL `replaceState` on first draft creation, metadata auto-fill, and responsive *Éditeur / Aperçu* tabs.
- **Create:** `app/admin/blog/studio/page.tsx` — New article Studio route reading optional `sessionStorage` `BLOG_STUDIO_AUTORUN_STORAGE_KEY` when `?autorun=1` is present.
- **Create:** `app/admin/blog/studio/[postId]/page.tsx` — Existing article / draft Studio route loading `postId`.
- **Modify:** `components/admin/BlogPanel.tsx` — Replace legacy modal editor with links to `/admin/blog/studio` and `/admin/blog/studio/[id]` plus an « Automatiser avec l'IA » button launching `BlogAutomationModal`.

---

## Chunk 1: Core Stream Parser, Navigation & Convex Blog Backend

### Task 1: Pure Stream Parser, Read-Time, Ghost Merger & Accent Styles

**Files:**
- Create: `lib/core/blog-ai-stream.ts`
- Test: `lib/core/blog-ai-stream.test.ts`

- [ ] **Step 1: Write the failing unit tests in `lib/core/blog-ai-stream.test.ts`**

```ts
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLOG_ACCENT_STYLES,
  computeBlogReadTime,
  createArticleStreamParser,
  mergeGhostSuggestion,
  normalizeBlogCategory,
  parseSectionCalloutStream,
  parseSectionCodeStream,
} from './blog-ai-stream.ts';

test('createArticleStreamParser parses tagged article stream across arbitrary small chunks', () => {
  const rawStream = [
    '@@TITLE: Comprendre useEffect en React 19\n',
    '@@CATEGORY: react\n',
    '@@ICON: ⚛\n',
    '@@EXCERPT: Découvre quand utiliser useEffect et surtout quand t’en passer.\n',
    '@@TAGS: React, Hooks, Performance\n',
    '@@SEO_TITLE: useEffect en React 19 : Guide Pratique | Learnity\n',
    '@@SEO_DESC: Apprends à maîtriser useEffect sans boucles infinies avec des exemples concrets.\n',
    '@@SEO_KEYWORDS: react 19, useeffect, hooks react\n',
    '@@SECTION: 1. Pourquoi useEffect est souvent mal utilisé\n',
    '@@BODY:\n',
    'Beaucoup de débutants utilisent useEffect pour dériver un état.\n\n',
    'Pourtant, un simple calcul pendant le rendu suffit.\n',
    '@@CODE: tsx\n',
    '```tsx\n',
    'function CartTotal({ items }: { items: number[] }) {\n',
    '  const total = items.reduce((sum, n) => sum + n, 0);\n',
    '  return <p>Total : "{total} FCFA"</p>;\n',
    '}\n',
    '```\n',
    '@@END_CODE\n',
    '@@CALLOUT: MÉTHODE LEARNITY\n',
    'Si une valeur dépend uniquement des props ou du state, calcule-la directement.\n',
    '@@END_CALLOUT\n',
    '@@SECTION: 2. Synchroniser avec un système externe\n',
    '@@BODY:\n',
    'Utilise un effet uniquement pour parler au réseau, au DOM ou à un timer.',
  ].join('');

  const parser = createArticleStreamParser();
  let snapshot = parser.getState();

  // Feed 7 characters at a time to split markers like @@SECTION and @@END_CODE mid-token
  for (let i = 0; i < rawStream.length; i += 7) {
    snapshot = parser.push(rawStream.slice(i, i + 7));
  }
  snapshot = parser.finish();

  assert.equal(snapshot.title, 'Comprendre useEffect en React 19');
  assert.equal(snapshot.category, 'React');
  assert.equal(snapshot.iconText, '⚛');
  assert.equal(
    snapshot.excerpt,
    'Découvre quand utiliser useEffect et surtout quand t’en passer.'
  );
  assert.deepEqual(snapshot.tags, ['React', 'Hooks', 'Performance']);
  assert.equal(
    snapshot.seo.metaTitle,
    'useEffect en React 19 : Guide Pratique | Learnity'
  );
  assert.equal(
    snapshot.seo.metaDescription,
    'Apprends à maîtriser useEffect sans boucles infinies avec des exemples concrets.'
  );
  assert.deepEqual(snapshot.seo.keywords, ['react 19', 'useeffect', 'hooks react']);

  assert.equal(snapshot.sections.length, 2);
  assert.equal(
    snapshot.sections[0].heading,
    '1. Pourquoi useEffect est souvent mal utilisé'
  );
  assert.match(snapshot.sections[0].body, /Beaucoup de débutants/);
  assert.match(snapshot.sections[0].body, /un simple calcul pendant le rendu suffit\./);
  assert.equal(snapshot.sections[0].codeLanguage, 'TSX');
  assert.ok(!snapshot.sections[0].code?.includes('```'));
  assert.match(snapshot.sections[0].code ?? '', /Total : "\{total\} FCFA"/);
  assert.equal(snapshot.sections[0].calloutTitle, 'MÉTHODE LEARNITY');
  assert.match(
    snapshot.sections[0].calloutBody ?? '',
    /calcule-la directement/
  );
  assert.equal(
    snapshot.sections[1].heading,
    '2. Synchroniser avec un système externe'
  );
  assert.match(snapshot.sections[1].body, /système externe|timer/);
});

test('createArticleStreamParser preserves partial body text when interrupted mid-stream', () => {
  const parser = createArticleStreamParser();
  parser.push('@@TITLE: Brouillon interrompu\n@@SECTION: Introduction\n@@BODY:\nDébut de la phrase en direct');
  const partial = parser.getState();

  assert.equal(partial.title, 'Brouillon interrompu');
  assert.equal(partial.sections.length, 1);
  assert.equal(partial.sections[0].heading, 'Introduction');
  assert.equal(partial.sections[0].body, 'Début de la phrase en direct');
});

test('parseSectionCodeStream and parseSectionCalloutStream strip markdown fences and headers live', () => {
  const codeParsed = parseSectionCodeStream(
    '@@LANG: typescript\n```typescript\nconst x: number = 42;\n```'
  );
  assert.equal(codeParsed.codeLanguage, 'TYPESCRIPT');
  assert.equal(codeParsed.code, 'const x: number = 42;');

  const calloutParsed = parseSectionCalloutStream(
    '@@TITLE: ASTUCE PRO\nToujours typer les retours des fonctions publiques.'
  );
  assert.equal(calloutParsed.calloutTitle, 'ASTUCE PRO');
  assert.equal(
    calloutParsed.calloutBody,
    'Toujours typer les retours des fonctions publiques.'
  );
});

test('computeBlogReadTime scales deterministically with words and code blocks', () => {
  assert.equal(computeBlogReadTime([{ body: 'Court texte.' }]), 'Lecture 1 min');

  const fourHundredWords = Array.from({ length: 420 }, () => 'mot').join(' ');
  assert.equal(
    computeBlogReadTime([
      { body: fourHundredWords, code: 'const a = 1;\nconst b = 2;\nconst c = 3;' },
    ]),
    'Lecture 3 min'
  );
});

test('mergeGhostSuggestion handles spacing and overlapping trailing word cleanly', () => {
  assert.equal(
    mergeGhostSuggestion('React permet de construire', 'des interfaces réactives.'),
    'React permet de construire des interfaces réactives.'
  );
  assert.equal(
    mergeGhostSuggestion('React permet de construire ', 'des interfaces.'),
    'React permet de construire des interfaces.'
  );
  assert.equal(
    mergeGhostSuggestion('Les composants sont', 'sont réutilisables partout.'),
    'Les composants sont réutilisables partout.'
  );
  assert.equal(
    mergeGhostSuggestion('Bonjour', ', comment ça va ?'),
    'Bonjour, comment ça va ?'
  );
});

test('normalizeBlogCategory and BLOG_ACCENT_STYLES cover all supported variants', () => {
  assert.equal(normalizeBlogCategory('javascript'), 'JavaScript');
  assert.equal(normalizeBlogCategory('Inconnu'), 'Tutoriels');
  assert.equal(Object.keys(BLOG_ACCENT_STYLES).length, 5);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test lib/core/blog-ai-stream.test.ts`  
Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `./blog-ai-stream.ts`.

- [ ] **Step 3: Write the complete implementation in `lib/core/blog-ai-stream.ts`**

```ts
export type BlogAccentVariant = 'orange' | 'yellow' | 'cream' | 'dark' | 'peach';

export const BLOG_CATEGORIES = [
  'Tutoriels',
  'JavaScript',
  'React',
  'Mobile',
  'IA',
  'Carrière',
] as const;

export type BlogCategory = (typeof BLOG_CATEGORIES)[number];

export const BLOG_STUDIO_AUTORUN_STORAGE_KEY = 'learnity:blog-studio-autorun';

export const BLOG_ACCENT_STYLES: Record<
  BlogAccentVariant,
  {
    label: string;
    coverBg: string;
    iconColor: string;
    stripeBg: string;
    swatchBg: string;
  }
> = {
  orange: {
    label: 'Orange',
    coverBg: 'bg-[#FF5218]',
    iconColor: 'text-[#141413]',
    stripeBg: 'bg-[#FCE068]',
    swatchBg: '#FF5218',
  },
  yellow: {
    label: 'Jaune',
    coverBg: 'bg-[#FCE068]',
    iconColor: 'text-[#141413]',
    stripeBg: 'bg-[#FF5218]',
    swatchBg: '#FCE068',
  },
  cream: {
    label: 'Crème',
    coverBg: 'bg-[#EFECE5]',
    iconColor: 'text-[#141413]',
    stripeBg: 'bg-[#FF5218]',
    swatchBg: '#EFECE5',
  },
  dark: {
    label: 'Noir',
    coverBg: 'bg-[#141413]',
    iconColor: 'text-[#FAF8F5]',
    stripeBg: 'bg-[#FF5218]',
    swatchBg: '#141413',
  },
  peach: {
    label: 'Pêche',
    coverBg: 'bg-[#FFD8C7]',
    iconColor: 'text-[#141413]',
    stripeBg: 'bg-[#FF5218]',
    swatchBg: '#FFD8C7',
  },
};

export interface BlogSectionDraft {
  heading?: string;
  body: string;
  codeLanguage?: string;
  code?: string;
  calloutTitle?: string;
  calloutBody?: string;
}

export interface BlogSeoDraft {
  metaTitle: string;
  metaDescription: string;
  keywords: string[];
}

export interface BlogDraftState {
  title: string;
  slug: string;
  category: string;
  excerpt: string;
  readTime: string;
  accentVariant: BlogAccentVariant;
  iconText: string;
  associatedCourseSlug: string;
  tags: string[];
  featured: boolean;
  status: 'draft' | 'published';
  sections: BlogSectionDraft[];
  seo: BlogSeoDraft;
}

export type BlogAutomationSourceType = 'topic' | 'course' | 'notes';
export type BlogAutomationTone = 'pedagogique' | 'pratique' | 'carriere';

export interface BlogAutomationStartConfig {
  sourceType: BlogAutomationSourceType;
  prompt: string;
  courseId?: string;
  courseSlug?: string;
  chapterId?: string;
  sectionCount: number;
  includeCode: boolean;
  tone: BlogAutomationTone;
}

export type BlogSectionAiAction =
  | 'continue'
  | 'expand'
  | 'rewrite'
  | 'add_code'
  | 'add_callout'
  | 'custom';

export function normalizeBlogCategory(raw: string): BlogCategory {
  const cleaned = raw.trim().toLowerCase();
  for (const cat of BLOG_CATEGORIES) {
    if (cat.toLowerCase() === cleaned) return cat;
  }
  if (cleaned.includes('react') || cleaned.includes('next')) return 'React';
  if (cleaned.includes('js') || cleaned.includes('javascript') || cleaned.includes('typescript')) {
    return 'JavaScript';
  }
  if (cleaned.includes('ia') || cleaned.includes('ai')) return 'IA';
  if (cleaned.includes('mobile') || cleaned.includes('flutter') || cleaned.includes('native')) {
    return 'Mobile';
  }
  if (cleaned.includes('carri') || cleaned.includes('emploi') || cleaned.includes('freelance')) {
    return 'Carrière';
  }
  return 'Tutoriels';
}

export function stripMarkdownCodeFences(raw: string): string {
  let cleaned = raw.trim();
  cleaned = cleaned.replace(/^```[a-zA-Z0-9_-]*\s*\n?/, '');
  cleaned = cleaned.replace(/\n?```\s*$/, '');
  return cleaned;
}

export function computeBlogReadTime(
  sections: Array<Pick<BlogSectionDraft, 'heading' | 'body' | 'code' | 'calloutBody'>>
): string {
  let wordCount = 0;
  let codeLines = 0;

  for (const sec of sections) {
    const text = [sec.heading, sec.body, sec.calloutBody].filter(Boolean).join(' ');
    const words = text
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    wordCount += words.length;
    if (sec.code?.trim()) {
      codeLines += sec.code.trim().split('\n').length;
    }
  }

  // ~200 words/min for French technical prose + ~15 lines of code per minute equivalent
  const minutes = Math.max(1, Math.round(wordCount / 200 + codeLines / 15));
  return `Lecture ${minutes} min`;
}

export function mergeGhostSuggestion(currentText: string, rawSuggestion: string): string {
  const suggestion = rawSuggestion.replace(/^[\r\n]+/, '').trimEnd();
  if (!suggestion.trim()) return currentText;

  const trimmedSuggestion = suggestion.trimStart();

  // Remove accidental single-word overlap (e.g. text ends with "sont" and suggestion starts with "sont ")
  const trailingWordMatch = currentText.match(/([\p{L}\p{N}_'-]+)\s*$/u);
  let deduplicated = trimmedSuggestion;
  if (trailingWordMatch) {
    const lastWord = trailingWordMatch[1];
    const escaped = lastWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const overlapRegex = new RegExp(`^${escaped}(?=\\s|[.,;:!?])\\s*`, 'iu');
    if (overlapRegex.test(deduplicated)) {
      deduplicated = deduplicated.replace(overlapRegex, '');
    }
  }

  if (!deduplicated) return currentText;

  const startsWithPunctuation = /^[,.;:!?)]/.test(deduplicated);
  const endsWithWhitespace = /\s$/.test(currentText) || currentText.length === 0;

  if (startsWithPunctuation) {
    return `${currentText.replace(/[ \t]+$/, '')}${deduplicated}`;
  }

  return endsWithWhitespace
    ? `${currentText}${deduplicated}`
    : `${currentText} ${deduplicated}`;
}

export function parseSectionCodeStream(raw: string): {
  codeLanguage: string;
  code: string;
} {
  const normalized = raw.replace(/\r\n/g, '\n');
  const langMatch = normalized.match(/^\s*@@LANG:\s*([^\n]*)\n?([\s\S]*)$/i);
  if (langMatch) {
    const lang = (langMatch[1].trim() || 'JAVASCRIPT').toUpperCase();
    return {
      codeLanguage: lang,
      code: stripMarkdownCodeFences(langMatch[2]),
    };
  }
  return {
    codeLanguage: 'JAVASCRIPT',
    code: stripMarkdownCodeFences(normalized),
  };
}

export function parseSectionCalloutStream(raw: string): {
  calloutTitle: string;
  calloutBody: string;
} {
  const normalized = raw.replace(/\r\n/g, '\n');
  const titleMatch = normalized.match(/^\s*@@TITLE:\s*([^\n]*)\n?([\s\S]*)$/i);
  if (titleMatch) {
    return {
      calloutTitle: titleMatch[1].trim() || 'MÉTHODE',
      calloutBody: titleMatch[2].trim(),
    };
  }
  return {
    calloutTitle: 'MÉTHODE',
    calloutBody: normalized.trim(),
  };
}

export interface ParsedArticleStreamSnapshot {
  title: string;
  category: string;
  iconText: string;
  excerpt: string;
  tags: string[];
  seo: BlogSeoDraft;
  sections: BlogSectionDraft[];
  readTime: string;
}

function parseTaggedArticleText(
  fullText: string,
  isFinal: boolean
): ParsedArticleStreamSnapshot {
  const normalized = fullText.replace(/\r\n/g, '\n');
  // When streaming, avoid rendering an incomplete trailing "@@..." marker line fragment
  let safeText = normalized;
  if (!isFinal) {
    const lastNewline = normalized.lastIndexOf('\n');
    const tail = lastNewline === -1 ? normalized : normalized.slice(lastNewline + 1);
    if (/^\s*@@[A-Z_]*$/i.test(tail) || (/^\s*@@[A-Z_]+:/i.test(tail) && !tail.includes(' '))) {
      safeText = lastNewline === -1 ? '' : normalized.slice(0, lastNewline);
    }
  }

  const lines = safeText.split('\n');

  let title = '';
  let category = 'Tutoriels';
  let iconText = '</>';
  let excerpt = '';
  let tags: string[] = [];
  let metaTitle = '';
  let metaDescription = '';
  let keywords: string[] = [];
  const sections: BlogSectionDraft[] = [];

  type BlockMode = 'none' | 'body' | 'code' | 'callout';
  let mode: BlockMode = 'none';

  const ensureSection = (): BlogSectionDraft => {
    if (sections.length === 0) {
      sections.push({ heading: '', body: '' });
    }
    return sections[sections.length - 1];
  };

  for (const line of lines) {
    const tagMatch = line.match(/^\s*@@([A-Z_]+)(?::\s*(.*))?$/i);
    if (tagMatch) {
      const tag = tagMatch[1].toUpperCase();
      const rest = (tagMatch[2] ?? '').trim();

      switch (tag) {
        case 'TITLE':
          title = rest;
          mode = 'none';
          continue;
        case 'CATEGORY':
          if (rest) category = normalizeBlogCategory(rest);
          mode = 'none';
          continue;
        case 'ICON':
          if (rest) iconText = rest.slice(0, 8);
          mode = 'none';
          continue;
        case 'EXCERPT':
          excerpt = rest;
          mode = 'none';
          continue;
        case 'TAGS':
          tags = rest
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean);
          mode = 'none';
          continue;
        case 'SEO_TITLE':
          metaTitle = rest;
          mode = 'none';
          continue;
        case 'SEO_DESC':
          metaDescription = rest;
          mode = 'none';
          continue;
        case 'SEO_KEYWORDS':
          keywords = rest
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean);
          mode = 'none';
          continue;
        case 'SECTION':
          sections.push({ heading: rest, body: '' });
          mode = 'body';
          continue;
        case 'BODY': {
          const sec = ensureSection();
          if (rest) {
            sec.body = sec.body ? `${sec.body}\n${rest}` : rest;
          }
          mode = 'body';
          continue;
        }
        case 'CODE': {
          const sec = ensureSection();
          sec.codeLanguage = (rest || 'JAVASCRIPT').toUpperCase();
          sec.code = sec.code ?? '';
          mode = 'code';
          continue;
        }
        case 'END_CODE': {
          const sec = ensureSection();
          if (sec.code) {
            sec.code = stripMarkdownCodeFences(sec.code);
          }
          mode = 'body';
          continue;
        }
        case 'CALLOUT': {
          const sec = ensureSection();
          sec.calloutTitle = rest || 'MÉTHODE LEARNITY';
          sec.calloutBody = sec.calloutBody ?? '';
          mode = 'callout';
          continue;
        }
        case 'END_CALLOUT': {
          const sec = ensureSection();
          if (sec.calloutBody) {
            sec.calloutBody = sec.calloutBody.trim();
          }
          mode = 'body';
          continue;
        }
        default:
          break;
      }
    }

    if (mode === 'body' && sections.length > 0) {
      const sec = sections[sections.length - 1];
      sec.body = sec.body.length === 0 ? line : `${sec.body}\n${line}`;
    } else if (mode === 'code' && sections.length > 0) {
      const sec = sections[sections.length - 1];
      sec.code = sec.code ? `${sec.code}\n${line}` : line;
    } else if (mode === 'callout' && sections.length > 0) {
      const sec = sections[sections.length - 1];
      sec.calloutBody = sec.calloutBody ? `${sec.calloutBody}\n${line}` : line;
    }
  }

  for (const sec of sections) {
    sec.body = sec.body.replace(/^\n+/, '').trimEnd();
    if (sec.code !== undefined) {
      sec.code = stripMarkdownCodeFences(sec.code);
    }
    if (sec.calloutBody !== undefined) {
      sec.calloutBody = sec.calloutBody.replace(/^\n+/, '').trimEnd();
    }
  }

  return {
    title,
    category,
    iconText,
    excerpt,
    tags,
    seo: {
      metaTitle,
      metaDescription,
      keywords,
    },
    sections,
    readTime: computeBlogReadTime(sections),
  };
}

export function createArticleStreamParser() {
  let buffer = '';
  let latest: ParsedArticleStreamSnapshot = parseTaggedArticleText('', false);

  return {
    push(chunk: string): ParsedArticleStreamSnapshot {
      buffer += chunk;
      latest = parseTaggedArticleText(buffer, false);
      return latest;
    },
    finish(): ParsedArticleStreamSnapshot {
      latest = parseTaggedArticleText(buffer, true);
      return latest;
    },
    getState(): ParsedArticleStreamSnapshot {
      return latest;
    },
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test lib/core/blog-ai-stream.test.ts`  
Expected: PASS (6/6 tests passing).

---

### Task 2: Sidebar Navigation Matcher Support for `/admin/blog/studio`

**Files:**
- Modify: `lib/navigation/matcher.ts:12-31`
- Modify: `lib/navigation/admin-nav.ts:81-89`
- Test: `lib/navigation/matcher.test.ts`

- [ ] **Step 1: Add failing test assertions in `lib/navigation/matcher.test.ts`**

Append the following assertions inside `test('LEARNER_NAV_ENTRIES and ADMIN_NAV_ENTRIES cover all expected routes', ...)` in `lib/navigation/matcher.test.ts`:

```ts
  assert.equal(findActiveGroupId(ADMIN_NAV_ENTRIES, '/admin/blog/studio'), 'content');
  assert.equal(findActiveGroupId(ADMIN_NAV_ENTRIES, '/admin/blog/studio/post_123'), 'content');

  const contentGroup = ADMIN_NAV_ENTRIES.find((e) => e.id === 'content');
  assert.ok(contentGroup && contentGroup.kind === 'group');
  const blogItem = contentGroup.items.find((i) => i.id === 'blog');
  const quizItem = contentGroup.items.find((i) => i.id === 'quiz');
  assert.ok(blogItem && quizItem);
  assert.equal(isSidebarLinkActive(blogItem, '/admin/blog/studio'), true);
  assert.equal(isSidebarLinkActive(blogItem, '/admin/gestion', 'quiz'), false);
  assert.equal(isSidebarLinkActive(quizItem, '/admin/blog/studio'), false);
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test lib/navigation/matcher.test.ts`  
Expected: FAIL (`findActiveGroupId(ADMIN_NAV_ENTRIES, '/admin/blog/studio')` returns `null` instead of `'content'`).

- [ ] **Step 3: Update `lib/navigation/matcher.ts` and `lib/navigation/admin-nav.ts`**

In `lib/navigation/matcher.ts`, update `isSidebarLinkActive`:

```ts
export function isSidebarLinkActive(
  item: SidebarLinkItem,
  pathname: string,
  activeTab?: string
): boolean {
  if (item.matchTab) {
    const basePath = item.href.split('?')[0];
    if (matchesPrefix(pathname, basePath) && activeTab === item.matchTab) {
      return true;
    }
    if (item.matchPrefixes && item.matchPrefixes.length > 0) {
      return item.matchPrefixes.some((prefix) => matchesPrefix(pathname, prefix));
    }
    return false;
  }

  if (item.matchPrefixes && item.matchPrefixes.length > 0) {
    return item.matchPrefixes.some((prefix) => matchesPrefix(pathname, prefix));
  }

  const baseHref = item.href.split('?')[0];
  if (item.exact) {
    return pathname === baseHref;
  }

  return matchesPrefix(pathname, baseHref);
}
```

In `lib/navigation/admin-nav.ts`, add `matchPrefixes: ['/admin/blog']` to the `blog` item:

```ts
      {
        kind: 'link',
        id: 'blog',
        href: '/admin/gestion?tab=blog',
        label: 'Blog',
        icon: Newspaper,
        matchTab: 'blog',
        matchPrefixes: ['/admin/blog'],
      },
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test lib/navigation/matcher.test.ts`  
Expected: PASS (4/4 tests passing).

---

### Task 3: Convex Blog Draft Autosave, SEO Support, Slug Deduplication & `getPostForAdmin`

**Files:**
- Modify: `convex/blog.ts`
- Create: `lib/core/blog-convex.test.ts`

- [ ] **Step 1: Write failing Convex integration tests in `lib/core/blog-convex.test.ts`**

```ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { convexTest } from 'convex-test';
import schema from '../../convex/schema';
import { api, components } from '../../convex/_generated/api';
import betterAuthSchema from '../../node_modules/@convex-dev/better-auth/dist/component/schema.js';

const rootModules: Record<string, () => Promise<unknown>> = {
  '../../convex/_generated/api.js': () => import('../../convex/_generated/api.js'),
  '../../convex/_generated/server.js': () => import('../../convex/_generated/server.js'),
  '../../convex/blog.ts': () => import('../../convex/blog'),
  '../../convex/users.ts': () => import('../../convex/users'),
};

const betterAuthModules: Record<string, () => Promise<unknown>> = {
  '../../node_modules/@convex-dev/better-auth/dist/component/_generated/api.js': () =>
    import('../../node_modules/@convex-dev/better-auth/dist/component/_generated/api.js'),
  '../../node_modules/@convex-dev/better-auth/dist/component/_generated/server.js': () =>
    import('../../node_modules/@convex-dev/better-auth/dist/component/_generated/server.js'),
  '../../node_modules/@convex-dev/better-auth/dist/component/adapter.js': () =>
    import('../../node_modules/@convex-dev/better-auth/dist/component/adapter.js'),
  '../../node_modules/@convex-dev/better-auth/dist/component/schema.js': () =>
    import('../../node_modules/@convex-dev/better-auth/dist/component/schema.js'),
};

function createTestBackend() {
  const t = convexTest(schema, rootModules);
  t.registerComponent('betterAuth', betterAuthSchema, betterAuthModules);
  return t;
}

async function seedUser(
  t: ReturnType<typeof createTestBackend>,
  params: { email: string; name: string; roleName: 'Student' | 'Instructor' | 'Admin' }
) {
  const now = Date.now();
  const baUser = await t.mutation(components.betterAuth.adapter.create, {
    input: {
      model: 'user',
      data: {
        name: params.name,
        email: params.email,
        emailVerified: true,
        createdAt: now,
        updatedAt: now,
      },
    },
  });
  const baSession = await t.mutation(components.betterAuth.adapter.create, {
    input: {
      model: 'session',
      data: {
        userId: String(baUser._id),
        token: `tok_${params.email}`,
        expiresAt: now + 86_400_000,
        createdAt: now,
        updatedAt: now,
      },
    },
  });
  await t.run(async (ctx) => {
    await ctx.db.insert('users', {
      authUserId: String(baUser._id),
      email: params.email,
      name: params.name,
      initials: 'LN',
      avatarColor: '#141413',
      roleName: params.roleName,
      emailVerified: true,
      goal: 'Écrire des tutoriels',
      level: 'Intermédiaire',
      technologies: ['React'],
      academic: {
        isStudent: false,
        university: '',
        filiere: '',
        level: 'L1',
        semester: 'S1',
      },
      streakDays: 1,
      notifications: {
        emailReminders: true,
        liveSessionAlerts: true,
        weeklyTip: false,
        questionReplies: true,
      },
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
  });

  return t.withIdentity({
    subject: String(baUser._id),
    sessionId: String(baSession._id),
    email: params.email,
    name: params.name,
  });
}

test('Convex blog: supports partial draft autosave, SEO, slug deduplication, RBAC, and strict publish check', async () => {
  const t = createTestBackend();
  const admin = await seedUser(t, {
    email: 'admin@learnity.sn',
    name: 'Admin Éditorial',
    roleName: 'Admin',
  });
  const student = await seedUser(t, {
    email: 'student@learnity.sn',
    name: 'Apprenant',
    roleName: 'Student',
  });

  // 1. Autosave minimal draft (empty title/excerpt/sections) succeeds and falls back to 'Brouillon sans titre'
  const draft1 = await admin.mutation(api.blog.createPost, {
    title: '   ',
    category: 'React',
    excerpt: '',
    readTime: 'Lecture 1 min',
    accentVariant: 'orange',
    iconText: '⚛',
    tags: ['React'],
    sections: [],
    status: 'draft',
    seo: {
      metaTitle: ' Guide React 19 ',
      metaDescription: ' Apprendre React pas à pas ',
      keywords: ['react', '  ', 'hooks'],
    },
  });
  assert.ok(draft1);
  assert.equal(draft1.title, 'Brouillon sans titre');
  assert.equal(draft1.status, 'draft');
  assert.equal(draft1.seo?.metaTitle, 'Guide React 19');
  assert.deepEqual(draft1.seo?.keywords, ['react', 'hooks']);

  // 2. Second untitled draft deduplicates slug automatically instead of throwing CONFLICT
  const draft2 = await admin.mutation(api.blog.createPost, {
    title: '',
    category: 'React',
    excerpt: '',
    readTime: 'Lecture 1 min',
    accentVariant: 'yellow',
    iconText: '</>',
    tags: [],
    sections: [],
    status: 'draft',
  });
  assert.ok(draft2);
  assert.notEqual(draft2.slug, draft1.slug);

  // 3. getPostForAdmin returns draft to staff, rejects student, while public getPostBySlug hides draft
  const fetchedAdmin = await admin.query(api.blog.getPostForAdmin, { postId: draft1._id });
  assert.equal(fetchedAdmin?._id, draft1._id);
  const fetchedPublic = await student.query(api.blog.getPostBySlug, { slug: draft1.slug });
  assert.equal(fetchedPublic, null);
  await assert.rejects(() =>
    student.query(api.blog.getPostForAdmin, { postId: draft1._id })
  );

  // 4. Partial mutation (e.g. toggling featured from BlogPanel) works without passing title/sections
  const featuredDraft = await admin.mutation(api.blog.updatePost, {
    postId: draft1._id,
    featured: true,
  });
  assert.equal(featuredDraft?.featured, true);

  // 5. Publishing incomplete draft fails via togglePublishStatus and updatePost
  await assert.rejects(() =>
    admin.mutation(api.blog.togglePublishStatus, {
      postId: draft1._id,
      status: 'published',
    })
  );

  // 6. Completing fields and publishing succeeds
  const published = await admin.mutation(api.blog.updatePost, {
    postId: draft1._id,
    title: 'Maîtriser React 19 sur Learnity',
    slug: 'maitriser-react-19',
    excerpt: 'Tout comprendre aux nouveautés de React 19 avec des exemples concrets.',
    sections: [
      {
        heading: 'Introduction',
        body: 'React 19 simplifie la gestion des formulaires et des transitions.',
      },
    ],
    status: 'published',
  });
  assert.equal(published?.status, 'published');
  assert.equal(published?.slug, 'maitriser-react-19');

  const nowPublic = await student.query(api.blog.getPostBySlug, {
    slug: 'maitriser-react-19',
  });
  assert.equal(nowPublic?.title, 'Maîtriser React 19 sur Learnity');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --import jiti/register --test lib/core/blog-convex.test.ts`  
Expected: FAIL (`seo` extra property / `getPostForAdmin` missing / validation error on empty draft title).

- [ ] **Step 3: Implement `getPostForAdmin`, `seo`, draft tolerance, and merged publish validation in `convex/blog.ts`**

Replace `convex/blog.ts` with:

```ts
import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { seoFieldsValidator } from './schema';
import { throwAppError } from './lib/errors';
import { requirePermission } from './lib/rbac';

const accentVariantValidator = v.union(
  v.literal('orange'),
  v.literal('yellow'),
  v.literal('cream'),
  v.literal('dark'),
  v.literal('peach')
);

const sectionValidator = v.object({
  heading: v.optional(v.string()),
  body: v.string(),
  codeLanguage: v.optional(v.string()),
  code: v.optional(v.string()),
  calloutTitle: v.optional(v.string()),
  calloutBody: v.optional(v.string()),
});

const statusValidator = v.union(v.literal('published'), v.literal('draft'));

const UNTITLED_DRAFT_FALLBACK = 'Brouillon sans titre';

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

function cleanSeoInput(seo: {
  metaTitle?: string;
  metaDescription?: string;
  ogImageUrl?: string;
  canonicalUrl?: string;
  noIndex?: boolean;
  keywords?: string[];
} | undefined) {
  if (!seo) return undefined;
  const metaTitle = seo.metaTitle?.trim() || undefined;
  const metaDescription = seo.metaDescription?.trim() || undefined;
  const ogImageUrl = seo.ogImageUrl?.trim() || undefined;
  const canonicalUrl = seo.canonicalUrl?.trim() || undefined;
  const keywords = seo.keywords
    ?.map((k) => k.trim())
    .filter(Boolean);
  return {
    ...(metaTitle ? { metaTitle } : {}),
    ...(metaDescription ? { metaDescription } : {}),
    ...(ogImageUrl ? { ogImageUrl } : {}),
    ...(canonicalUrl ? { canonicalUrl } : {}),
    ...(seo.noIndex !== undefined ? { noIndex: seo.noIndex } : {}),
    ...(keywords && keywords.length > 0 ? { keywords } : {}),
  };
}

function cleanSections(
  sections: Array<{
    heading?: string;
    body: string;
    codeLanguage?: string;
    code?: string;
    calloutTitle?: string;
    calloutBody?: string;
  }>,
  status: 'draft' | 'published'
) {
  return sections
    .map((s) => ({
      ...(s.heading?.trim() ? { heading: s.heading.trim() } : {}),
      body: s.body.trim(),
      ...(s.code?.trim()
        ? {
            code: s.code,
            codeLanguage: s.codeLanguage?.trim() || 'JAVASCRIPT',
          }
        : {}),
      ...(s.calloutBody?.trim()
        ? {
            calloutTitle: s.calloutTitle?.trim() || 'MÉTHODE',
            calloutBody: s.calloutBody.trim(),
          }
        : {}),
    }))
    .filter((s) =>
      status === 'published'
        ? s.body.length > 0
        : Boolean(
            s.body.length > 0 ||
              s.heading ||
              s.code ||
              s.calloutBody
          )
    );
}

function assertPublishablePost(doc: {
  title: string;
  category: string;
  excerpt: string;
  sections: Array<{ body: string }>;
}) {
  const title = doc.title.trim();
  const category = doc.category.trim();
  const excerpt = doc.excerpt.trim();
  const hasValidSection = doc.sections.some((s) => s.body.trim().length > 0);

  if (
    !title ||
    (title === UNTITLED_DRAFT_FALLBACK && !excerpt) ||
    !category ||
    !excerpt ||
    !hasValidSection
  ) {
    throwAppError(
      'VALIDATION_ERROR',
      'Pour publier cet article, renseignez un titre, une catégorie, un résumé et au moins une section rédigée.'
    );
  }
}

export const listPublishedPosts = query({
  args: {
    category: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const rows =
      args.category && args.category !== 'Tous'
        ? await ctx.db
            .query('blogPosts')
            .withIndex('by_category', (q) => q.eq('category', args.category!))
            .collect()
        : await ctx.db
            .query('blogPosts')
            .withIndex('by_status', (q) => q.eq('status', 'published'))
            .collect();

    return rows
      .filter((p) => p.status === 'published')
      .sort(
        (a, b) =>
          (b.featured ? 1 : 0) - (a.featured ? 1 : 0) ||
          b.createdAt - a.createdAt
      );
  },
});

export const getPostBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    const post = await ctx.db
      .query('blogPosts')
      .withIndex('by_slug', (q) => q.eq('slug', args.slug))
      .unique();
    if (!post || post.status !== 'published') return null;
    return post;
  },
});

export const getPostForAdmin = query({
  args: { postId: v.id('blogPosts') },
  handler: async (ctx, args) => {
    await requirePermission(
      ctx,
      'course:publish',
      'Accès réservé à l’équipe éditoriale et aux administrateurs.'
    );
    return await ctx.db.get('blogPosts', args.postId);
  },
});

export const listAllPosts = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(
      ctx,
      'course:publish',
      'Accès réservé à l’équipe éditoriale et aux administrateurs.'
    );
    const rows = await ctx.db.query('blogPosts').order('desc').take(200);
    return rows.sort(
      (a, b) =>
        (b.featured ? 1 : 0) - (a.featured ? 1 : 0) ||
        b.createdAt - a.createdAt
    );
  },
});

export const createPost = mutation({
  args: {
    title: v.string(),
    slug: v.optional(v.string()),
    category: v.string(),
    excerpt: v.string(),
    readTime: v.string(),
    publishedAt: v.optional(v.string()),
    featured: v.optional(v.boolean()),
    accentVariant: accentVariantValidator,
    iconText: v.string(),
    associatedCourseSlug: v.optional(v.string()),
    tags: v.array(v.string()),
    sections: v.array(sectionValidator),
    status: statusValidator,
    seo: v.optional(seoFieldsValidator),
  },
  handler: async (ctx, args) => {
    const auth = await requirePermission(
      ctx,
      'course:publish',
      'Accès réservé à l’équipe éditoriale et aux administrateurs.'
    );

    const now = Date.now();
    const isDraft = args.status === 'draft';
    const title = args.title.trim() || (isDraft ? UNTITLED_DRAFT_FALLBACK : '');
    const category = args.category.trim() || (isDraft ? 'Tutoriels' : '');
    const excerpt = args.excerpt.trim();
    const cleanedSections = cleanSections(args.sections, args.status);

    if (!isDraft) {
      assertPublishablePost({
        title,
        category,
        excerpt,
        sections: cleanedSections,
      });
    }

    let finalSlug = slugify(args.slug?.trim() || title);
    if (!finalSlug) {
      if (isDraft) {
        finalSlug = `brouillon-${now.toString(36)}`;
      } else {
        throwAppError('VALIDATION_ERROR', 'Le slug de l’article est invalide.');
      }
    }

    const existing = await ctx.db
      .query('blogPosts')
      .withIndex('by_slug', (q) => q.eq('slug', finalSlug))
      .unique();

    if (existing) {
      if (isDraft) {
        let attempt = 0;
        let candidate = `${finalSlug.slice(0, 110)}-${now.toString(36).slice(-4)}`;
        while (
          await ctx.db
            .query('blogPosts')
            .withIndex('by_slug', (q) => q.eq('slug', candidate))
            .unique()
        ) {
          attempt += 1;
          candidate = `${finalSlug.slice(0, 108)}-${now.toString(36).slice(-4)}${attempt}`;
        }
        finalSlug = candidate;
      } else {
        throwAppError(
          'CONFLICT',
          `Un article avec le slug « ${finalSlug} » existe déjà.`
        );
      }
    }

    const publishedAt =
      args.publishedAt?.trim() ||
      new Date(now).toLocaleDateString('fr-FR', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });

    const cleanedSeo = cleanSeoInput(args.seo);

    const postId = await ctx.db.insert('blogPosts', {
      slug: finalSlug,
      title,
      category,
      excerpt,
      readTime: args.readTime.trim() || 'Lecture 5 min',
      publishedAt,
      featured: Boolean(args.featured),
      accentVariant: args.accentVariant,
      iconText: args.iconText.trim() || '</>',
      associatedCourseSlug: args.associatedCourseSlug?.trim() || '',
      tags: args.tags.map((t) => t.trim()).filter(Boolean),
      sections: cleanedSections,
      status: args.status,
      ...(cleanedSeo && Object.keys(cleanedSeo).length > 0 ? { seo: cleanedSeo } : {}),
      authorId: auth.appUser._id,
      authorName: auth.appUser.name || 'Équipe Learnity',
      createdAt: now,
      updatedAt: now,
    });

    return await ctx.db.get('blogPosts', postId);
  },
});

export const updatePost = mutation({
  args: {
    postId: v.id('blogPosts'),
    title: v.optional(v.string()),
    slug: v.optional(v.string()),
    category: v.optional(v.string()),
    excerpt: v.optional(v.string()),
    readTime: v.optional(v.string()),
    publishedAt: v.optional(v.string()),
    featured: v.optional(v.boolean()),
    accentVariant: v.optional(accentVariantValidator),
    iconText: v.optional(v.string()),
    associatedCourseSlug: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
    sections: v.optional(v.array(sectionValidator)),
    status: v.optional(statusValidator),
    seo: v.optional(seoFieldsValidator),
  },
  handler: async (ctx, args) => {
    await requirePermission(
      ctx,
      'course:publish',
      'Accès réservé à l’équipe éditoriale et aux administrateurs.'
    );

    const post = await ctx.db.get('blogPosts', args.postId);
    if (!post) throwAppError('NOT_FOUND', 'Article introuvable.');

    const effectiveStatus = args.status ?? post.status;
    const isDraft = effectiveStatus === 'draft';
    const patch: Record<string, unknown> = { updatedAt: Date.now() };

    if (args.title !== undefined) {
      const trimmedTitle = args.title.trim();
      if (!trimmedTitle && !isDraft) {
        throwAppError('VALIDATION_ERROR', 'Le titre est requis.');
      }
      patch.title = trimmedTitle || UNTITLED_DRAFT_FALLBACK;
    }

    if (args.slug !== undefined) {
      const rawSlug = args.slug.trim();
      if (rawSlug) {
        const nextSlug = slugify(rawSlug);
        if (!nextSlug) {
          if (!isDraft) throwAppError('VALIDATION_ERROR', 'Slug invalide.');
        } else if (nextSlug !== post.slug) {
          const conflict = await ctx.db
            .query('blogPosts')
            .withIndex('by_slug', (q) => q.eq('slug', nextSlug))
            .unique();
          if (conflict && conflict._id !== post._id) {
            throwAppError(
              'CONFLICT',
              `Un article avec le slug « ${nextSlug} » existe déjà.`
            );
          }
          patch.slug = nextSlug;
        }
      }
    }

    if (args.category !== undefined) {
      patch.category = args.category.trim() || (isDraft ? 'Tutoriels' : '');
    }
    if (args.excerpt !== undefined) patch.excerpt = args.excerpt.trim();
    if (args.readTime !== undefined) {
      patch.readTime = args.readTime.trim() || 'Lecture 1 min';
    }
    if (args.publishedAt !== undefined) patch.publishedAt = args.publishedAt.trim();
    if (args.featured !== undefined) patch.featured = args.featured;
    if (args.accentVariant !== undefined) patch.accentVariant = args.accentVariant;
    if (args.iconText !== undefined) patch.iconText = args.iconText.trim() || '</>';
    if (args.associatedCourseSlug !== undefined) {
      patch.associatedCourseSlug = args.associatedCourseSlug.trim();
    }
    if (args.tags !== undefined) {
      patch.tags = args.tags.map((t) => t.trim()).filter(Boolean);
    }
    if (args.sections !== undefined) {
      patch.sections = cleanSections(args.sections, effectiveStatus);
    }
    if (args.status !== undefined) patch.status = args.status;
    if (args.seo !== undefined) {
      patch.seo = cleanSeoInput(args.seo);
    }

    const effective = {
      title: (patch.title as string | undefined) ?? post.title,
      category: (patch.category as string | undefined) ?? post.category,
      excerpt: (patch.excerpt as string | undefined) ?? post.excerpt,
      sections:
        (patch.sections as Array<{ body: string }> | undefined) ?? post.sections,
    };

    if (effectiveStatus === 'published') {
      assertPublishablePost(effective);
    }

    await ctx.db.patch('blogPosts', post._id, patch);
    return await ctx.db.get('blogPosts', post._id);
  },
});

export const togglePublishStatus = mutation({
  args: {
    postId: v.id('blogPosts'),
    status: statusValidator,
  },
  handler: async (ctx, args) => {
    await requirePermission(
      ctx,
      'course:publish',
      'Accès réservé à l’équipe éditoriale et aux administrateurs.'
    );
    const post = await ctx.db.get('blogPosts', args.postId);
    if (!post) throwAppError('NOT_FOUND', 'Article introuvable.');

    if (args.status === 'published') {
      assertPublishablePost(post);
    }

    await ctx.db.patch('blogPosts', post._id, {
      status: args.status,
      updatedAt: Date.now(),
    });
    return { ok: true, status: args.status };
  },
});

export const deletePost = mutation({
  args: { postId: v.id('blogPosts') },
  handler: async (ctx, args) => {
    await requirePermission(
      ctx,
      'course:publish',
      'Accès réservé à l’équipe éditoriale et aux administrateurs.'
    );
    const post = await ctx.db.get('blogPosts', args.postId);
    if (!post) throwAppError('NOT_FOUND', 'Article introuvable.');

    await ctx.db.delete('blogPosts', post._id);
    return { ok: true };
  },
});
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --import jiti/register --test lib/core/blog-convex.test.ts`  
Expected: PASS (1/1 comprehensive integration test passing).
