import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLOG_ACCENT_STYLES,
  computeBlogReadTime,
  createArticleStreamParser,
  createSseLineDecoder,
  getGhostInsertion,
  mergeGhostSuggestion,
  normalizeBlogCategory,
  parseSectionCalloutStream,
  parseSectionCodeStream,
} from './blog-ai-stream.ts';

const SAMPLE_STREAM = [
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

function assertFullArticle(snapshot: ReturnType<ReturnType<typeof createArticleStreamParser>['finish']>) {
  assert.equal(snapshot.title, 'Comprendre useEffect en React 19');
  assert.equal(snapshot.category, 'React');
  assert.equal(snapshot.iconText, '⚛');
  assert.equal(snapshot.excerpt, 'Découvre quand utiliser useEffect et surtout quand t’en passer.');
  assert.deepEqual(snapshot.tags, ['React', 'Hooks', 'Performance']);
  assert.equal(snapshot.seo.metaTitle, 'useEffect en React 19 : Guide Pratique | Learnity');
  assert.deepEqual(snapshot.seo.keywords, ['react 19', 'useeffect', 'hooks react']);
  assert.equal(snapshot.sections.length, 2);
  assert.equal(snapshot.sections[0].heading, '1. Pourquoi useEffect est souvent mal utilisé');
  assert.equal(
    snapshot.sections[0].body,
    'Beaucoup de débutants utilisent useEffect pour dériver un état.\n\nPourtant, un simple calcul pendant le rendu suffit.'
  );
  assert.equal(snapshot.sections[0].codeLanguage, 'TSX');
  assert.ok(!snapshot.sections[0].code?.includes('```'));
  assert.match(snapshot.sections[0].code ?? '', /Total : "\{total\} FCFA"/);
  assert.equal(snapshot.sections[0].calloutTitle, 'MÉTHODE LEARNITY');
  assert.match(snapshot.sections[0].calloutBody ?? '', /calcule-la directement/);
  assert.equal(snapshot.sections[1].heading, '2. Synchroniser avec un système externe');
  assert.match(snapshot.sections[1].body, /timer\.$/);
}

test('createArticleStreamParser parses tagged stream fed in 7-char chunks', () => {
  const parser = createArticleStreamParser();
  for (let i = 0; i < SAMPLE_STREAM.length; i += 7) {
    parser.push(SAMPLE_STREAM.slice(i, i + 7));
  }
  assertFullArticle(parser.finish());
});

test('createArticleStreamParser parses tagged stream fed char by char and never leaks partial markers', () => {
  const parser = createArticleStreamParser();
  for (const ch of SAMPLE_STREAM) {
    const snap = parser.push(ch);
    for (const sec of snap.sections) {
      assert.ok(!/^@@/m.test(sec.body), `marqueur partiel visible dans le corps: ${sec.body}`);
    }
  }
  assertFullArticle(parser.finish());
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

test('parseSectionCodeStream and parseSectionCalloutStream strip fences and headers', () => {
  const codeParsed = parseSectionCodeStream('@@LANG: typescript\n```typescript\nconst x: number = 42;\n```');
  assert.equal(codeParsed.codeLanguage, 'TYPESCRIPT');
  assert.equal(codeParsed.code, 'const x: number = 42;');

  assert.deepEqual(parseSectionCodeStream('@@LA'), { codeLanguage: 'JAVASCRIPT', code: '' });

  const calloutParsed = parseSectionCalloutStream(
    '@@TITLE: ASTUCE PRO\nToujours typer les retours des fonctions publiques.'
  );
  assert.equal(calloutParsed.calloutTitle, 'ASTUCE PRO');
  assert.equal(calloutParsed.calloutBody, 'Toujours typer les retours des fonctions publiques.');
});

test('computeBlogReadTime scales deterministically with words and code', () => {
  assert.equal(computeBlogReadTime([{ body: 'Court texte.' }]), 'Lecture 1 min');
  const words = Array.from({ length: 420 }, () => 'mot').join(' ');
  assert.equal(
    computeBlogReadTime([{ body: words, code: 'const a = 1;\nconst b = 2;\nconst c = 3;' }]),
    'Lecture 3 min'
  );
});

test('mergeGhostSuggestion handles spacing, punctuation and overlapping trailing word', () => {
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
  assert.equal(mergeGhostSuggestion('Bonjour', ', comment ça va ?'), 'Bonjour, comment ça va ?');
  assert.equal(getGhostInsertion('Les composants sont', 'sont réutilisables.'), ' réutilisables.');
});

test('createSseLineDecoder emits JSON events across split chunks', () => {
  const events: Array<{ type: string; text?: string }> = [];
  const decode = createSseLineDecoder((e) => events.push(e));
  decode('data: {"type":"delta","te');
  decode('xt":"Bon"}\n\ndata: {"type":"delta","text":"jour"}\n');
  decode('\ndata: {"type":"done"}\n\n');
  assert.deepEqual(events, [
    { type: 'delta', text: 'Bon' },
    { type: 'delta', text: 'jour' },
    { type: 'done' },
  ]);
});

test('normalizeBlogCategory and BLOG_ACCENT_STYLES cover supported variants', () => {
  assert.equal(normalizeBlogCategory('javascript'), 'JavaScript');
  assert.equal(normalizeBlogCategory('Inconnu'), 'Tutoriels');
  assert.equal(normalizeBlogCategory('IA générative'), 'IA');
  assert.equal(Object.keys(BLOG_ACCENT_STYLES).length, 5);
});
