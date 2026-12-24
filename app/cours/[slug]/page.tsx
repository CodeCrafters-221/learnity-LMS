import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Check, CheckCircle2, Code2, FolderGit2, Play } from 'lucide-react';
import { Navbar } from '@/components/layout/Navbar';
import { FooterServer } from '@/components/layout/FooterServer';
import { JsonLd } from '@/components/seo/JsonLd';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import {
  buildBreadcrumbJsonLd,
  buildCourseJsonLd,
} from '@/lib/seo/jsonld';
import { buildMetadata } from '@/lib/seo/metadata';
import { getCourseSeoData } from '@/lib/seo/server';
import { getCourseDetailPageData } from '@/lib/server/course-page';
import { loadStoreAsync } from '@/lib/server/store';
import { formatFcfa, getPremiumMonthlyPlan } from '@/lib/core/plans';
import { CourseFavoriteButton } from './_components/CourseFavoriteButton';
import { CourseProgramAccordion } from './_components/CourseProgramAccordion';
import { CourseReviewsSection } from './_components/CourseReviewsSection';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const course = await getCourseSeoData(slug);

  if (!course) {
    return buildMetadata({
      title: 'Formation introuvable',
      description: 'Cette formation n’est pas disponible sur Learnity.',
      path: `/cours/${slug}`,
      noIndex: true,
    });
  }

  const isIndexable = course.status === 'Publié';
  const title = `${course.title} — Formation ${course.technology} (${course.level})`;
  const description = `${course.subtitle} ${course.lessonCount} leçons (${course.totalDuration}), ${course.quizCount} quiz corrigés. 3 leçons gratuites sur Learnity.`;

  return buildMetadata({
    title,
    description,
    path: `/cours/${course.slug}`,
    useSegmentOgImage: true,
    keywords: [
      course.title,
      course.technology,
      course.domain,
      `formation ${course.technology}`,
      `cours ${course.technology} français`,
      ...course.tags,
    ],
    noIndex: !isIndexable,
  });
}

