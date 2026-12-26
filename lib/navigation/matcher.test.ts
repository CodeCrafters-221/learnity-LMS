import test from 'node:test';
import assert from 'node:assert/strict';
import type { SidebarNavEntry } from './types';
import {
  findActiveGroupId,
  getGroupBadgeCount,
  getLinkBadgeCount,
  isSidebarGroupActive,
  isSidebarLinkActive,
} from './matcher.ts';

const DummyIcon = () => null;

const SAMPLE_ENTRIES: SidebarNavEntry[] = [
  {
    kind: 'link',
    id: 'dashboard',
    href: '/tableau-de-bord',
    label: 'Tableau de bord',
    icon: DummyIcon,
    exact: true,
  },
  {
    kind: 'link',
    id: 'formations',
    href: '/admin/formations',
    label: 'Formations',
    icon: DummyIcon,
    matchPrefixes: ['/admin/formations', '/admin/cours'],
  },
  {
    kind: 'group',
    id: 'learn',
    label: 'Apprendre',
    icon: DummyIcon,
    items: [
      { kind: 'link', id: 'courses', href: '/mes-cours', label: 'Mes cours', icon: DummyIcon },
      { kind: 'link', id: 'quizzes', href: '/mes-quiz', label: 'Mes quiz', icon: DummyIcon },
    ],
  },
  {
    kind: 'group',
    id: 'follow-up',
    label: 'Suivi',
    icon: DummyIcon,
    items: [
      {
        kind: 'link',
        id: 'payments',
        href: '/admin/gestion?tab=paiements',
        label: 'Paiements',
        icon: DummyIcon,
        matchTab: 'paiements',
        badgeKey: 'payments',
      },
      {
        kind: 'link',
        id: 'moderation',
        href: '/admin/gestion?tab=moderation',
        label: 'Modération',
        icon: DummyIcon,
        matchTab: 'moderation',
        badgeKey: 'moderation',
      },
    ],
  },
];

test('isSidebarLinkActive matches exact, prefix, and tab-based routes', () => {
  const dashboard = SAMPLE_ENTRIES[0];
  assert.equal(dashboard.kind, 'link');
  assert.equal(isSidebarLinkActive(dashboard, '/tableau-de-bord'), true);
  assert.equal(isSidebarLinkActive(dashboard, '/tableau-de-bord/details'), false);

  const formations = SAMPLE_ENTRIES[1];
  assert.equal(formations.kind, 'link');
  assert.equal(isSidebarLinkActive(formations, '/admin/formations'), true);
  assert.equal(isSidebarLinkActive(formations, '/admin/cours/123'), true);
  assert.equal(isSidebarLinkActive(formations, '/admin/pratique'), false);

  const learnGroup = SAMPLE_ENTRIES[2];
  assert.equal(learnGroup.kind, 'group');
  assert.equal(isSidebarLinkActive(learnGroup.items[0], '/mes-cours'), true);
  assert.equal(isSidebarLinkActive(learnGroup.items[0], '/mes-cours/slug-1'), true);
  assert.equal(isSidebarLinkActive(learnGroup.items[0], '/mes-cours-autre'), false);

  const followUp = SAMPLE_ENTRIES[3];
  assert.equal(followUp.kind, 'group');
  assert.equal(isSidebarLinkActive(followUp.items[0], '/admin/gestion', 'paiements'), true);
  assert.equal(isSidebarLinkActive(followUp.items[0], '/admin/gestion', 'moderation'), false);
  assert.equal(isSidebarLinkActive(followUp.items[1], '/admin/gestion', 'moderation'), true);
});

test('isSidebarGroupActive and findActiveGroupId identify the active group', () => {
  const learnGroup = SAMPLE_ENTRIES[2];
  assert.equal(learnGroup.kind, 'group');

  assert.equal(isSidebarGroupActive(learnGroup, '/mes-quiz'), true);
  assert.equal(isSidebarGroupActive(learnGroup, '/tableau-de-bord'), false);

  assert.equal(findActiveGroupId(SAMPLE_ENTRIES, '/tableau-de-bord'), null);
  assert.equal(findActiveGroupId(SAMPLE_ENTRIES, '/mes-cours/python'), 'learn');
  assert.equal(findActiveGroupId(SAMPLE_ENTRIES, '/admin/gestion', 'moderation'), 'follow-up');
});

test('badge helpers return link and aggregated group badge counts', () => {
  const followUp = SAMPLE_ENTRIES[3];
  assert.equal(followUp.kind, 'group');

  const badges = { payments: 2, moderation: 5 };
  assert.equal(getLinkBadgeCount(followUp.items[0], badges), 2);
  assert.equal(getLinkBadgeCount(followUp.items[1], badges), 5);
  assert.equal(getGroupBadgeCount(followUp, badges), 7);
  assert.equal(getGroupBadgeCount(followUp, {}), 0);
});

test('LEARNER_NAV_ENTRIES and ADMIN_NAV_ENTRIES cover all expected routes', async () => {
  const { LEARNER_NAV_ENTRIES, LEARNER_ACCOUNT_LINKS } = await import('./learner-nav.ts');
  const { ADMIN_NAV_ENTRIES, ADMIN_ACCOUNT_LINKS } = await import('./admin-nav.ts');

  assert.equal(LEARNER_NAV_ENTRIES.length, 5);
  assert.equal(LEARNER_ACCOUNT_LINKS.length, 2);
  assert.equal(findActiveGroupId(LEARNER_NAV_ENTRIES, '/tableau-de-bord'), null);
  assert.equal(findActiveGroupId(LEARNER_NAV_ENTRIES, '/mes-cours'), 'learn');
  assert.equal(findActiveGroupId(LEARNER_NAV_ENTRIES, '/renforcement/mon-semestre'), 'learn');
  assert.equal(findActiveGroupId(LEARNER_NAV_ENTRIES, '/certificats'), 'practice');
  assert.equal(findActiveGroupId(LEARNER_NAV_ENTRIES, '/tuteur-ia'), 'ai');
  assert.equal(findActiveGroupId(LEARNER_NAV_ENTRIES, '/classement'), 'community');

  assert.equal(ADMIN_NAV_ENTRIES.length, 6);
  assert.equal(ADMIN_ACCOUNT_LINKS.length, 2);
  assert.equal(findActiveGroupId(ADMIN_NAV_ENTRIES, '/admin'), null);
  assert.equal(findActiveGroupId(ADMIN_NAV_ENTRIES, '/admin/cours/42'), null);
  assert.equal(findActiveGroupId(ADMIN_NAV_ENTRIES, '/admin/gestion', 'blog'), 'content');
  assert.equal(findActiveGroupId(ADMIN_NAV_ENTRIES, '/admin/gestion', 'moderation'), 'follow-up');

  // Studio Blog IA : routes dédiées rattachées à l'onglet Blog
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
});
