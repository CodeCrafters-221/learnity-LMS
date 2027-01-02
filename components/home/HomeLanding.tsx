'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from 'convex/react';
import { motion, MotionConfig } from 'motion/react';
import { Check, ChevronRight, X } from 'lucide-react';
import { api } from '@/convex/_generated/api';
import { CourseArtwork } from '@/components/shared/CourseArtwork';
import { NewsletterBanner } from '@/components/shared/NewsletterBanner';
import { useAppState } from '@/components/providers/AppProvider';
import { computeCourseRealStats, formatCourseMetaLine } from '@/lib/core/course-stats';
import { isStaffRole } from '@/lib/core/rbac';
import { canAccessUnchk } from '@/lib/core/unchk-access';
import {
  formatFcfa,
  getPlanCtaLabel,
  getPlanDiscountPercent,
  getPlansForDisplay,
} from '@/lib/core/plans';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const SEMESTERS_BY_LEVEL: Record<'L1' | 'L2' | 'L3', ('S1' | 'S2' | 'S3' | 'S4' | 'S5')[]> = {
  L1: ['S1', 'S2'],
  L2: ['S3', 'S4'],
  L3: ['S5'],
};

// Variants assignés par index lorsque les domaines viennent de Convex
const DOMAIN_VARIANTS = ['orange', 'dark', 'yellow', 'cream', 'cream'] as const;
type DomainVariant = (typeof DOMAIN_VARIANTS)[number];

// Icon hints basés sur des mots-clés du domaine
function guessIconText(domain: string): string {
  const d = domain.toLowerCase();
  if (d.includes('web') && !d.includes('design')) return '</>';
  if (d.includes('mobile')) return '▢';
  if (d.includes('ia') || d.includes('intelligence') || d.includes('ai')) return 'AI';
  if (d.includes('design')) return 'Aa';
  if (d.includes('commerce') || d.includes('shop')) return '₣';
  return domain.slice(0, 2).toUpperCase();
}

// Données de fallback utilisées si Convex n'est pas encore peuplé
const FALLBACK_DOMAINS = [
  {
    id: 'web',
    title: 'Développement web',
    shortDesc: 'HTML, CSS, JavaScript, React',
    desc: "HTML, CSS, JavaScript, React, Next.js, Node.js : du premier site à l'app complète.",
    variant: 'orange' as DomainVariant,
    iconText: '</>',
    soon: false,
    href: `/formations?domaine=${encodeURIComponent('Développement web')}`,
  },
  {
    id: 'mobile',
    title: 'Développement mobile',
    shortDesc: 'Flutter, React Native',
    desc: 'Flutter et React Native : publie ta première app sur ton téléphone.',
    variant: 'dark' as DomainVariant,
    iconText: '▢',
    soon: false,
    href: `/formations?domaine=${encodeURIComponent('Développement mobile')}`,
  },
  {
    id: 'ia',
    title: 'IA',
    shortDesc: "Coder plus vite avec l'IA",
    desc: "Coder plus vite avec l'IA, sans perdre en compétences.",
    variant: 'yellow' as DomainVariant,
    iconText: 'AI',
    soon: false,
    href: '/formations?domaine=IA',
  },
  {
    id: 'design',
    title: 'Web design',
    shortDesc: 'Figma, UI et UX',
    desc: 'Figma, UI et UX : des interfaces claires et belles.',
    variant: 'cream' as DomainVariant,
    iconText: 'Aa',
    soon: false,
    href: `/formations?domaine=${encodeURIComponent('Web design')}`,
  },
  {
    id: 'ecom',
    title: 'E-commerce',
    shortDesc: 'Boutique en ligne',
    desc: 'Lancer et faire tourner ta boutique en ligne.',
    variant: 'cream' as DomainVariant,
    iconText: '₣',
    soon: false,
    href: '/formations?domaine=E-commerce',
  },
];

import type { CategoryNode } from '@/lib/core/types';
import type { PublicCourseCard } from '@/lib/server/formations-page';