export default async function CourseDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const [seoCourse, course] = await Promise.all([
    getCourseSeoData(slug),
    getCourseDetailPageData(slug),
  ]);

  if (!course) {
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
        <FooterServer />
      </div>
    );
  }

  const isCourseUnavailable =
    course.status === 'Bientôt' || !course.isAvailable;
  const store = await loadStoreAsync();
  const premiumMonthlyPlan = getPremiumMonthlyPlan(store.plans);
  const hasFullAccess = !isCourseUnavailable && course.hasFullAccess;
  const accessEyebrow =
    course.accessKind === 'lifetime'
      ? 'ACHETÉ À VIE'
      : course.accessKind === 'free'
        ? 'COURS GRATUIT'
        : course.accessKind === 'staff'
          ? 'ACCÈS ÉQUIPE'
          : 'TON ABONNEMENT PREMIUM';

  return (
    <>
      {seoCourse && (
        <JsonLd
          data={[
            buildCourseJsonLd({
              slug: seoCourse.slug,
              title: seoCourse.title,
              description: seoCourse.subtitle,
              level: seoCourse.level,
              technology: seoCourse.technology,
              domain: seoCourse.domain,
              totalDuration: seoCourse.totalDuration,
              lifetimePriceFcfa: seoCourse.lifetimePriceFcfa,
              lessonCount: seoCourse.lessonCount,
              ratingValue: seoCourse.ratingValue,
              reviewCount: seoCourse.reviewCount,
              ueCode: seoCourse.ueCode,
            }),
            buildBreadcrumbJsonLd([
              { name: 'Accueil', path: '/' },
              { name: 'Formations', path: '/formations' },
              { name: seoCourse.title, path: `/cours/${seoCourse.slug}` },
            ]),
          ]}
        />
      )}

      <div className="min-h-screen flex flex-col bg-[#FAF8F5]">
        <Navbar />

        {/* Dark Hero Header Band */}
        <section className="bg-[#141413] text-white py-10 sm:py-14">
          <div className="max-w-[1140px] mx-auto px-4 sm:px-6 space-y-5">
            <nav aria-label="Fil d'Ariane" className="text-xs text-[#9C978F]">
              <ol className="flex flex-wrap items-center gap-1.5">
                <li>
                  <Link href="/formations" className="hover:text-white">
                    Cours
                  </Link>
                </li>
                <li aria-hidden="true">›</li>
                <li>
                  <Link
                    href={`/formations?domaine=${encodeURIComponent(course.domain)}`}
                    className="hover:text-white"
                  >
                    {course.domain}
                  </Link>
                </li>
                <li aria-hidden="true">›</li>
                <li aria-current="page" className="text-white">
                  {course.technology}
                </li>
              </ol>
            </nav>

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

              <CourseFavoriteButton
                courseId={course.id}
                initialIsFavorite={course.initialIsFavorite}
              />
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#A6A199] pt-2">
              <span>
                {course.formatLabel} · {course.lessonCount}{' '}
                {course.lessonCount <= 1 ? 'leçon' : 'leçons'}
              </span>
              {course.quizCount > 0 && (
                <span>
                  {course.quizCount} quiz {course.hasFinalTest ? '· 1 test final' : ''}
                </span>
              )}
              {course.totalDuration && <span>{course.totalDuration}</span>}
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
                      {course.prerequisiteCourseTitle ?? 'Voir le cours prérequis'}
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

              {/* Programme (îlot interactif) */}
              <CourseProgramAccordion
                courseSlug={course.slug}
                courseStatus={course.status}
                isCourseAvailable={course.isAvailable}
                lessonCount={course.lessonCount}
                quizCount={course.quizCount}
                chapters={course.chapters}
              />

              {/* Pratique & Projets liés à ce cours */}
              {(course.linkedExercises.length > 0 || course.linkedProjects.length > 0) && (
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
                      {course.linkedExercises.length > 0 && (
                        <Link
                          href="/pratique"
                          className="text-[#FF5218] hover:underline"
                        >
                          Tout le Lab →
                        </Link>
                      )}
                      {course.linkedProjects.length > 0 && (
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
                    {course.linkedExercises.map((ex) => (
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
                            <span className="text-[11px] font-mono font-bold text-[#6E6B65]">
                              +{ex.xpReward} XP
                            </span>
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
                            {ex.testCount} tests · ~{ex.durationMinutes} min
                          </span>
                          <span className="font-bold text-[#141413] group-hover:text-[#FF5218] inline-flex items-center gap-1">
                            Pratiquer
                            <ArrowRight className="w-3 h-3" />
                          </span>
                        </div>
                      </Link>
                    ))}

                    {course.linkedProjects.map((proj) => (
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
                            <span className="text-[11px] font-mono font-bold text-[#FF5218]">
                              +{proj.xpReward} XP
                            </span>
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
                            {proj.estimatedHours} · {proj.testCount} critères
                          </span>
                          <span className="font-bold text-[#141413] group-hover:text-[#FF5218] inline-flex items-center gap-1">
                            Démarrer
                            <ArrowRight className="w-3 h-3" />
                          </span>
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {/* Avis des apprenants (îlot interactif) */}
              <CourseReviewsSection
                courseId={course.id}
                courseSlug={course.slug}
                initialReviews={course.reviews}
                initialProgressPct={course.initialProgressPct}
              />
            </div>

            {/* Right Sticky Purchase / Start Card */}
            <aside className="lg:col-span-4 lg:sticky lg:top-24">
              <Card className="rounded-2xl bg-white border border-[#E8E5DE] ring-0 py-0 gap-0 shadow-sm overflow-hidden">
                <div className="relative h-44 bg-[#EFECE6] flex items-center justify-center">
                  <span className="font-mono text-6xl text-[#141413]">{course.iconText}</span>
                  {!isCourseUnavailable && course.firstLessonId && (
                    <Link
                      href={`/cours/${course.slug}/lecons/${course.firstLessonId}`}
                      className="absolute bottom-4 left-4 inline-flex items-center gap-2.5 text-xs font-bold text-[#141413] hover:text-[#FF5218]"
                    >
                      <span className="w-9 h-9 rounded-full bg-[#141413] text-white flex items-center justify-center">
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </span>
                      <span>Aperçu gratuit</span>
                    </Link>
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
                      {isCourseUnavailable
                        ? 'STATUT DU COURS'
                        : hasFullAccess
                          ? accessEyebrow
                          : 'INCLUS DANS PREMIUM'}
                    </p>
                    <p className="text-3xl font-extrabold text-[#141413] mt-1 tabular-nums">
                      {isCourseUnavailable ? (
                        <span className="text-2xl text-[#6E6B65]">
                          {course.status === 'Bientôt'
                            ? 'Bientôt disponible'
                            : 'Inscriptions fermées'}
                        </span>
                      ) : hasFullAccess ? (
                        <span className="inline-flex items-center gap-2 text-2xl">
                          <CheckCircle2 className="w-6 h-6 text-[#1D9A56] shrink-0" />
                          Tu as accès à tout
                        </span>
                      ) : premiumMonthlyPlan ? (
                        <>
                          {formatFcfa(premiumMonthlyPlan.priceFcfa)}{' '}
                          <span className="text-xs font-medium text-[#6E6B65]">
                            {premiumMonthlyPlan.periodLabel || '/ mois'}
                          </span>
                        </>
                      ) : (
                        <span className="text-2xl text-[#6E6B65]">Premium</span>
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
                  ) : hasFullAccess ? (
                    <div className="space-y-2.5">
                      {course.firstLessonId ? (
                        <Button
                          nativeButton={false}
                          render={
                            <Link href={`/cours/${course.slug}/lecons/${course.firstLessonId}`} />
                          }
                          className="w-full h-11 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-sm font-bold"
                        >
                          {course.initialProgressPct > 0 ? 'Reprendre le cours' : 'Commencer le cours'}
                        </Button>
                      ) : (
                        <p className="text-xs text-center font-semibold text-[#6E6B65] py-1">
                          Leçons bientôt disponibles
                        </p>
                      )}
                      {(course.accessKind === 'premium' || course.accessKind === 'lifetime') && (
                        <Button
                          nativeButton={false}
                          variant="outline"
                          render={<Link href="/abonnement" />}
                          className="w-full h-11 rounded-xl border-[#D8D4CC] hover:bg-[#FAF8F5] text-[#141413] text-sm font-bold"
                        >
                          {course.accessKind === 'lifetime'
                            ? 'Voir mes achats à vie'
                            : 'Gérer mon abonnement'}
                        </Button>
                      )}
                      <p className="text-xs text-center text-[#6E6B65] leading-relaxed">
                        Toutes les leçons, quiz, exercices et supports (PDF et code source) sont
                        débloqués pour ton compte.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-2.5">
                        <Button
                          nativeButton={false}
                          render={
                            <Link
                              href={`/paiement?plan=${premiumMonthlyPlan?.id ?? 'premium_monthly'}`}
                            />
                          }
                          className="w-full h-11 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-sm font-bold"
                        >
                          Passer Premium
                        </Button>
                        {course.firstLessonId ? (
                          <Button
                            nativeButton={false}
                            variant="outline"
                            render={
                              <Link href={`/cours/${course.slug}/lecons/${course.firstLessonId}`} />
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

                  {!isCourseUnavailable && !hasFullAccess && (
                    <>
                      <Separator className="bg-[#F1EFEA]" />
                      <p className="text-[11px] text-[#8D8982]">
                        Paiement par Wave ou Orange Money via WhatsApp.
                      </p>
                    </>
                  )}
                </div>
              </Card>
            </aside>
          </div>
        </main>

        <FooterServer />
      </div>
    </>
  );
}
