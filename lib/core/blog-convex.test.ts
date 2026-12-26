import test from 'node:test';
import assert from 'node:assert/strict';
import { convexTest } from 'convex-test';
import schema from '../../convex/schema';
import { api, components } from '../../convex/_generated/api';
import betterAuthSchema from '../../node_modules/@convex-dev/better-auth/dist/component/schema.js';

const rootModules: Record<string, () => Promise<any>> = {
  '../../convex/_generated/api.js': () => import('../../convex/_generated/api.js'),
  '../../convex/_generated/server.js': () => import('../../convex/_generated/server.js'),
  '../../convex/blog.ts': () => import('../../convex/blog'),
  '../../convex/users.ts': () => import('../../convex/users'),
};

const betterAuthModules: Record<string, () => Promise<any>> = {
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
      academic: { isStudent: false, university: '', filiere: '', level: 'L1', semester: 'S1' },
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

test('Convex blog: draft autosave, SEO, slug dedup, RBAC and strict publish validation', async () => {
  const t = createTestBackend();
  const admin = await seedUser(t, { email: 'admin@learnity.sn', name: 'Admin Éditorial', roleName: 'Admin' });
  const student = await seedUser(t, { email: 'student@learnity.sn', name: 'Apprenant', roleName: 'Student' });

  // 1. Brouillon minimal (titre/résumé/sections vides) accepté avec repli « Brouillon sans titre »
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

  // 2. Second brouillon sans titre : slug dédoublonné automatiquement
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

  // 3. Lecture admin autorisée, refus pour un apprenant, brouillon invisible publiquement
  const fetchedAdmin = await admin.query(api.blog.getPostForAdmin, { postId: draft1._id });
  assert.equal(fetchedAdmin?._id, draft1._id);
  assert.equal(await student.query(api.blog.getPostBySlug, { slug: draft1.slug }), null);
  await assert.rejects(() => student.query(api.blog.getPostForAdmin, { postId: draft1._id }));

  // 4. Mutation partielle (mise à la une) sans titre ni sections
  const featured = await admin.mutation(api.blog.updatePost, { postId: draft1._id, featured: true });
  assert.equal(featured?.featured, true);

  // 5. Effacer le titre d'un brouillon pendant l'autosave ne casse rien
  const cleared = await admin.mutation(api.blog.updatePost, { postId: draft1._id, title: '' });
  assert.equal(cleared?.title, 'Brouillon sans titre');

  // 6. Publication refusée tant que le document est incomplet
  await assert.rejects(
    () => admin.mutation(api.blog.togglePublishStatus, { postId: draft1._id, status: 'published' }),
    /Impossible de publier/
  );
  await assert.rejects(() =>
    admin.mutation(api.blog.updatePost, { postId: draft1._id, status: 'published' })
  );

  // 7. Compléter puis publier
  const published = await admin.mutation(api.blog.updatePost, {
    postId: draft1._id,
    title: 'Maîtriser React 19 sur Learnity',
    slug: 'maitriser-react-19',
    excerpt: 'Tout comprendre aux nouveautés de React 19 avec des exemples concrets.',
    sections: [
      { heading: 'Introduction', body: 'React 19 simplifie les formulaires et les transitions.' },
    ],
    status: 'published',
  });
  assert.equal(published?.status, 'published');
  assert.equal(published?.slug, 'maitriser-react-19');

  const visible = await student.query(api.blog.getPostBySlug, { slug: 'maitriser-react-19' });
  assert.equal(visible?.title, 'Maîtriser React 19 sur Learnity');

  // 8. Mise à la une d'un article publié (mutation partielle) reste possible
  const refeatured = await admin.mutation(api.blog.updatePost, { postId: draft1._id, featured: false });
  assert.equal(refeatured?.featured, false);
});
