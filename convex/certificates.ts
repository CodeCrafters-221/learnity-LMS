import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { internal } from './_generated/api';
import { throwAppError } from './lib/errors';
import { canAuthAccessUnchk, getOptionalAuthUser, requireAuthUser } from './lib/rbac';
import { computeCertificateHash, generateCertificateNumber } from '../lib/core/gamification-engine';

export const issueCertificate = mutation({
  args: {
    courseId: v.id('courses'),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const user = auth.appUser;
    const course = await ctx.db.get(args.courseId);
    if (!course || course.status !== 'Publié') {
      throwAppError('NOT_FOUND', 'Formation introuvable ou non publiée.');
    }
    if (course.kind === 'reinforcement' && !canAuthAccessUnchk(auth)) {
      throwAppError(
        'FORBIDDEN',
        'Accès refusé : les certificats UNCHK sont réservés aux étudiants UNCHK vérifiés.'
      );
    }

    // Check if certificate already issued for this user & course
    const existing = await ctx.db
      .query('certificates')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .collect();

    const alreadyIssued = existing.find((c) => c.courseId === course._id);
    if (alreadyIssued) {
      return { certificate: alreadyIssued, alreadyIssued: true };
    }

    // Verify course completion requirements (all lessons completed or final test passed)
    const lessons = await ctx.db
      .query('lessons')
      .withIndex('by_course', (q) => q.eq('courseId', course._id))
      .collect();

    const progressRows = await ctx.db
      .query('progress')
      .withIndex('by_user_course', (q) => q.eq('userId', user._id).eq('courseId', course._id))
      .collect();

    const completedLessonIds = new Set(progressRows.filter((p) => p.completed).map((p) => p.lessonId));
    const allLessonsDone = lessons.length > 0 && lessons.every((l) => completedLessonIds.has(l._id));

    const attempts = await ctx.db
      .query('quizAttempts')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .collect();

    const passedFinalQuiz = attempts.some(
      (a) => a.courseId === course._id && a.passed
    );

    if (!allLessonsDone && !passedFinalQuiz) {
      throwAppError(
        'VALIDATION_ERROR',
        'Conditions pédagogiques non remplies : terminez toutes les leçons ou réussissez l’évaluation finale pour obtenir le certificat.'
      );
    }

    const bestAttempt = attempts
      .filter((a) => a.courseId === course._id)
      .sort((a, b) => b.scorePercent - a.scorePercent)[0];

    const finalScorePercent = bestAttempt ? bestAttempt.scorePercent : 85;
    const certNumber = generateCertificateNumber();
    const verificationHash = await computeCertificateHash(
      certNumber,
      String(user._id),
      String(course._id),
      process.env.CERTIFICATE_HMAC_SECRET || process.env.AUTH_SESSION_SECRET
    );
    const now = Date.now();

    const certId = await ctx.db.insert('certificates', {
      certificateNumber: certNumber,
      userId: user._id,
      userName: user.name,
      courseId: course._id,
      courseTitle: course.title,
      issuedAt: now,
      finalScorePercent,
      level: course.level,
      verificationHash,
    });

    await ctx.db.insert('notifications', {
      userId: user._id,
      type: 'system',
      title: 'Certificat de réussite obtenu !',
      message: `Félicitations ! Votre certificat officiel pour la formation « ${course.title} » a été délivré.`,
      linkUrl: '/certificats',
      read: false,
      createdAt: now,
    });

    if (user.email) {
      await ctx.scheduler.runAfter(
        0,
        internal.actions.emails.sendCertificateIssued,
        {
          toEmail: user.email,
          toName: user.name,
          courseTitle: course.title,
          certificateNumber: certNumber,
          finalScorePercent,
        }
      );
    }

    const cert = await ctx.db.get(certId);
    return { certificate: cert, alreadyIssued: false };
  },
});

export const listMyCertificates = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return [];
    return await ctx.db
      .query('certificates')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .collect();
  },
});

export const verifyCertificateByNumber = query({
  args: { certificateNumber: v.string() },
  handler: async (ctx, args) => {
    const cert = await ctx.db
      .query('certificates')
      .withIndex('by_number', (q) => q.eq('certificateNumber', args.certificateNumber.trim().toUpperCase()))
      .unique();

    if (!cert) return null;
    return cert;
  },
});
