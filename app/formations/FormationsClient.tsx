'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Search, SlidersHorizontal } from 'lucide-react';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { CourseArtwork } from '@/components/shared/CourseArtwork';
import { useAppState } from '@/components/providers/AppProvider';
import { computeCourseRealStats, formatCourseMetaLine } from '@/lib/core/course-stats';
import {
  formatFcfa,
  getPlanMonthlyPrice,
  getPremiumAnnualPlan,
  getPremiumMonthlyPlan,
} from '@/lib/core/plans';
import type { CategoryNode } from '@/lib/core/types';
import type { PublicCourseCard } from '@/lib/server/formations-page';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';

const DEFAULT_DOMAINS = [
  'Développement web',
  'Développement mobile',
  'IA',
  'Web design',
  'E-commerce',
];

const LEVEL_FILTERS = ['Débutant', 'Intermédiaire', 'Avancé'];
const LEVEL_RANK: Record<string, number> = {
  Débutant: 1,
  Intermédiaire: 2,
  Avancé: 3,
};
const FORMAT_FILTERS = ['Vidéo', 'Texte'];

function normalizeDomainParam(raw: string | null): string {
  if (!raw) return 'Tous';
  const cleaned = raw.trim().toLowerCase();
  if (cleaned === 'tous' || cleaned === 'all') return 'Tous';
  if (cleaned === 'web' || cleaned === 'développement web' || cleaned === 'developpement web') {
    return 'Développement web';
  }
  if (
    cleaned === 'mobile' ||
    cleaned === 'développement mobile' ||
    cleaned === 'developpement mobile'
  ) {
    return 'Développement mobile';
  }
  if (cleaned === 'ia' || cleaned === 'ai') return 'IA';
  if (cleaned === 'web design' || cleaned === 'design') return 'Web design';
  if (cleaned === 'e-commerce' || cleaned === 'ecommerce') return 'E-commerce';
  return DEFAULT_DOMAINS.find((p) => p.toLowerCase() === cleaned) ?? raw;
}

function FormationsContent({
  initialCourses,
  initialCategories,
}: {
  initialCourses: PublicCourseCard[];
  initialCategories: CategoryNode[];
}) {
  const searchParams = useSearchParams();
  const initialDomain = normalizeDomainParam(searchParams.get('domaine'));
  const initialTech = searchParams.get('technologie')?.trim() || '';
  return (
    <FormationsInner
      key={`${initialDomain}::${initialTech}`}
      initialDomain={initialDomain}
      initialTech={initialTech}
      initialCourses={initialCourses}
      initialCategories={initialCategories}
    />
  );
}

