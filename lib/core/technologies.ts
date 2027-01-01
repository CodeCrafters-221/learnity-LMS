import type { CategoryNode, Course } from './types';

export interface TechnologyGroup {
  domain: string;
  technologies: string[];
}

export const FALLBACK_TECHNOLOGY_GROUPS: TechnologyGroup[] = [
  {
    domain: 'Développement web',
    technologies: ['HTML/CSS', 'JavaScript', 'TypeScript', 'React', 'Next.js', 'Node.js'],
  },
  {
    domain: 'Développement mobile',
    technologies: ['Flutter', 'React Native'],
  },
  {
    domain: 'IA & Data',
    technologies: ['IA', 'Python'],
  },
  {
    domain: 'Web design',
    technologies: ['Figma', 'UI/UX'],
  },
];

const TECH_ALIASES: Record<string, string> = {
  js: 'javascript',
  javascript: 'javascript',
  ts: 'typescript',
  typescript: 'typescript',
  html: 'html/css',
  css: 'html/css',
  'html/css': 'html/css',
  'html / css': 'html/css',
  'html-css': 'html/css',
  react: 'react',
  reactjs: 'react',
  next: 'next.js',
  nextjs: 'next.js',
  'next.js': 'next.js',
  node: 'node.js',
  nodejs: 'node.js',
  'node.js': 'node.js',
  flutter: 'flutter',
  dart: 'flutter',
  'react native': 'react native',
  ia: 'ia',
  ai: 'ia',
  'intelligence artificielle': 'ia',
  python: 'python',
  figma: 'figma',
  ui: 'ui/ux',
  ux: 'ui/ux',
  'ui/ux': 'ui/ux',
  dom: 'javascript',
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsBoundedToken(haystack: string, needle: string): boolean {
  if (!needle) return false;
  const pattern = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(needle)}(?:$|[^a-z0-9])`);
  return pattern.test(haystack);
}

export function normalizeTechnologyKey(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
  return TECH_ALIASES[cleaned] ?? cleaned;
}

export function matchesAnyTechnology(
  candidate: string | string[] | undefined | null,
  selectedTechnologies: string[]
): boolean {
  if (!candidate || selectedTechnologies.length === 0) return false;
  const selectedKeys = new Set(selectedTechnologies.map(normalizeTechnologyKey).filter(Boolean));
  if (selectedKeys.size === 0) return false;

  const values = Array.isArray(candidate) ? candidate : [candidate];
  for (const val of values) {
    const key = normalizeTechnologyKey(val);
    if (!key) continue;
    if (selectedKeys.has(key)) return true;
    for (const sel of selectedKeys) {
      if (sel.length >= 2 && containsBoundedToken(key, sel)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Builds deduplicated domain → technologies groups from live Convex categories
 * and published training courses (strictly ignoring reinforcement courses).
 */
export function buildTechnologyCatalog(params: {
  categories?: Pick<CategoryNode, 'domain' | 'technologies'>[] | null;
  courses?: Pick<Course, 'domain' | 'technology' | 'kind' | 'status'>[] | null;
}): TechnologyGroup[] {
  const map = new Map<string, string[]>();
  const addTech = (domain: string, tech: string) => {
    const cleanDomain = domain.trim() || 'Autres';
    const cleanTech = tech.trim();
    if (!cleanTech) return;
    const list = map.get(cleanDomain) ?? [];
    const key = normalizeTechnologyKey(cleanTech);
    if (!list.some((existing) => normalizeTechnologyKey(existing) === key)) {
      list.push(cleanTech);
      map.set(cleanDomain, list);
    }
  };

  for (const cat of params.categories ?? []) {
    for (const tech of cat.technologies ?? []) {
      addTech(cat.domain, tech);
    }
  }

  for (const course of params.courses ?? []) {
    if (course.kind !== 'training') continue;
    if (course.status !== 'Publié' && course.status !== 'Bientôt') continue;
    addTech(course.domain, course.technology);
  }

  if (map.size === 0) {
    return FALLBACK_TECHNOLOGY_GROUPS;
  }

  return Array.from(map.entries()).map(([domain, technologies]) => ({
    domain,
    technologies,
  }));
}

export function flattenTechnologyCatalog(groups: TechnologyGroup[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const g of groups) {
    for (const tech of g.technologies) {
      const key = normalizeTechnologyKey(tech);
      if (!seen.has(key)) {
        seen.add(key);
        result.push(tech);
      }
    }
  }
  return result;
}
