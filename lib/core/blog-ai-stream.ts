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

export const BLOG_UNTITLED_DRAFT = 'Brouillon sans titre';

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

export function getBlogAccentStyle(variant: string | undefined) {
  return BLOG_ACCENT_STYLES[(variant as BlogAccentVariant) ?? 'orange'] ?? BLOG_ACCENT_STYLES.orange;
}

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

export function createEmptyBlogDraft(): BlogDraftState {
  return {
    title: '',
    slug: '',
    category: 'Tutoriels',
    excerpt: '',
    readTime: 'Lecture 1 min',
    accentVariant: 'orange',
    iconText: '</>',
    associatedCourseSlug: '',
    tags: [],
    featured: false,
    status: 'draft',
    sections: [{ heading: '', body: '' }],
    seo: { metaTitle: '', metaDescription: '', keywords: [] },
  };
}

export function normalizeBlogCategory(raw: string): BlogCategory {
  const cleaned = raw.trim().toLowerCase();
  for (const cat of BLOG_CATEGORIES) {
    if (cat.toLowerCase() === cleaned) return cat;
  }
  if (cleaned.includes('react') || cleaned.includes('next')) return 'React';
  if (
    cleaned.includes('javascript') ||
    cleaned.includes('typescript') ||
    /\b(js|ts)\b/.test(cleaned)
  ) {
    return 'JavaScript';
  }
  if (/\b(ia|ai)\b/.test(cleaned) || cleaned.includes('intelligence')) return 'IA';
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
  cleaned = cleaned.replace(/^```[a-zA-Z0-9_+-]*[ \t]*\n?/, '');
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
    wordCount += text.trim().split(/\s+/).filter(Boolean).length;
    if (sec.code?.trim()) {
      codeLines += sec.code.trim().split('\n').length;
    }
  }

  // ~200 mots/min pour de la prose technique + ~15 lignes de code par minute
  const minutes = Math.max(1, Math.ceil(wordCount / 200 + codeLines / 15));
  return `Lecture ${minutes} min`;
}

export function countBlogWords(sections: BlogSectionDraft[]): number {
  return sections.reduce((sum, sec) => {
    const text = [sec.heading, sec.body, sec.calloutBody].filter(Boolean).join(' ');
    return sum + text.trim().split(/\s+/).filter(Boolean).length;
  }, 0);
}

export function mergeGhostSuggestion(currentText: string, rawSuggestion: string): string {
  const suggestion = rawSuggestion.replace(/^[\r\n]+/, '').trimEnd();
  if (!suggestion.trim()) return currentText;

  let deduplicated = suggestion.trimStart();

  // Évite la répétition du dernier mot (« ... sont » + « sont réutilisables »)
  const trailingWordMatch = currentText.match(/([\p{L}\p{N}_'-]+)\s*$/u);
  if (trailingWordMatch) {
    const escaped = trailingWordMatch[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const overlapRegex = new RegExp(`^${escaped}(?=\\s|[.,;:!?])\\s*`, 'iu');
    deduplicated = deduplicated.replace(overlapRegex, '');
  }

  if (!deduplicated) return currentText;

  if (/^[,.;:!?)]/.test(deduplicated)) {
    return `${currentText.replace(/[ \t]+$/, '')}${deduplicated}`;
  }

  const endsWithWhitespace = currentText.length === 0 || /\s$/.test(currentText);
  return endsWithWhitespace ? `${currentText}${deduplicated}` : `${currentText} ${deduplicated}`;
}

/** Retourne la partie de suggestion réellement insérée (pour l'affichage ghost). */
export function getGhostInsertion(currentText: string, rawSuggestion: string): string {
  const merged = mergeGhostSuggestion(currentText, rawSuggestion);
  return merged.startsWith(currentText) ? merged.slice(currentText.length) : '';
}

export function parseSectionCodeStream(raw: string): { codeLanguage: string; code: string } {
  const normalized = raw.replace(/\r\n/g, '\n');
  const langMatch = normalized.match(/^\s*@@LANG:[ \t]*([^\n]*)\n?([\s\S]*)$/i);
  if (langMatch) {
    return {
      codeLanguage: (langMatch[1].trim() || 'JAVASCRIPT').toUpperCase(),
      code: stripMarkdownCodeFences(langMatch[2]),
    };
  }
  // En cours de stream : marqueur incomplet
  if (/^\s*@@[A-Z]*:?[^\n]*$/i.test(normalized)) {
    return { codeLanguage: 'JAVASCRIPT', code: '' };
  }
  return { codeLanguage: 'JAVASCRIPT', code: stripMarkdownCodeFences(normalized) };
}

export function parseSectionCalloutStream(raw: string): {
  calloutTitle: string;
  calloutBody: string;
} {
  const normalized = raw.replace(/\r\n/g, '\n');
  const titleMatch = normalized.match(/^\s*@@TITLE:[ \t]*([^\n]*)\n?([\s\S]*)$/i);
  if (titleMatch) {
    return {
      calloutTitle: titleMatch[1].trim() || 'MÉTHODE',
      calloutBody: titleMatch[2].trim(),
    };
  }
  if (/^\s*@@[A-Z]*:?[^\n]*$/i.test(normalized)) {
    return { calloutTitle: 'MÉTHODE', calloutBody: '' };
  }
  return { calloutTitle: 'MÉTHODE', calloutBody: normalized.trim() };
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

function parseTaggedArticleText(fullText: string, isFinal: boolean): ParsedArticleStreamSnapshot {
  const normalized = fullText.replace(/\r\n/g, '\n');

  // En streaming, ne pas afficher un marqueur « @@... » encore incomplet en fin de flux
  let safeText = normalized;
  if (!isFinal) {
    const lastNewline = normalized.lastIndexOf('\n');
    const tail = lastNewline === -1 ? normalized : normalized.slice(lastNewline + 1);
    if (/^\s*@@[A-Z_]*:?$/i.test(tail) || /^\s*@$/.test(tail)) {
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
    if (sections.length === 0) sections.push({ heading: '', body: '' });
    return sections[sections.length - 1];
  };

  const splitList = (value: string) =>
    value
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

  for (const line of lines) {
    const tagMatch = line.match(/^\s*@@([A-Z_]+)(?::[ \t]*(.*))?$/i);
    if (tagMatch) {
      const tag = tagMatch[1].toUpperCase();
      const rest = (tagMatch[2] ?? '').trim();
      let handled = true;

      switch (tag) {
        case 'TITLE':
          title = rest;
          mode = 'none';
          break;
        case 'CATEGORY':
          if (rest) category = normalizeBlogCategory(rest);
          mode = 'none';
          break;
        case 'ICON':
          if (rest) iconText = rest.slice(0, 8);
          mode = 'none';
          break;
        case 'EXCERPT':
          excerpt = rest;
          mode = 'none';
          break;
        case 'TAGS':
          tags = splitList(rest);
          mode = 'none';
          break;
        case 'SEO_TITLE':
          metaTitle = rest;
          mode = 'none';
          break;
        case 'SEO_DESC':
          metaDescription = rest;
          mode = 'none';
          break;
        case 'SEO_KEYWORDS':
          keywords = splitList(rest);
          mode = 'none';
          break;
        case 'SECTION':
          sections.push({ heading: rest, body: '' });
          mode = 'body';
          break;
        case 'BODY': {
          const sec = ensureSection();
          if (rest) sec.body = sec.body ? `${sec.body}\n${rest}` : rest;
          mode = 'body';
          break;
        }
        case 'CODE': {
          const sec = ensureSection();
          sec.codeLanguage = (rest || 'JAVASCRIPT').toUpperCase();
          sec.code = sec.code ?? '';
          mode = 'code';
          break;
        }
        case 'END_CODE':
          mode = 'body';
          break;
        case 'CALLOUT': {
          const sec = ensureSection();
          sec.calloutTitle = rest || 'MÉTHODE LEARNITY';
          sec.calloutBody = sec.calloutBody ?? '';
          mode = 'callout';
          break;
        }
        case 'END_CALLOUT':
          mode = 'body';
          break;
        default:
          handled = false;
      }
      if (handled) continue;
    }

    if (sections.length === 0) continue;
    const sec = sections[sections.length - 1];
    if (mode === 'body') {
      sec.body = sec.body.length === 0 ? line : `${sec.body}\n${line}`;
    } else if (mode === 'code') {
      sec.code = sec.code ? `${sec.code}\n${line}` : line;
    } else if (mode === 'callout') {
      sec.calloutBody = sec.calloutBody ? `${sec.calloutBody}\n${line}` : line;
    }
  }

  for (const sec of sections) {
    sec.body = sec.body.replace(/^\n+/, '').trimEnd();
    if (sec.code !== undefined) sec.code = stripMarkdownCodeFences(sec.code);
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
    seo: { metaTitle, metaDescription, keywords },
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

/** Lit un flux SSE `data: {...}\n\n` et invoque `onEvent` pour chaque message JSON. */
export function createSseLineDecoder(
  onEvent: (event: { type: string; text?: string; message?: string }) => void
) {
  let pending = '';
  return (chunk: string) => {
    pending += chunk;
    let idx = pending.indexOf('\n\n');
    while (idx !== -1) {
      const rawEvent = pending.slice(0, idx);
      pending = pending.slice(idx + 2);
      for (const line of rawEvent.split('\n')) {
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload) continue;
        try {
          onEvent(JSON.parse(payload));
        } catch {
          // ignore malformed event
        }
      }
      idx = pending.indexOf('\n\n');
    }
  };
}