function FormationsInner({
  initialDomain,
  initialTech,
  initialCourses,
  initialCategories,
}: {
  initialDomain: string;
  initialTech: string;
  initialCourses: PublicCourseCard[];
  initialCategories: CategoryNode[];
}) {
  const { state } = useAppState();
  const allCourses = state?.courses ?? initialCourses;
  const allCategories = state?.categories ?? initialCategories;
  const premiumAnnualPlan = getPremiumAnnualPlan(state?.plans);
  const premiumMonthlyPlan = getPremiumMonthlyPlan(state?.plans);
  const premiumRefPlan = premiumAnnualPlan ?? premiumMonthlyPlan;

  const [selectedDomain, setSelectedDomain] = useState(initialDomain);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTechs, setSelectedTechs] = useState<string[]>(initialTech ? [initialTech] : []);
  const [selectedLevels, setSelectedLevels] = useState<string[]>([]);
  const [selectedFormats, setSelectedFormats] = useState<string[]>([]);
  const [onlyFreePreview, setOnlyFreePreview] = useState(false);
  const [onlyNew, setOnlyNew] = useState(false);
  const [sortBy, setSortBy] = useState<'recommended' | 'level' | 'price_asc'>('recommended');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const activeFiltersCount =
    selectedTechs.length +
    selectedLevels.length +
    selectedFormats.length +
    (onlyFreePreview ? 1 : 0) +
    (onlyNew ? 1 : 0);

  const domainPills = [
    'Tous',
    ...Array.from(
      new Set([
        ...DEFAULT_DOMAINS,
        ...allCategories.map((c) => c.domain),
        ...allCourses.map((c) => c.domain),
      ])
    ),
  ];

  const techFilters = Array.from(
    new Set([
      ...allCategories.flatMap((c) => c.technologies),
      ...allCourses.map((c) => c.technology),
    ])
  );

  const setCheckedItem = (
    list: string[],
    setter: (v: string[]) => void,
    value: string,
    checked: boolean
  ) => {
    if (checked) {
      if (!list.includes(value)) setter([...list, value]);
    } else {
      setter(list.filter((i) => i !== value));
    }
  };

  const filteredCourses = allCourses.filter((c) => {
    if (c.status === 'Brouillon') return false;
    if (selectedDomain !== 'Tous') {
      const normalized = selectedDomain === 'Mobile' ? 'Développement mobile' : selectedDomain;
      if (c.domain !== normalized) return false;
    }
    if (selectedTechs.length > 0 && !selectedTechs.includes(c.technology)) return false;
    if (selectedLevels.length > 0 && !selectedLevels.includes(c.level)) return false;
    if (selectedFormats.length > 0 && !selectedFormats.includes(c.format)) return false;
    if (onlyFreePreview && (c.status === 'Bientôt' || c.lessonCount === 0)) return false;
    if (onlyNew && !c.isNew) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const hay = `${c.title} ${c.technology} ${c.domain} ${c.subtitle} ${c.tags.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const courses = [...filteredCourses].sort((a, b) => {
    if (sortBy === 'level') {
      return (LEVEL_RANK[a.level] ?? 9) - (LEVEL_RANK[b.level] ?? 9);
    }
    if (sortBy === 'price_asc') {
      return a.lifetimePriceFcfa - b.lifetimePriceFcfa;
    }
    return 0;
  });

  const resetAllFilters = () => {
    setSelectedDomain('Tous');
    setSelectedTechs([]);
    setSelectedLevels([]);
    setSelectedFormats([]);
    setOnlyFreePreview(false);
    setOnlyNew(false);
    setSearchQuery('');
    setSortBy('recommended');
  };

  const sortLabel =
    sortBy === 'recommended'
      ? 'Recommandés'
      : sortBy === 'level'
        ? 'Niveau croissant'
        : 'Prix croissant';

  const renderFilterSections = (idPrefix: string) => (
    <>
      <div className="space-y-2.5">
        <h2 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          TECHNOLOGIE
        </h2>
        <div className="space-y-2 max-h-56 overflow-y-auto no-scrollbar pr-1">
          {techFilters.map((tech) => {
            const id = `${idPrefix}-tech-${tech}`;
            return (
              <div key={tech} className="flex items-center gap-2.5">
                <Checkbox
                  id={id}
                  checked={selectedTechs.includes(tech)}
                  onCheckedChange={(checked) =>
                    setCheckedItem(selectedTechs, setSelectedTechs, tech, Boolean(checked))
                  }
                  className="cursor-pointer"
                />
                <Label
                  htmlFor={id}
                  className="text-sm font-normal text-[#3D3B37] cursor-pointer select-none"
                >
                  {tech}
                </Label>
              </div>
            );
          })}
        </div>
      </div>

      <div className="space-y-2.5">
        <h2 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          NIVEAU
        </h2>
        <div className="space-y-2">
          {LEVEL_FILTERS.map((lvl) => {
            const id = `${idPrefix}-lvl-${lvl}`;
            return (
              <div key={lvl} className="flex items-center gap-2.5">
                <Checkbox
                  id={id}
                  checked={selectedLevels.includes(lvl)}
                  onCheckedChange={(checked) =>
                    setCheckedItem(selectedLevels, setSelectedLevels, lvl, Boolean(checked))
                  }
                  className="cursor-pointer"
                />
                <Label
                  htmlFor={id}
                  className="text-sm font-normal text-[#3D3B37] cursor-pointer select-none"
                >
                  {lvl}
                </Label>
              </div>
            );
          })}
        </div>
      </div>

      <div className="space-y-2.5">
        <h2 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          FORMAT
        </h2>
        <div className="space-y-2">
          {FORMAT_FILTERS.map((fmt) => {
            const id = `${idPrefix}-fmt-${fmt}`;
            return (
              <div key={fmt} className="flex items-center gap-2.5">
                <Checkbox
                  id={id}
                  checked={selectedFormats.includes(fmt)}
                  onCheckedChange={(checked) =>
                    setCheckedItem(selectedFormats, setSelectedFormats, fmt, Boolean(checked))
                  }
                  className="cursor-pointer"
                />
                <Label
                  htmlFor={id}
                  className="text-sm font-normal text-[#3D3B37] cursor-pointer select-none"
                >
                  {fmt}
                </Label>
              </div>
            );
          })}
        </div>
      </div>

      <div className="space-y-2.5">
        <h2 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          ACCÈS
        </h2>
        <div className="space-y-2">
          <div className="flex items-center gap-2.5">
            <Checkbox
              id={`${idPrefix}-acc-free`}
              checked={onlyFreePreview}
              onCheckedChange={(checked) => setOnlyFreePreview(Boolean(checked))}
              className="cursor-pointer"
            />
            <Label
              htmlFor={`${idPrefix}-acc-free`}
              className="text-sm font-normal text-[#3D3B37] cursor-pointer select-none"
            >
              Avec aperçu gratuit
            </Label>
          </div>
          <div className="flex items-center gap-2.5">
            <Checkbox
              id={`${idPrefix}-acc-new`}
              checked={onlyNew}
              onCheckedChange={(checked) => setOnlyNew(Boolean(checked))}
              className="cursor-pointer"
            />
            <Label
              htmlFor={`${idPrefix}-acc-new`}
              className="text-sm font-normal text-[#3D3B37] cursor-pointer select-none"
            >
              Nouveautés
            </Label>
          </div>
        </div>
      </div>
    </>
  );

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
      <nav aria-label="Fil d'Ariane" className="text-xs text-muted-foreground mb-3">
        <ol className="flex items-center gap-1.5">
          <li>
            <Link href="/" className="hover:text-foreground">
              Accueil
            </Link>
          </li>
          <li aria-hidden="true">›</li>
          <li aria-current="page" className="text-foreground font-medium">
            Formations
          </li>
        </ol>
      </nav>

      <h1 className="text-3xl sm:text-[38px] font-extrabold tracking-tight text-foreground mb-6">
        Toutes les formations
      </h1>

      {/* Filter Pills + Search Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-8 border-b border-border">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 pb-1 sm:mx-0 sm:px-0 sm:pb-0 sm:flex-wrap">
          {domainPills.map((pill) => {
            const label = pill === 'Développement mobile' ? 'Mobile' : pill;
            const active = selectedDomain === pill;
            return (
              <Button
                key={pill}
                type="button"
                variant={active ? 'default' : 'outline'}
                size="sm"
                onClick={() => setSelectedDomain(pill)}
                className={`h-10 sm:h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#141413] text-white hover:bg-[#2A2926]'
                    : 'bg-white border-input text-[#3D3B37] hover:border-[#141413] hover:bg-white'
                }`}
              >
                {label}
              </Button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72 shrink-0">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Rechercher un cours, tag, techno…"
            aria-label="Rechercher un cours ou une technologie"
            className="w-full h-10 pl-10 pr-4 rounded-full bg-white border-input text-xs sm:text-sm text-foreground placeholder:text-[#6E6B65] focus-visible:border-[#141413]"
          />
        </div>
      </div>

      {/* Main Content Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-6 lg:pt-8">
        {/* Left Sidebar Filters (Desktop >= 1024px) */}
        <aside className="hidden lg:block lg:col-span-3 space-y-6">
          {renderFilterSections('desktop')}

          {/* Dark Premium Promo Card */}
          <Card className="rounded-2xl bg-[#141413] text-white border-0 ring-0 p-5 gap-3 shadow-none">
            <h3 className="text-sm font-extrabold leading-snug">
              Toutes les formations avec Premium
            </h3>
            <p className="text-xs text-[#A6A199] leading-relaxed">
              {premiumRefPlan ? (
                <>
                  À partir de {formatFcfa(getPlanMonthlyPrice(premiumRefPlan))} par mois
                  {premiumRefPlan.durationDays >= 365 ? " avec l'annuel" : ''}.
                </>
              ) : (
                'Toutes les formations avec un seul abonnement.'
              )}
            </p>
            <Link
              href="/premium"
              className="inline-block text-xs font-bold text-[#FF5218] hover:underline underline-offset-4"
            >
              Voir les offres →
            </Link>
          </Card>
        </aside>

        {/* Course Grid */}
        <div className="lg:col-span-9 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
              {/* Mobile / Tablet Filter Drawer Trigger */}
              <Sheet open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
                <SheetTrigger
                  render={
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="lg:hidden h-10 px-3.5 rounded-xl border-input bg-white text-foreground text-xs font-semibold gap-1.5 cursor-pointer"
                    />
                  }
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Filtres</span>
                  {activeFiltersCount > 0 && (
                    <Badge className="ml-0.5 h-4.5 min-w-4.5 px-1 rounded-full bg-[#141413] text-white text-[10px] font-bold leading-none tabular-nums">
                      {activeFiltersCount}
                    </Badge>
                  )}
                </SheetTrigger>
                <SheetContent
                  side="left"
                  className="bg-background border-r border-border w-[min(320px,88vw)] p-0 flex flex-col"
                >
                  <SheetHeader className="p-5 pb-3 border-b border-border text-left">
                    <SheetTitle className="text-base font-extrabold text-foreground">
                      Filtrer les formations
                    </SheetTitle>
                  </SheetHeader>
                  <div className="flex-1 overflow-y-auto p-5 space-y-6">
                    {renderFilterSections('mobile')}
                  </div>
                  <div className="p-4 border-t border-border bg-white flex items-center gap-2.5 pb-[calc(1rem+env(safe-area-inset-bottom))]">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        resetAllFilters();
                        setMobileFiltersOpen(false);
                      }}
                      className="flex-1 h-10 rounded-xl border-input text-xs font-semibold text-foreground cursor-pointer"
                    >
                      Réinitialiser
                    </Button>
                    <Button
                      type="button"
                      onClick={() => setMobileFiltersOpen(false)}
                      className="flex-1 h-10 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                    >
                      Voir {courses.length} cours
                    </Button>
                  </div>
                </SheetContent>
              </Sheet>

              <p className="text-xs font-medium text-muted-foreground tabular-nums">
                {courses.length} cours
              </p>
              {(selectedTechs.length > 0 ||
                selectedLevels.length > 0 ||
                selectedFormats.length > 0 ||
                selectedDomain !== 'Tous' ||
                onlyFreePreview ||
                onlyNew ||
                searchQuery) && (
                <Button
                  type="button"
                  variant="link"
                  onClick={resetAllFilters}
                  className="h-auto p-0 text-xs font-semibold text-[#D94312] cursor-pointer"
                >
                  Réinitialiser les filtres
                </Button>
              )}
            </div>

            <Select
              value={sortBy}
              onValueChange={(v) => {
                if (v === 'recommended' || v === 'level' || v === 'price_asc') {
                  setSortBy(v);
                }
              }}
            >
              <SelectTrigger className="w-44 !h-10 lg:!h-9 px-3 rounded-xl border-input bg-white text-xs font-semibold">
                <SelectValue>{sortLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent className="rounded-xl border-border bg-white">
                <SelectItem value="recommended" className="text-xs">Recommandés</SelectItem>
                <SelectItem value="level" className="text-xs">Niveau croissant</SelectItem>
                <SelectItem value="price_asc" className="text-xs">Prix croissant</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {courses.length === 0 ? (
            <Card className="rounded-2xl bg-white border border-border ring-0 p-12 text-center space-y-3 shadow-none">
              <p className="text-base font-bold text-foreground">
                Aucun cours ne correspond à tes filtres.
              </p>
              <p className="text-sm text-muted-foreground">
                Essaie d&apos;élargir ta recherche ou de réinitialiser les critères.
              </p>
              <div className="pt-1">
                <Button
                  type="button"
                  onClick={resetAllFilters}
                  className="px-4 h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                >
                  Voir toutes les formations
                </Button>
              </div>
            </Card>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {courses.map((course) => {
                const publicLessons =
                  'publicLessonsCount' in course
                    ? course.publicLessonsCount
                    : course.chapters
                        .flatMap((ch) => ch.lessons)
                        .filter((l) => l.previewRank !== null && l.previewRank !== undefined)
                        .length;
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
                    className="group rounded-2xl bg-white border border-border hover:border-[#141413] transition-all flex flex-col overflow-hidden"
                  >
                    <CourseArtwork
                      variant={course.accentVariant}
                      iconText={course.iconText}
                      coverColor={course.coverColor}
                      coverImageUrl={course.coverImageUrl}
                      alt={course.title}
                      bottomBadge={
                        course.status === 'Bientôt' ? 'BIENTÔT' : course.technology.toUpperCase()
                      }
                      heightClass="h-36"
                    />
                    <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs text-muted-foreground truncate">
                            {course.domain} · {course.level}
                          </p>
                          {course.isNew && (
                            <Badge className="bg-[#FFEFE8] text-[#D94312] text-[10px] font-bold px-1.5 py-0.5 rounded h-auto shrink-0">
                              Nouveau
                            </Badge>
                          )}
                        </div>
                        <h2 className="text-base font-extrabold text-foreground leading-snug group-hover:text-[#FF5218] transition-colors">
                          {course.title}
                        </h2>
                        <p className="text-xs text-muted-foreground pt-0.5">
                          {course.status === 'Bientôt' ? 'Bientôt disponible' : metaLine}
                        </p>
                      </div>

                      <div className="flex items-center justify-between text-xs pt-1">
                        <span
                          className={`font-bold ${
                            course.status === 'Bientôt' ? 'text-muted-foreground' : 'text-[#D94312]'
                          }`}
                        >
                          {course.status === 'Bientôt'
                            ? 'Ouverture prochaine'
                            : `${Math.max(1, publicLessons)} leçon(s) gratuite(s)`}
                        </span>
                        <span className="font-mono text-muted-foreground tabular-nums">
                          {realStats.totalDuration}
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function FormationsPage({
  initialCourses,
  initialCategories,
}: {
  initialCourses: PublicCourseCard[];
  initialCategories: CategoryNode[];
}) {
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main className="flex-1">
        <Suspense
          fallback={
            <div className="max-w-[1200px] mx-auto px-6 py-12 text-sm">
              Chargement du catalogue…
            </div>
          }
        >
          <FormationsContent
            initialCourses={initialCourses}
            initialCategories={initialCategories}
          />
        </Suspense>
      </main>
      <Footer
        domains={initialCategories.slice(0, 5).map((cat) => cat.domain)}
      />
    </div>
  );
}
