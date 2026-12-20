import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeCourseRealStats,
  formatCourseMetaLine,
  formatTotalDuration,
  parseLessonDurationSeconds,
} from './course-stats.ts';

test('parseLessonDurationSeconds parses MM:SS, HH:MM:SS, hours, minutes, and ignores question counts', () => {
  assert.equal(parseLessonDurationSeconds('10:20'), 620);
  assert.equal(parseLessonDurationSeconds('1:05:30'), 3930);
  assert.equal(parseLessonDurationSeconds('12 min'), 720);
  assert.equal(parseLessonDurationSeconds('15m'), 900);
  assert.equal(parseLessonDurationSeconds('1 h 20'), 4800);
  assert.equal(parseLessonDurationSeconds('2 h 05 min'), 7500);
  assert.equal(parseLessonDurationSeconds('2h'), 7200);
  assert.equal(parseLessonDurationSeconds('45 s'), 45);
  assert.equal(parseLessonDurationSeconds('3 q.'), 0);
  assert.equal(parseLessonDurationSeconds('12 questions'), 0);
  assert.equal(parseLessonDurationSeconds(''), 0);
});

test('formatTotalDuration formats seconds into Learnity display strings', () => {
  assert.equal(formatTotalDuration(0), '');
  assert.equal(formatTotalDuration(45 * 60), '45 min');
  assert.equal(formatTotalDuration(120 * 60), '2 h 00');
  assert.equal(formatTotalDuration(125 * 60), '2 h 05');
  assert.equal(formatTotalDuration(3 * 3600 + 45 * 60), '3 h 45');
});

test('computeCourseRealStats derives real format, counts, and duration from lessons', () => {
  const mixed = computeCourseRealStats({
    format: 'Vidéo',
    lessonCount: 12,
    quizCount: 4,
    hasFinalTest: false,
    totalDuration: '3 h 45',
    chapters: [
      {
        id: 'ch1',
        courseId: 'c1',
        order: 1,
        title: 'Intro',
        lessons: [
          {
            id: 'l1',
            chapterId: 'ch1',
            title: 'Vidéo intro',
            type: 'Vidéo',
            duration: '10:00',
            previewRank: 1,
            xpReward: 10,
            summary: '',
          },
          {
            id: 'l2',
            chapterId: 'ch1',
            title: 'Cours texte',
            type: 'Texte',
            duration: '20 min',
            previewRank: null,
            xpReward: 10,
            summary: '',
          },
          {
            id: 'q1',
            chapterId: 'ch1',
            title: 'Test final',
            type: 'Quiz',
            duration: '5 q.',
            previewRank: null,
            xpReward: 50,
            summary: '',
          },
        ],
      },
    ],
  });

  assert.equal(mixed.videoCount, 1);
  assert.equal(mixed.textCount, 1);
  assert.equal(mixed.lessonCount, 2);
  assert.equal(mixed.quizCount, 1);
  assert.equal(mixed.hasFinalTest, true);
  assert.equal(mixed.formatLabel, 'Vidéo & texte');
  assert.equal(mixed.totalDuration, '30 min');

  const textOnly = computeCourseRealStats({
    format: 'Vidéo',
    lessonCount: 0,
    quizCount: 0,
    totalDuration: '1 h 00',
    chapters: [
      {
        id: 'ch1',
        courseId: 'c1',
        order: 1,
        title: 'Chapitre 1',
        lessons: [
          {
            id: 'l1',
            chapterId: 'ch1',
            title: 'Lecture',
            type: 'Texte',
            duration: '75 min',
            previewRank: 1,
            xpReward: 10,
            summary: '',
          },
        ],
      },
    ],
  });

  assert.equal(textOnly.formatLabel, 'Texte');
  assert.equal(textOnly.primaryFormat, 'Texte');
  assert.equal(textOnly.totalDuration, '1 h 15');
});

test('formatCourseMetaLine handles singular, plural, and hides zero quizzes', () => {
  assert.equal(
    formatCourseMetaLine({ formatLabel: 'Vidéo & texte', lessonCount: 37, quizCount: 19 }),
    'Vidéo & texte · 37 leçons · 19 quiz'
  );
  assert.equal(
    formatCourseMetaLine({ formatLabel: 'Texte', lessonCount: 1, quizCount: 0 }),
    'Texte · 1 leçon'
  );
});
