'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowRight, Check, CheckCircle2, Code2, FolderGit2, Heart, Lock, Play, Star } from 'lucide-react';
import { toast } from 'sonner';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { type AppState, type SanitizedCourse, useAppState } from '@/components/providers/AppProvider';
import { calculateCourseProgress } from '@/lib/core/xp';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';

export default function CourseDetailPage() {
  const params = useParams<{ slug: string }>();
  const { state, loading, setStateDirect } = useAppState();

  if (loading && !state) {
    return (
      <div className="min-h-screen flex flex-col bg-[#FAF8F5]">
        <Navbar />
        <main className="flex-1 max-w-[1200px] mx-auto px-6 py-12 text-sm text-[#6E6B65]">
          Chargement du cours…
        </main>
        <Footer />
      </div>
    );
  }

  const allCourses = [...(state?.courses ?? []), ...(state?.renforcementCourses ?? [])];
  const course = allCourses.find((c) => c.slug === params.slug || c.id === params.slug);

  if (!course || !state) {
    return (
      <div className="min-h-screen flex flex-col bg-[#FAF8F5]">
        <Navbar />
        <main className="flex-1 max-w-[720px] w-full mx-auto px-6 py-16">
          <Card className="rounded-2xl bg-white border border-[#E8E5DE] ring-0 p-10 text-center space-y-4 shadow-none">
            <h1 className="text-2xl font-extrabold text-[#141413]">Formation introuvable</h1>
            <p className="text-sm text-[#6E6B65]">
              Ce lien ne correspond à aucune formation publiée sur Learnity.
            </p>
            <div className="pt-2">
              <Button
                nativeButton={false}
                render={
                  <Link
                    href="/formations"
                    className="px-5 h-10 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold"
                  />
                }
              >
                Explorer toutes les formations
              </Button>
            </div>
          </Card>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <CourseDetailInner
      key={course.id}
      course={course}
      state={state}
      setStateDirect={setStateDirect}
    />
  );
}

function CourseDetailInner({
  course,
  state,
  setStateDirect,
}: {
  course: SanitizedCourse;
  state: AppState;
  setStateDirect: (next: AppState) => void;
}) {
  const router = useRouter();

  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [reviewMsg, setReviewMsg] = useState('');
  const [openChapters, setOpenChapters] = useState<string[]>(
    course.chapters.map((ch) => ch.id)
  );

  const allLessonIds = course.chapters.flatMap((ch) => ch.lessons.map((l) => l.id));
  const progressPct = calculateCourseProgress(state.completedLessonIds, allLessonIds);
  const firstLessonId = course.chapters.flatMap((ch) => ch.lessons)[0]?.id;
  const isFavorite = state.favoriteCourseIds.includes(course.id);
  const courseReviews = state.reviews.filter((r) => r.courseId === course.id);
  const linkedExercises = (state.codingExercises ?? []).filter(
    (e) => e.courseSlug === course.slug
  );
  const linkedProjects = (state.guidedProjects ?? []).filter(
    (p) => p.courseSlug === course.slug
  );
  const passedExerciseIds = new Set(
    (state.exerciseSubmissions ?? []).filter((s) => s.passed).map((s) => s.targetId)
  );
  const projectSubBySlug = new Map(
    (state.projectSubmissions ?? []).map((s) => [s.projectSlug, s])
  );
  const prereqCourse = course.prerequisiteCourseSlug
    ? state.courses.find((c) => c.slug === course.prerequisiteCourseSlug)
    : null;

  const allExpanded =
    course.chapters.length > 0 && openChapters.length === course.chapters.length;

  const handleToggleFavorite = async () => {
    const res = await fetch('/api/learning', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'toggle_favorite',
        courseId: course.id,
        autoSession: true,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.success(isFavorite ? 'Retiré de tes favoris.' : 'Ajouté à tes favoris.');
    } else {
      toast.error('Impossible de mettre à jour les favoris.');
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/learning', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'submit_review',
        courseId: course.id,
        rating,
        comment,
        autoSession: true,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      setComment('');
      setReviewMsg('Merci pour ton avis !');
      toast.success('Merci pour ton avis !');
    } else {
      const err = await res.json().catch(() => null);
      toast.error(err?.error ?? 'Impossible de publier ton avis.');
    }
  };

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Course',
    name: course.title,
    description: course.subtitle,
    provider: {
      '@type': 'Organization',
      name: 'Learnity',
    },
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F5]">
      <Navbar />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
        }}
      />

      {/* Dark Hero Header Band */}
      <section className="bg-[#141413] text-white py-10 sm:py-14">
        <div className="max-w-[1140px] mx-auto px-4 sm:px-6 space-y-5">
          <div className="text-xs text-[#9C978F] flex items-center gap-1.5">
            <Link href="/formations" className="hover:text-white">
              Cours
            </Link>
            <span>›</span>
            <Link
              href={`/formations?domaine=${encodeURIComponent(course.domain)}`}
              className="hover:text-white"
            >
              {course.domain}
            </Link>
            <span>›</span>
            <span className="text-white">{course.technology}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge className="h-auto px-2.5 py-1 rounded bg-[#FF5218] text-white text-[10px] font-bold uppercase tracking-wider">
              {course.technology}
            </Badge>
            <Badge
              variant="secondary"
              className="h-auto px-2.5 py-1 rounded bg-[#262522] text-[#D8D4CC] text-[10px] font-bold uppercase tracking-wider"
            >
              {course.level}
            </Badge>
            {course.isNew && (
              <Badge
                variant="secondary"
                className="h-auto px-2.5 py-1 rounded bg-[#3A241A] text-[#FDBA74] text-[10px] font-bold uppercase tracking-wider"
              >
                NOUVEAU
              </Badge>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-3 max-w-2xl">
              <h1 className="text-3xl sm:text-[42px] font-extrabold tracking-tight leading-[1.1]">
                {course.title}
              </h1>
              <p className="text-sm sm:text-base text-[#B8B3AA] leading-relaxed">
                {course.subtitle}
              </p>
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={handleToggleFavorite}
              aria-label={isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
              className="self-start h-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border-[#2E2C28] bg-[#1E1D1B] hover:border-[#FF5218] hover:bg-[#1E1D1B] text-xs font-semibold text-white hover:text-white cursor-pointer"
            >
              <Heart
                className={`w-4 h-4 ${isFavorite ? 'fill-[#FF5218] text-[#FF5218]' : 'text-[#A6A199]'}`}
              />
              <span>{isFavorite ? 'Dans tes favoris' : 'Ajouter aux favoris'}</span>
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#A6A199] pt-2">
            <span>
              {course.format} · {course.lessonCount} leçons
            </span>
            <span>
              {course.quizCount} quiz {course.hasFinalTest ? '· 1 test final' : ''}
            </span>
            <span>{course.totalDuration}</span>
            <span>Par l&apos;équipe Learnity</span>
          </div>
        </div>
      </section>

      {/* Main Content Split */}
      <main className="flex-1 max-w-[1140px] w-full mx-auto px-4 sm:px-6 py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Content */}
          <div className="lg:col-span-8 space-y-8">
            {/* Prérequis */}
            <Card className="rounded-2xl bg-[#F1EFEA] border border-[#E8E5DE] ring-0 p-6 gap-2 shadow-none">
              <h2 className="text-sm font-extrabold text-[#141413]">Prérequis</h2>
              <p className="text-sm text-[#5C5953] leading-relaxed">
                {course.prerequisites}{' '}
                {course.prerequisiteCourseSlug && (
                  <Link
                    href={`/cours/${course.prerequisiteCourseSlug}`}
                    className="text-[#D94312] font-semibold underline underline-offset-4 hover:text-[#FF5218]"
                  >
                    {prereqCourse?.title ?? 'Voir le cours prérequis'}
                  </Link>
                )}
              </p>
            </Card>

            {/* Ce que tu sauras faire */}
            <Card className="rounded-2xl bg-white border border-[#E8E5DE] ring-0 p-6 gap-4 shadow-none">
              <h2 className="text-lg font-extrabold text-[#141413]">
                Ce que tu sauras faire
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {course.objectives.map((obj) => (
                  <div key={obj} className="flex items-start gap-2.5 text-sm text-[#3D3B37]">
                    <Check className="w-4 h-4 text-[#1D9A56] shrink-0 mt-0.5" />
                    <span>{obj}</span>
                  </div>
                ))}
              </div>
            </Card>

            {/* Programme */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <h2 className="text-xl font-extrabold text-[#141413]">Programme</h2>
                  {course.chapters.length > 0 && (
                    <Button
                      type="button"
                      variant="link"
                      onClick={() =>
                        setOpenChapters(allExpanded ? [] : course.chapters.map((ch) => ch.id))
                      }
                      className="h-auto p-0 text-xs font-semibold text-[#D94312] cursor-pointer"
                    >
                      {allExpanded ? 'Tout replier' : 'Tout déplier'}
                    </Button>
                  )}
                </div>
                <p className="text-xs text-[#6E6B65]">
                  {course.chapters.length} chapitres · {course.lessonCount} leçons ·{' '}
                  {course.quizCount} quiz
                </p>
              </div>

              {course.chapters.length === 0 ? (
                <Card className="rounded-2xl bg-white border border-[#E8E5DE] ring-0 p-6 text-sm text-[#6E6B65] shadow-none">
                  Le programme détaillé de ce cours sera publié très prochainement.
                </Card>
              ) : (
                <Accordion
                  value={openChapters}
                  onValueChange={(next) => {
                    if (Array.isArray(next)) setOpenChapters(next);
                  }}
                  className="space-y-3"
                >
                  {course.chapters.map((chapter) => (
                    <AccordionItem
                      key={chapter.id}
                      value={chapter.id}
                      className="rounded-2xl bg-white border border-[#E8E5DE] overflow-hidden border-b!"
                    >
                      <AccordionTrigger className="px-5 py-4 hover:bg-[#FAF8F5] hover:no-underline rounded-none cursor-pointer items-center">
                        <div className="flex items-center justify-between flex-1 pr-3 gap-2">
                          <div className="flex items-center gap-3">
                            <span className="text-xs font-mono font-bold text-[#FF5218]">
                              {String(chapter.order).padStart(2, '0')}
                            </span>
                            <span className="text-sm font-extrabold text-[#141413]">
                              {chapter.title}
                            </span>
                          </div>
                          <span className="text-xs font-normal text-[#6E6B65] shrink-0">
                            {chapter.lessons.length} éléments
                          </span>
                        </div>
                      </AccordionTrigger>

                      <AccordionContent className="pb-0 border-t border-[#E8E5DE]">
                        <div className="divide-y divide-[#F1EFEA]">
                          {chapter.lessons.map((lesson) => {
                            const isCourseBlocked =
                              course.status === 'Bientôt' || course.isAvailable === false;
                            const unlocked =
                              !isCourseBlocked &&
                              ((lesson as unknown as { unlocked?: boolean }).unlocked ??
                                lesson.previewRank === 1);
                            const isQuiz = lesson.type === 'Quiz';

                            const badgeLabel = isCourseBlocked
                              ? course.status === 'Bientôt'
                                ? 'Bientôt'
                                : 'Indisponible'
                              : lesson.previewRank === 1
                                ? 'Aperçu public'
                                : lesson.previewRank === 2 || lesson.previewRank === 3
                                  ? 'Aperçu'
                                  : 'Premium';

                            const targetHref =
                              isQuiz && lesson.quizId
                                ? `/quiz/${lesson.quizId}`
                                : `/cours/${course.slug}/lecons/${lesson.id}`;

                            return (
                              <div
                                key={lesson.id}
                                className={`px-5 py-3.5 flex items-center justify-between gap-3 ${
                                  isCourseBlocked ? 'opacity-75' : 'hover:bg-[#FAF8F5]'
                                }`}
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <span
                                    className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                                      unlocked
                                        ? 'bg-[#FF5218] text-white'
                                        : 'bg-[#F1EFEA] text-[#6E6B65]'
                                    }`}
                                  >
                                    {isCourseBlocked ? (
                                      <Lock className="w-3 h-3" />
                                    ) : isQuiz ? (
                                      '?'
                                    ) : unlocked ? (
                                      <Play className="w-3 h-3 fill-current" />
                                    ) : (
                                      <Lock className="w-3 h-3" />
                                    )}
                                  </span>

                                  {isCourseBlocked ? (
                                    <span className="text-sm font-medium text-[#6E6B65] truncate cursor-not-allowed">
                                      {lesson.title}
                                    </span>
                                  ) : (
                                    <Link
                                      href={targetHref}
                                      className={`text-sm truncate ${
                                        unlocked
                                          ? 'font-semibold text-[#141413] underline underline-offset-4 decoration-[#D8D4CC] hover:text-[#FF5218]'
                                          : 'font-medium text-[#6E6B65] hover:text-[#141413]'
                                      }`}
                                    >
                                      {lesson.title}
                                    </Link>
                                  )}
                                </div>

                                <div className="flex items-center gap-3 shrink-0">
                                  <Badge
                                    variant="secondary"
                                    className={`h-auto px-2 py-0.5 rounded text-[11px] font-semibold ${
                                      badgeLabel === 'Premium'
                                        ? 'bg-[#F1EFEA] text-[#6E6B65]'
                                        : 'bg-[#EAF7EF] text-[#1D9A56]'
                                    }`}
                                  >
                                    {badgeLabel}
                                  </Badge>
                                  <span className="text-xs font-mono text-[#6E6B65] tabular-nums w-12 text-right">
                                    {lesson.duration}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              )}
            </div>

            {/* Pratique & Projets liés à ce cours */}
            {(linkedExercises.length > 0 || linkedProjects.length > 0) && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-extrabold text-[#141413]">
                      Pratique & Projets liés à ce cours
                    </h2>
                    <p className="text-xs text-[#6E6B65] mt-0.5">
                      Valide tes acquis avec des exercices auto-testés et construis des projets publiables sur ton portfolio.
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-xs font-semibold">
                    {linkedExercises.length > 0 && (
                      <Link
                        href="/pratique"
                        className="text-[#FF5218] hover:underline"
                      >
                        Tout le Lab →
                      </Link>
                    )}
                    {linkedProjects.length > 0 && (
                      <Link
                        href="/projets"
                        className="text-[#141413] hover:text-[#FF5218] hover:underline"
                      >
                        Tous les projets →
                      </Link>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {linkedExercises.map((ex) => {
                    const done = passedExerciseIds.has(ex.id);
                    return (
                      <Link
                        key={ex.id}
                        href={`/pratique/${ex.slug}`}
                        className="group rounded-2xl bg-white border border-[#E8E5DE] hover:border-[#FF5218] p-4 flex flex-col justify-between gap-3 transition-colors"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#FF5218]">
                              <Code2 className="w-3.5 h-3.5" />
                              Exercice · {ex.difficulty}
                            </span>
                            {done ? (
                              <Badge className="bg-[#EAF7EF] text-[#1D9A56] border-0 text-[10px] font-bold h-auto py-0.5 px-2">
                                <CheckCircle2 className="w-3 h-3 mr-1" />
                                Réussi
                              </Badge>
                            ) : (
                              <span className="text-[11px] font-mono font-bold text-[#6E6B65]">
                                +{ex.xpReward} XP
                              </span>
                            )}
                          </div>
                          <p className="text-sm font-extrabold text-[#141413] group-hover:text-[#FF5218] transition-colors">
                            {ex.title}
                          </p>
                          <p className="text-xs text-[#6E6B65] line-clamp-2">
                            {ex.description}
                          </p>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-[#6E6B65] pt-2 border-t border-[#F1EFEA]">
                          <span className="font-mono">
                            {ex.tests.length} tests · ~{ex.durationMinutes} min
                          </span>
                          <span className="font-bold text-[#141413] group-hover:text-[#FF5218] inline-flex items-center gap-1">
                            Pratiquer
                            <ArrowRight className="w-3 h-3" />
                          </span>
                        </div>
                      </Link>
                    );
                  })}

                  {linkedProjects.map((proj) => {
                    const sub = projectSubBySlug.get(proj.slug);
                    const published = Boolean(sub?.publishedToPortfolio);
                    return (
                      <Link
                        key={proj.id}
                        href={`/projets/${proj.slug}`}
                        className="group rounded-2xl bg-[#FAF8F5] border border-[#E8E5DE] hover:border-[#141413] p-4 flex flex-col justify-between gap-3 transition-colors"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#141413]">
                              <FolderGit2 className="w-3.5 h-3.5 text-[#FF5218]" />
                              Projet guidé · {proj.difficulty}
                            </span>
                            {published ? (
                              <Badge className="bg-[#EAF7EF] text-[#1D9A56] border-0 text-[10px] font-bold h-auto py-0.5 px-2">
                                Portfolio
                              </Badge>
                            ) : (
                              <span className="text-[11px] font-mono font-bold text-[#FF5218]">
                                +{proj.xpReward} XP
                              </span>
                            )}
                          </div>
                          <p className="text-sm font-extrabold text-[#141413] group-hover:text-[#FF5218] transition-colors">
                            {proj.title}
                          </p>
                          <p className="text-xs text-[#6E6B65] line-clamp-2">
                            {proj.tagline}
                          </p>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-[#6E6B65] pt-2 border-t border-[#E8E5DE]">
                          <span className="font-mono">
                            {proj.estimatedHours} · {proj.tests.length} critères
                          </span>
                          <span className="font-bold text-[#141413] group-hover:text-[#FF5218] inline-flex items-center gap-1">
                            {sub ? 'Continuer' : 'Démarrer'}
                            <ArrowRight className="w-3 h-3" />
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Avis des apprenants */}
            <div className="space-y-4">
              <h2 className="text-xl font-extrabold text-[#141413]">
                Avis des apprenants
              </h2>

              {courseReviews.length > 0 ? (
                <div className="space-y-3">
                  {courseReviews.map((rev) => (
                    <Card
                      key={rev.id}
                      className="rounded-2xl bg-white border border-[#E8E5DE] ring-0 p-5 gap-2 shadow-none"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#141413]">{rev.author}</span>
                        <span className="text-[#6E6B65]">{rev.date}</span>
                      </div>
                      <div className="flex items-center gap-1 text-[#FF5218]">
                        {Array.from({ length: rev.rating }).map((_, i) => (
                          <Star key={i} className="w-3.5 h-3.5 fill-current" />
                        ))}
                      </div>
                      <p className="text-sm text-[#3D3B37]">{rev.comment}</p>
                    </Card>
                  ))}
                </div>
              ) : (
                <Card className="rounded-2xl border border-dashed border-[#D8D4CC] bg-white/60 ring-0 p-6 gap-1.5 shadow-none">
                  <p className="text-sm font-bold text-[#141413]">Avis des apprenants</p>
                  <p className="text-xs text-[#6E6B65]">
                    Note moyenne et commentaires, affichés une fois que des apprenants ont suivi au
                    moins 30 % du cours.
                  </p>
                </Card>
              )}

              {/* Leave a review if progress >= 30% */}
              {progressPct >= 30 && (
                <Card className="rounded-2xl bg-white border border-[#E8E5DE] ring-0 p-5 shadow-none">
                  <form onSubmit={handleSubmitReview} className="space-y-3">
                    <p className="text-sm font-bold text-[#141413]">
                      Tu as complété {progressPct} % du cours — laisse ton avis
                    </p>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Button
                          key={star}
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => setRating(star)}
                          aria-label={`${star} étoiles`}
                          className="cursor-pointer hover:bg-[#FAF8F5]"
                        >
                          <Star
                            className={`w-5 h-5 ${
                              star <= rating ? 'fill-[#FF5218] text-[#FF5218]' : 'text-[#D8D4CC]'
                            }`}
                          />
                        </Button>
                      ))}
                    </div>
                    <Textarea
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      rows={2}
                      placeholder="Partage ce que ce cours t'a apporté..."
                      className="p-3 rounded-xl border-[#D8D4CC] bg-white text-sm"
                    />
                    <div className="flex items-center justify-between">
                      <Button
                        type="submit"
                        className="px-4 h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                      >
                        Publier mon avis
                      </Button>
                      {reviewMsg && (
                        <span className="text-xs font-semibold text-[#1D9A56]">{reviewMsg}</span>
                      )}
                    </div>
                  </form>
                </Card>
              )}
            </div>
          </div>

          {/* Right Sticky Purchase / Start Card */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24">
            {(() => {
              const isCourseUnavailable =
                course.status === 'Bientôt' || course.isAvailable === false;
              return (
                <Card className="rounded-2xl bg-white border border-[#E8E5DE] ring-0 py-0 gap-0 shadow-sm overflow-hidden">
                  <div className="relative h-44 bg-[#EFECE6] flex items-center justify-center">
                    <span className="font-mono text-6xl text-[#141413]">{course.iconText}</span>
                    {!isCourseUnavailable && firstLessonId && (
                      <button
                        type="button"
                        onClick={() =>
                          router.push(`/cours/${course.slug}/lecons/${firstLessonId}`)
                        }
                        className="absolute bottom-4 left-4 inline-flex items-center gap-2.5 text-xs font-bold text-[#141413] hover:text-[#FF5218] cursor-pointer"
                      >
                        <span className="w-9 h-9 rounded-full bg-[#141413] text-white flex items-center justify-center">
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        </span>
                        <span>Aperçu gratuit</span>
                      </button>
                    )}
                    {isCourseUnavailable && (
                      <Badge
                        variant="secondary"
                        className="absolute top-3.5 right-3.5 rounded-full bg-[#141413] text-white text-[11px] font-bold px-3 py-1 h-auto"
                      >
                        {course.status === 'Bientôt' ? 'Bientôt disponible' : 'Indisponible'}
                      </Badge>
                    )}
                  </div>

                  <div className="p-6 space-y-4">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#6E6B65]">
                        {isCourseUnavailable ? 'STATUT DU COURS' : 'INCLUS DANS PREMIUM'}
                      </p>
                      <p className="text-3xl font-extrabold text-[#141413] mt-1 tabular-nums">
                        {isCourseUnavailable ? (
                          <span className="text-2xl text-[#6E6B65]">
                            {course.status === 'Bientôt'
                              ? 'Bientôt disponible'
                              : 'Inscriptions fermées'}
                          </span>
                        ) : (
                          <>
                            3 500 FCFA{' '}
                            <span className="text-xs font-medium text-[#6E6B65]">/ mois</span>
                          </>
                        )}
                      </p>
                    </div>

                    {isCourseUnavailable ? (
                      <div className="space-y-3">
                        <Button
                          type="button"
                          disabled
                          className="w-full h-11 rounded-xl bg-[#E8E5DE] text-[#6E6B65] text-xs sm:text-sm font-bold cursor-not-allowed opacity-90"
                        >
                          {course.status === 'Bientôt'
                            ? 'Bientôt disponible — achat bloqué'
                            : 'Indisponible — achat bloqué'}
                        </Button>
                        <p className="text-xs text-center text-[#6E6B65] leading-relaxed">
                          {course.status === 'Bientôt'
                            ? 'Ce cours est en préparation. Les leçons et le paiement ouvriront dès sa publication.'
                            : 'Ce cours est temporairement indisponible. Les inscriptions et paiements sont suspendus.'}
                        </p>
                      </div>
                    ) : (
                      <>
                        <div className="space-y-2.5">
                          <Button
                            nativeButton={false}
                            render={<Link href="/paiement?plan=premium_monthly" />}
                            className="w-full h-11 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-sm font-bold"
                          >
                            Passer Premium
                          </Button>
                          {firstLessonId ? (
                            <Button
                              nativeButton={false}
                              variant="outline"
                              render={
                                <Link href={`/cours/${course.slug}/lecons/${firstLessonId}`} />
                              }
                              className="w-full h-11 rounded-xl border-[#D8D4CC] hover:bg-[#FAF8F5] text-[#141413] text-sm font-bold"
                            >
                              Commencer les 3 leçons gratuites
                            </Button>
                          ) : (
                            <p className="text-xs text-center font-semibold text-[#6E6B65] py-1">
                              Leçons bientôt disponibles
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-3 text-xs text-[#6E6B65]">
                          <Separator className="!w-auto flex-1 bg-[#E8E5DE]" />
                          <span>ou</span>
                          <Separator className="!w-auto flex-1 bg-[#E8E5DE]" />
                        </div>

                        <Button
                          nativeButton={false}
                          render={<Link href={`/paiement?course=${course.id}`} />}
                          className="w-full h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs sm:text-sm font-bold tabular-nums"
                        >
                          Acheter ce cours à vie ·{' '}
                          {course.lifetimePriceFcfa.toLocaleString('fr-FR')} FCFA
                        </Button>
                      </>
                    )}

                    <ul className="space-y-2 text-xs text-[#5C5953] pt-2">
                      <li>
                        • {course.lessonCount} leçons {course.format.toLowerCase()} et{' '}
                        {course.quizCount} quiz corrigés
                      </li>
                      <li>• PDF et code source du projet</li>
                      <li>• Exercices corrigés, XP et classement</li>
                    </ul>

                    {!isCourseUnavailable && (
                      <>
                        <Separator className="bg-[#F1EFEA]" />
                        <p className="text-[11px] text-[#8D8982]">
                          Paiement par Wave, Orange Money ou Visa.
                        </p>
                      </>
                    )}
                  </div>
                </Card>
              );
            })()}
          </aside>
        </div>
      </main>

      <Footer />
    </div>
  );
}