export function HomeLanding({
  initialCourses = [],
  initialCategories = [],
}: {
  initialCourses?: PublicCourseCard[];
  initialCategories?: CategoryNode[];
} = {}) {
  const router = useRouter();
  const { state } = useAppState();
  const showUnchk = canAccessUnchk(state?.user);

  const liveCategories = useQuery(api.categories.list, {});
  const resolvedCategories =
    liveCategories && liveCategories.length > 0
      ? liveCategories
      : initialCategories.length > 0
        ? initialCategories
        : null;

  // Build domain list from Convex categories or SSR initialCategories, falling back to static data
  const domains =
    resolvedCategories && resolvedCategories.length > 0
      ? resolvedCategories.map((cat, idx) => ({
          id: 'slug' in cat ? cat.slug : cat.id,
          title: cat.domain,
          shortDesc: cat.technologies.slice(0, 3).join(', ') || cat.domain,
          desc:
            ('description' in cat ? cat.description : undefined) ||
            (cat.technologies.length > 0
              ? `${cat.technologies.slice(0, 4).join(', ')} et plus encore.`
              : cat.domain),
          variant: DOMAIN_VARIANTS[idx % DOMAIN_VARIANTS.length],
          iconText: guessIconText(cat.domain),
          soon: false,
          href: `/formations?domaine=${encodeURIComponent(cat.domain)}`,
        }))
      : FALLBACK_DOMAINS;

  const [heroChoice, setHeroChoice] = useState<'B' | 'C'>('B');
  const [demoQuizChoice, setDemoQuizChoice] = useState<'A' | 'B'>('A');
  const [filiere, setFiliere] = useState("Informatique, Développement d'Applications (IDA)");
  const [level, setLevel] = useState<'L1' | 'L2' | 'L3'>('L3');
  const [semester, setSemester] = useState<'S1' | 'S2' | 'S3' | 'S4' | 'S5'>('S5');

  const handleLevelChange = (nextLevel: 'L1' | 'L2' | 'L3') => {
    setLevel(nextLevel);
    setSemester(SEMESTERS_BY_LEVEL[nextLevel][0]);
  };

  const defaultFeaturedIds = new Set([
    'course_html_css',
    'course_react',
    'course_nextjs',
    'course_flutter',
  ]);
  const sourceCourses =
    state?.courses && state.courses.length > 0 ? state.courses : initialCourses;
  const featuredCourses = sourceCourses.filter((c) => {
    if (c.status === 'Brouillon' || c.status === 'Archivé') return false;
    if (c.showOnLanding === false) return false;
    if (c.showOnLanding === true) return true;
    return defaultFeaturedIds.has(c.id);
  });

  const allCatalogCourses = showUnchk
    ? [...(state?.courses ?? []), ...(state?.renforcementCourses ?? [])]
    : [...(state?.courses ?? [])];
  const quizzesWithQuestions = (state?.quizzes ?? []).filter((q) => q.questions.length > 0);
  const candidateQuizzes =
    quizzesWithQuestions.length > 0 ? quizzesWithQuestions : (state?.quizzes ?? []);

  const accessibleQuiz = candidateQuizzes.find((quiz) => {
    const course = allCatalogCourses.find((c) => c.id === quiz.courseId);
    const hasPreviewLessonUnlock =
      course?.chapters.some((ch) =>
        ch.lessons.some((l) => {
          if (l.type !== 'Quiz' || l.quizId !== quiz.id) return false;
          const unlocked =
            (l as unknown as { unlocked?: boolean }).unlocked ?? l.previewRank === 1;
          return unlocked;
        })
      ) ?? false;

    return (
      isStaffRole(state?.user?.role) ||
      Boolean(course?.accessInfo.canAccessQuiz) ||
      hasPreviewLessonUnlock
    );
  });

  const tryQuizHref = accessibleQuiz
    ? `/quiz/${accessibleQuiz.id}`
    : candidateQuizzes.length > 0
      ? state?.user
        ? '/mes-quiz'
        : `/quiz/${candidateQuizzes[0].id}`
      : '/formations';

  return (
    <MotionConfig reducedMotion="user">
    <div>
      {/* HERO SECTION (Page 1 & Mobile Page 26) */}
      <section className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-10 sm:pt-14 pb-12">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Copy */}
          <motion.div
            initial={false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28 }}
            className="md:col-span-6 space-y-6"
          >
            <Badge
              variant="outline"
              className="h-auto inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border-border text-[11px] font-bold tracking-wider uppercase text-muted-foreground"
            >
              <span className="w-2 h-2 rounded-full bg-[#FF5218]" aria-hidden="true" />
              <span>WEB · MOBILE · IA</span>
            </Badge>

            <h1 className="text-[38px] md:text-[42px] lg:text-[54px] font-extrabold tracking-tight leading-[1.05] text-foreground text-balance">
              Le <span className="highlight-yellow">déclic</span> qui lance ta carrière tech
              <span className="text-[#FF5218]">.</span>
            </h1>

            <p className="text-base lg:text-lg text-[#5C5953] leading-relaxed max-w-xl">
              Des cours clairs en vidéo et en texte, du code à copier, des quiz corrigés et des
              projets concrets pour apprendre le développement web et mobile.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
              <Button
                nativeButton={false}
                render={<Link href="/inscription" />}
                className="h-auto px-6 py-3.5 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold text-center whitespace-nowrap"
              >
                Commencer gratuitement
              </Button>
              <Button
                nativeButton={false}
                variant="outline"
                render={<Link href="/formations" />}
                className="h-auto px-6 py-3.5 rounded-xl bg-white hover:bg-muted border-input text-foreground text-sm font-bold text-center whitespace-nowrap"
              >
                Voir les cours
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-[#5C5953] pt-1">
              <span className="inline-flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 text-[#1D9A56]" />
                Gratuit pour commencer
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 text-[#1D9A56]" />
                Sans carte bancaire
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 text-[#1D9A56]" />
                Wave et Orange Money acceptés
              </span>
            </div>
          </motion.div>

          {/* Right Hero Mockup Card (Desktop & Tablet Preview Page 1) */}
          <motion.div
            initial={false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, delay: 0.06 }}
            className="hidden md:block md:col-span-6 relative pb-8"
          >
            <div className="relative ml-auto max-w-[490px] w-full">
              {/* Orange sphere accent top right */}
              <div
                className="absolute -top-5 -right-4 lg:-top-7 lg:-right-7 w-16 h-16 lg:w-20 lg:h-20 rounded-full bg-[#FF5218] z-20 pointer-events-none"
                aria-hidden="true"
              />
              {/* Yellow bar bottom left */}
              <div
                className="absolute -bottom-6 left-6 lg:left-10 w-48 lg:w-64 h-7 rounded bg-[#FCE068] z-0 pointer-events-none"
                aria-hidden="true"
              />

              {/* Dark Container */}
              <div className="relative z-10 rounded-3xl bg-[#141413] p-5 lg:p-6 pt-6 lg:pt-7 pb-14 shadow-xl">
                {/* Floating Quiz Card */}
                <Card className="bg-white rounded-2xl p-4 lg:p-5 shadow-lg border-0 ring-0 gap-4">
                  <div className="flex items-center justify-between pr-10 text-[11px] font-mono text-muted-foreground">
                    <span>Question 04 / 20</span>
                    <span className="tabular-nums">01:45</span>
                  </div>
                  <Progress
                    value={33}
                    trackClassName="h-1.5 bg-muted"
                    indicatorClassName="bg-[#FF5218]"
                  />
                  <p className="text-sm font-bold text-foreground">
                    Que renvoie typeof null en JavaScript ?
                  </p>

                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => setHeroChoice('B')}
                      className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-left text-xs font-semibold transition-colors cursor-pointer ${
                        heroChoice === 'B'
                          ? 'bg-[#EAF7EF] border-[#28A766] text-[#14532D]'
                          : 'bg-white border-border text-foreground hover:bg-background'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <span className="w-6 h-6 rounded-md bg-white border border-input flex items-center justify-center font-mono text-[11px]">
                          B
                        </span>
                        <span className="font-mono">&quot;object&quot;</span>
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#1D9A56] font-bold">
                        <Check className="w-3.5 h-3.5" />
                        Juste
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setHeroChoice('C')}
                      className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-left text-xs font-semibold transition-colors cursor-pointer ${
                        heroChoice === 'C'
                          ? 'bg-[#FEECEE] border-[#D9383A] text-[#7F1D1D]'
                          : 'bg-white border-border text-[#5C5953] hover:bg-background'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <span className="w-6 h-6 rounded-md bg-background border border-border flex items-center justify-center font-mono text-[11px]">
                          C
                        </span>
                        <span className="font-mono">&quot;null&quot;</span>
                      </span>
                      {heroChoice === 'C' && (
                        <span className="text-[#D9383A] font-bold text-[11px]">Bug historique JS</span>
                      )}
                    </button>
                  </div>
                </Card>

                {/* Overlapping Progress Card */}
                <Card className="absolute -bottom-8 right-2 lg:-right-4 w-[250px] lg:w-[290px] bg-white rounded-2xl p-4 shadow-xl border border-border ring-0 gap-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#FF5218]">
                    TA PROGRESSION
                  </p>
                  <p className="text-xs font-bold text-foreground">
                    React : de zéro à ta première app
                  </p>
                  <Progress
                    value={62}
                    trackClassName="h-1.5 bg-muted"
                    indicatorClassName="bg-[#FF5218]"
                  />
                  <div className="flex items-center justify-between text-[11px] font-mono">
                    <span className="text-muted-foreground">62 %</span>
                    <span className="font-bold text-[#1D9A56]">+50 XP</span>
                  </div>
                </Card>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* QUE VEUX-TU APPRENDRE ? (Page 1 & Mobile Page 26) */}
      <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-10">
        <h2 className="text-2xl sm:text-[26px] font-extrabold tracking-tight text-foreground mb-6">
          Que veux-tu apprendre ?
        </h2>

        {/* Mobile Stacked List (all 5 domains accessible) */}
        <div className="md:hidden space-y-3">
          {domains.map((d) => (
            <Link
              key={d.id}
              href={d.href}
              className="flex items-center justify-between p-4 rounded-2xl bg-white border border-border hover:border-[#141413] transition-colors"
            >
              <div className="flex items-center gap-3.5">
                <div
                  className={`w-11 h-11 rounded-xl flex items-center justify-center font-mono font-bold text-sm shrink-0 ${
                    d.variant === 'orange'
                      ? 'bg-[#FF5218] text-[#141413]'
                      : d.variant === 'dark'
                        ? 'bg-[#141413] text-[#FF5218]'
                        : d.variant === 'yellow'
                          ? 'bg-[#FCE068] text-[#141413]'
                          : 'bg-muted text-foreground border border-border'
                  }`}
                >
                  {d.iconText}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-foreground">{d.title}</span>
                    {d.soon && (
                      <Badge
                        variant="secondary"
                        className="h-auto px-1.5 py-0.5 rounded bg-muted text-muted-foreground text-[10px] font-bold uppercase"
                      >
                        BIENTÔT
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">{d.shortDesc}</p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
            </Link>
          ))}
        </div>

        {/* Tablet 3-col / Desktop 5-col Grid */}
        <div className="hidden md:grid md:grid-cols-3 lg:grid-cols-5 gap-4">
          {domains.map((d) => (
            <Link
              key={d.id}
              href={d.href}
              className="group rounded-2xl bg-white border border-border hover:border-[#141413] transition-all flex flex-col overflow-hidden"
            >
              <CourseArtwork
                variant={d.variant}
                iconText={d.iconText}
                topLeftBadge={d.soon ? 'BIENTÔT' : undefined}
                heightClass="h-28"
              />
              <div className="p-4 space-y-2 flex-1">
                <h3 className="text-sm font-bold text-foreground group-hover:text-[#FF5218] transition-colors">
                  {d.title}
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{d.desc}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* RENFORCEMENT UNCHK BANNER (Page 1 & Mobile Page 26) */}
      <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8">
        <div className="rounded-3xl bg-highlight-surface bg-linear-to-br from-highlight-surface to-highlight-surface-to p-6 sm:p-10 lg:p-12 border border-highlight-border">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-6 space-y-5">
              <p className="text-[11px] font-bold uppercase tracking-widest text-highlight-eyebrow">
                RENFORCEMENT · UNCHK
              </p>
              <h2 className="text-2xl sm:text-[34px] font-extrabold tracking-tight leading-[1.12] text-foreground">
                Étudiant à l&apos;UNCHK ? Ton semestre,{' '}
                <span className="highlight-white">UE par UE</span>.
              </h2>

              <ul className="space-y-3 text-sm text-foreground font-medium">
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#1D9A56] shrink-0 mt-0.5" />
                  <span>
                    Des résumés et des guides complets, calés sur le programme de chaque UE
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#1D9A56] shrink-0 mt-0.5" />
                  <span>Les notions difficiles expliquées avec du code</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#1D9A56] shrink-0 mt-0.5" />
                  <span>Une prépa examen : examen blanc et questions à préparer</span>
                </li>
              </ul>

              <p className="text-xs text-highlight-muted leading-relaxed pt-1">
                Learnity est indépendant de l&apos;UNCHK. Cours conçus par l&apos;équipe Learnity en
                suivant le programme.
              </p>
            </div>

            <div className="lg:col-span-6">
              <Card className="bg-white rounded-2xl p-5 sm:p-6 shadow-sm border border-border ring-0 gap-4">
                <h3 className="text-base font-extrabold text-foreground">
                  Trouve ton semestre
                </h3>

                <div className="space-y-1.5">
                  <Label htmlFor="home-filiere" className="text-xs font-semibold text-muted-foreground">
                    Filière
                  </Label>
                  <Select
                    value={filiere}
                    onValueChange={(v) => {
                      if (v !== null) setFiliere(v);
                    }}
                  >
                    <SelectTrigger
                      id="home-filiere"
                      className="w-full !h-11 px-3 rounded-xl border-input bg-white text-sm font-medium text-foreground"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(state?.filieres?.filter((f) => f.status === 'Ouverte') ?? []).length > 0 ? (
                        state!.filieres
                          .filter((f) => f.status === 'Ouverte')
                          .map((f) => (
                            <SelectItem key={f.id} value={f.name}>
                              {f.name}
                            </SelectItem>
                          ))
                      ) : (
                        <SelectItem value="Informatique, Développement d'Applications (IDA)">
                          Informatique, Développement d&apos;Applications (IDA)
                        </SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="home-niveau" className="text-xs font-semibold text-muted-foreground">
                      Niveau
                    </Label>
                    <Select
                      value={level}
                      onValueChange={(v) => {
                        if (v === 'L1' || v === 'L2' || v === 'L3') {
                          handleLevelChange(v);
                        }
                      }}
                    >
                      <SelectTrigger
                        id="home-niveau"
                        className="w-full !h-11 px-3 rounded-xl border-input bg-white text-sm font-medium text-foreground"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="L1">L1</SelectItem>
                        <SelectItem value="L2">L2</SelectItem>
                        <SelectItem value="L3">L3</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="home-semestre" className="text-xs font-semibold text-muted-foreground">
                      Semestre
                    </Label>
                    <Select
                      value={semester}
                      onValueChange={(v) => {
                        if (v === 'S1' || v === 'S2' || v === 'S3' || v === 'S4' || v === 'S5') {
                          setSemester(v);
                        }
                      }}
                    >
                      <SelectTrigger
                        id="home-semestre"
                        className="w-full !h-11 px-3 rounded-xl border-input bg-white text-sm font-medium text-foreground"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SEMESTERS_BY_LEVEL[level].map((s) => (
                          <SelectItem key={s} value={s}>
                            {s}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <Button
                  type="button"
                  onClick={() =>
                    router.push(`/renforcement/mon-semestre?level=${level}&semester=${semester}`)
                  }
                  className="w-full h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold cursor-pointer"
                >
                  Voir mon semestre
                </Button>

                <div className="text-center">
                  <Link
                    href="/renforcement"
                    className="text-xs font-semibold text-[#D94312] underline underline-offset-4 hover:text-[#FF5218]"
                  >
                    Découvrir le renforcement →
                  </Link>
                </div>
              </Card>
            </div>
          </div>
        </div>
      </section>

      {/* LA MÉTHODE (Page 2 top) */}
      <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12">
        <div className="space-y-2 mb-10">
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF5218]">
            LA MÉTHODE
          </p>
          <h2 className="text-2xl sm:text-[34px] font-extrabold tracking-tight text-foreground">
            Apprendre, pratiquer, <span className="highlight-yellow">construire</span>.
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="pt-5 border-t-2 border-[#141413] space-y-2.5">
            <span className="text-xs font-mono font-bold text-[#FF5218]">01</span>
            <h3 className="text-lg font-extrabold text-foreground">Apprendre</h3>
            <p className="text-sm text-[#5C5953] leading-relaxed">
              Des leçons courtes en vidéo ou en texte, avec du code à copier à chaque étape.
            </p>
          </div>
          <div className="pt-5 border-t-2 border-[#141413] space-y-2.5">
            <span className="text-xs font-mono font-bold text-[#FF5218]">02</span>
            <h3 className="text-lg font-extrabold text-foreground">Pratiquer</h3>
            <p className="text-sm text-[#5C5953] leading-relaxed">
              Des exercices et un quiz corrigé après chaque chapitre, avec une explication pour
              chaque erreur.
            </p>
          </div>
          <div className="pt-5 border-t-2 border-[#141413] space-y-2.5">
            <span className="text-xs font-mono font-bold text-[#FF5218]">03</span>
            <h3 className="text-lg font-extrabold text-foreground">Construire</h3>
            <p className="text-sm text-[#5C5953] leading-relaxed">
              Des projets concrets pour ton portfolio, des XP à chaque étape et un classement par
              cours.
            </p>
          </div>
        </div>
      </section>

      {/* COURS À LA UNE (Page 2 middle) */}
      <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-10">
        <div className="flex items-center justify-between gap-4 mb-6">
          <h2 className="text-2xl sm:text-[26px] font-extrabold tracking-tight text-foreground">
            Cours à la une
          </h2>
          <Link
            href="/formations"
            className="text-xs sm:text-sm font-semibold text-[#D94312] underline underline-offset-4 hover:text-[#FF5218] whitespace-nowrap"
          >
            Tout le catalogue →
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {featuredCourses.map((course) => {
            const isUnavailable = course.isAvailable === false || course.status === 'Bientôt';
            const realStats =
              'chapters' in course
                ? computeCourseRealStats(course)
                : {
                    formatLabel: course.formatLabel,
                    lessonCount: course.lessonCount,
                    quizCount: course.quizCount,
                    totalDuration: course.totalDuration,
                  };
            const metaLine = formatCourseMetaLine({
              formatLabel: realStats.formatLabel,
              lessonCount: realStats.lessonCount,
              quizCount: realStats.quizCount,
            });
            return (
              <Link
                key={course.id}
                href={`/cours/${course.slug}`}
                className={`group rounded-2xl bg-white border border-border hover:border-[#141413] transition-all flex flex-col overflow-hidden ${
                  isUnavailable ? 'opacity-85' : ''
                }`}
              >
                <div className="relative">
                  <CourseArtwork
                    variant={course.accentVariant}
                    iconText={course.iconText}
                    coverColor={course.coverColor}
                    coverImageUrl={course.coverImageUrl}
                    alt={course.title}
                    bottomBadge={course.technology.toUpperCase()}
                    heightClass="h-36"
                  />
                  {isUnavailable && (
                    <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-[#141413]/85 text-white text-[10px] font-bold">
                      {course.isAvailable === false ? 'Indisponible' : 'Bientôt'}
                    </span>
                  )}
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                  <div className="space-y-1.5">
                    <p className="text-xs text-muted-foreground">
                      {course.domain} · {course.technology}
                    </p>
                    <h3 className="text-base font-extrabold text-foreground leading-snug group-hover:text-[#FF5218] transition-colors">
                      {course.title}
                    </h3>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <p className="truncate">{metaLine}</p>
                    {realStats.totalDuration && (
                      <span className="font-mono tabular-nums shrink-0">
                        {realStats.totalDuration}
                      </span>
                    )}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* QUIZ CORRIGÉS DARK SECTION (Page 2 bottom) */}
      <section className="bg-[#141413] text-white py-14 sm:py-16 my-8">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-5 space-y-5">
              <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF5218]">
                QUIZ CORRIGÉS
              </p>
              <h2 className="text-3xl sm:text-[36px] font-extrabold tracking-tight leading-[1.1]">
                Une erreur ? On t&apos;explique pourquoi.
              </h2>
              <p className="text-sm text-[#A6A199] leading-relaxed">
                Chaque réponse est corrigée avec une explication. Refais le quiz autant de fois que
                nécessaire : les XP ne comptent qu&apos;à la première réussite, la compréhension,
                elle, reste.
              </p>
              <Button
                nativeButton={false}
                render={<Link href={tryQuizHref} />}
                className="h-auto inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-sm font-bold"
              >
                <span>Essayer un quiz →</span>
              </Button>
            </div>

            <div className="lg:col-span-7">
              <Card className="rounded-2xl bg-[#1D1C1A] border border-[#2D2B27] ring-0 p-6 gap-4 text-white shadow-none">
                <h3 className="text-base font-bold text-white">
                  Quelle est la différence entre let et const ?
                </h3>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => setDemoQuizChoice('A')}
                    className={`w-full flex items-center justify-between px-4 py-3 rounded-xl border text-left text-xs sm:text-sm transition-colors cursor-pointer ${
                      demoQuizChoice === 'A'
                        ? 'bg-[#341A1A] border-[#B43C3C] text-[#F9D5D5]'
                        : 'bg-[#171614] border-[#2E2C28] text-[#B8B3AA] hover:border-[#4A4741]'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <span className="font-mono text-xs text-[#9C978F]">A</span>
                      <span>Aucune : ce sont deux synonymes</span>
                    </span>
                    {demoQuizChoice === 'A' && (
                      <span className="inline-flex items-center gap-1 text-[#F87171] font-semibold text-xs whitespace-nowrap">
                        <X className="w-3.5 h-3.5" />
                        Ta réponse
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setDemoQuizChoice('B')}
                    className="w-full flex items-center justify-between px-4 py-3 rounded-xl border bg-[#162C20] border-[#288B53] text-[#D7F5E3] text-left text-xs sm:text-sm cursor-pointer"
                  >
                    <span className="flex items-center gap-3">
                      <span className="font-mono text-xs text-[#6EE7B7]">B</span>
                      <span className="font-medium">
                        const empêche de réassigner la variable
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#34D399] font-semibold text-xs whitespace-nowrap">
                      <Check className="w-3.5 h-3.5" />
                      Juste
                    </span>
                  </button>
                </div>

                <div className="rounded-xl bg-[#242320] p-4 text-xs text-[#D8D4CC] leading-relaxed">
                  <span className="font-bold text-[#FCE068]">Explication.</span> Avec{' '}
                  <code className="font-mono text-white">const total = 0;</code> puis{' '}
                  <code className="font-mono text-white">total = 5;</code>, JavaScript lève une
                  erreur. Avec <code className="font-mono text-white">let</code>, la réassignation
                  est permise. Les deux ont une portée de bloc.
                </div>
              </Card>
            </div>
          </div>
        </div>
      </section>

      {/* TARIFS SECTION (Page 3 top) */}
      <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12">
        <div className="text-center max-w-2xl mx-auto space-y-3 mb-10">
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF5218]">
            TARIFS
          </p>
          <h2 className="text-2xl sm:text-[34px] font-extrabold tracking-tight text-foreground">
            Commence gratuitement, passe Premium quand tu veux.
          </h2>
          <p className="text-sm text-muted-foreground">
            Paiement par Wave ou Orange Money via WhatsApp. Sans engagement.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-[1040px] mx-auto items-stretch">
          {getPlansForDisplay(state?.plans, 'public')
            .slice()
            .sort((a, b) => a.priceFcfa - b.priceFcfa)
            .map((plan) => {
              const highlighted = Boolean(plan.highlighted);
              const isFree = plan.priceFcfa <= 0 || plan.id === 'free';
              const discount = getPlanDiscountPercent(plan, state?.plans);
              const badge = highlighted
                ? `LE PLUS AVANTAGEUX${discount ? ` · −${discount} %` : ''}`
                : discount
                  ? `−${discount} %`
                  : null;
              const href = isFree ? '/inscription' : `/paiement?plan=${plan.id}`;

              return (
                <Card
                  key={plan.id}
                  className={
                    highlighted
                      ? 'relative rounded-2xl bg-[#141413] text-white border-0 ring-0 p-7 flex flex-col justify-between gap-6 shadow-none overflow-visible'
                      : 'rounded-2xl bg-white border border-border ring-0 p-7 flex flex-col justify-between gap-6 shadow-none'
                  }
                >
                  {badge && (
                    <Badge className="absolute -top-3 right-5 h-auto px-3 py-1 rounded-full bg-[#FF5218] text-white text-[10px] font-bold uppercase tracking-wider">
                      {badge}
                    </Badge>
                  )}
                  <div className="space-y-4">
                    <div>
                      <h3
                        className={`text-sm font-bold ${
                          highlighted ? 'text-white' : 'text-foreground'
                        }`}
                      >
                        {plan.name}
                      </h3>
                      <p
                        className={`text-3xl font-extrabold mt-2 tabular-nums ${
                          highlighted ? 'text-white' : 'text-foreground'
                        }`}
                      >
                        {formatFcfa(plan.priceFcfa)}{' '}
                        {plan.periodLabel && (
                          <span
                            className={`text-xs font-medium ${
                              highlighted ? 'text-[#A6A199]' : 'text-muted-foreground'
                            }`}
                          >
                            {plan.periodLabel}
                          </span>
                        )}
                      </p>
                      <p
                        className={`text-xs mt-1 ${
                          highlighted ? 'text-[#A6A199]' : 'text-muted-foreground'
                        }`}
                      >
                        {plan.description}
                      </p>
                    </div>
                    {plan.features.length > 0 && (
                      <ul
                        className={`space-y-2.5 text-sm ${
                          highlighted ? 'text-[#E8E5DE]' : 'text-[#3D3B37]'
                        }`}
                      >
                        {plan.features.map((feature) => (
                          <li key={feature} className="flex items-start gap-2">
                            <span className={highlighted ? 'text-[#FF5218]' : 'text-foreground'}>
                              •
                            </span>
                            <span>{feature}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <Button
                    nativeButton={false}
                    variant={isFree ? 'outline' : undefined}
                    render={<Link href={href} />}
                    className={
                      isFree
                        ? 'w-full h-11 rounded-xl border-input hover:bg-background text-sm font-bold text-foreground'
                        : highlighted
                          ? 'w-full h-11 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-sm font-bold text-white'
                          : 'w-full h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-sm font-bold text-white'
                    }
                  >
                    {getPlanCtaLabel(plan)}
                  </Button>
                </Card>
              );
            })}
        </div>

        <p className="text-center text-xs text-muted-foreground mt-8">
          Besoin d&apos;un seul cours ?{' '}
          <Link
            href="/formations"
            className="text-[#D94312] font-semibold underline underline-offset-4 hover:text-[#FF5218]"
          >
            Achète-le à vie, PDF et code source compris →
          </Link>
          {showUnchk && (
            <>
              {' '}
              Étudiant à l&apos;UNCHK ?{' '}
              <Link
                href="/renforcement#tarifs"
                className="text-[#D94312] font-semibold underline underline-offset-4 hover:text-[#FF5218]"
              >
                Vois les offres Renforcement →
              </Link>
            </>
          )}
        </p>
      </section>

      {/* NEWSLETTER SECTION */}
      <section className="max-w-[1040px] mx-auto px-4 sm:px-6 pb-8">
        <NewsletterBanner source="homepage" showBlogLink />
      </section>

      {/* CTA BANNER ORANGE (Page 3 middle) */}
      <section className="max-w-[1040px] mx-auto px-4 sm:px-6 pb-8">
        <div className="relative overflow-hidden rounded-3xl bg-[#FF5218] px-7 sm:px-12 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div
            className="hidden sm:block absolute -right-10 -top-12 w-56 h-56 rounded-full bg-[#E6430C]/50 pointer-events-none"
            aria-hidden="true"
          />
          <h2 className="relative z-10 text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight leading-tight max-w-md">
            Ton déclic commence aujourd&apos;hui.
          </h2>
          <Button
            nativeButton={false}
            render={<Link href="/inscription" />}
            className="relative z-10 h-auto px-6 py-3.5 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold whitespace-nowrap shrink-0"
          >
            Commencer gratuitement
          </Button>
        </div>
      </section>
    </div>
    </MotionConfig>
  );
}
