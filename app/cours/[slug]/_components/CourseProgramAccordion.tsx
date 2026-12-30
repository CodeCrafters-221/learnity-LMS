'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Compass, List, Lock, Play, Swords } from 'lucide-react';
import type { CourseProgramChapter } from '@/lib/server/course-page';
import { CourseJourneyMap } from '@/components/gamification/CourseJourneyMap';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export function CourseProgramAccordion({
  courseSlug,
  courseStatus,
  isCourseAvailable,
  lessonCount,
  quizCount,
  chapters,
}: {
  courseSlug: string;
  courseStatus: string;
  isCourseAvailable: boolean;
  lessonCount: number;
  quizCount: number;
  chapters: CourseProgramChapter[];
}) {
  const [openChapters, setOpenChapters] = useState<string[]>(
    chapters.map((ch) => ch.id)
  );
  const [viewMode, setViewMode] = useState<'list' | 'journey'>('list');

  const isCourseBlocked = courseStatus === 'Bientôt' || !isCourseAvailable;
  const allExpanded = chapters.length > 0 && openChapters.length === chapters.length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-extrabold text-foreground">Programme</h2>
          {chapters.length > 0 && viewMode === 'list' && (
            <Button
              type="button"
              variant="link"
              onClick={() =>
                setOpenChapters(allExpanded ? [] : chapters.map((ch) => ch.id))
              }
              className="h-auto p-0 text-xs font-semibold text-[#D94312] cursor-pointer"
            >
              {allExpanded ? 'Tout replier' : 'Tout déplier'}
            </Button>
          )}
        </div>
        <div className="flex items-center gap-3">
          <p className="text-xs text-muted-foreground hidden sm:block">
            {chapters.length} chapitres · {lessonCount} leçons · {quizCount} quiz
          </p>
          {chapters.length > 0 && (
            <div className="inline-flex items-center rounded-xl bg-muted p-1 gap-0.5">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                Liste
              </button>
              <button
                type="button"
                onClick={() => setViewMode('journey')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  viewMode === 'journey'
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                Parcours
              </button>
            </div>
          )}
        </div>
      </div>

      {chapters.length === 0 ? (
        <Card className="rounded-2xl bg-card border border-border ring-0 p-6 text-sm text-muted-foreground shadow-none">
          Le programme détaillé de ce cours sera publié très prochainement.
        </Card>
      ) : viewMode === 'journey' ? (
        <CourseJourneyMap
          courseSlug={courseSlug}
          isCourseBlocked={isCourseBlocked}
          chapters={chapters}
        />
      ) : (
        <Accordion
          value={openChapters}
          onValueChange={(next) => {
            if (Array.isArray(next)) setOpenChapters(next);
          }}
          className="space-y-3"
        >
          {chapters.map((chapter) => (
            <AccordionItem
              key={chapter.id}
              value={chapter.id}
              className="rounded-2xl bg-white border border-border overflow-hidden border-b!"
            >
              <AccordionTrigger className="px-5 py-4 hover:bg-background hover:no-underline rounded-none cursor-pointer items-center">
                <div className="flex items-center justify-between flex-1 pr-3 gap-2">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-mono font-bold text-[#FF5218]">
                      {String(chapter.order).padStart(2, '0')}
                    </span>
                    <span className="text-sm font-extrabold text-foreground">
                      {chapter.title}
                    </span>
                  </div>
                  <span className="text-xs font-normal text-muted-foreground shrink-0">
                    {chapter.lessons.length} éléments
                  </span>
                </div>
              </AccordionTrigger>

              <AccordionContent className="pb-0 border-t border-border">
                <div className="divide-y divide-border">
                  {chapter.lessons.map((lesson) => {
                    const isQuiz = lesson.type === 'Quiz';
                    const unlocked = !isCourseBlocked && lesson.unlocked;

                    const badgeLabel = isCourseBlocked
                      ? courseStatus === 'Bientôt'
                        ? 'Bientôt'
                        : 'Indisponible'
                      : unlocked && (lesson.previewRank ?? Number.POSITIVE_INFINITY) > 3
                        ? 'Inclus'
                        : lesson.previewRank === 1
                          ? 'Aperçu public'
                          : lesson.previewRank === 2 || lesson.previewRank === 3
                            ? 'Aperçu'
                            : 'Premium';

                    const targetHref =
                      isQuiz && lesson.quizId
                        ? `/quiz/${lesson.quizId}`
                        : `/cours/${courseSlug}/lecons/${lesson.id}`;

                    return (
                      <div
                        key={lesson.id}
                        className={`px-5 py-3.5 flex items-center justify-between gap-3 ${
                          isCourseBlocked ? 'opacity-75' : 'hover:bg-background'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                              unlocked
                                ? 'bg-[#FF5218] text-white'
                                : 'bg-muted text-muted-foreground'
                            }`}
                          >
                            {isCourseBlocked ? (
                              <Lock className="w-3 h-3" />
                            ) : isQuiz ? (
                              <Swords className="w-3 h-3" />
                            ) : unlocked ? (
                              <Play className="w-3 h-3 fill-current" />
                            ) : (
                              <Lock className="w-3 h-3" />
                            )}
                          </span>

                          {isCourseBlocked ? (
                            <span className="text-sm font-medium text-muted-foreground truncate cursor-not-allowed">
                              {lesson.title}
                            </span>
                          ) : (
                            <Link
                              href={targetHref}
                              className={`text-sm truncate ${
                                unlocked
                                  ? 'font-semibold text-foreground underline underline-offset-4 decoration-[#D8D4CC] hover:text-[#FF5218]'
                                  : 'font-medium text-muted-foreground hover:text-foreground'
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
                                ? 'bg-muted text-muted-foreground'
                                : 'bg-[#EAF7EF] text-[#1D9A56]'
                            }`}
                          >
                            {badgeLabel}
                          </Badge>
                          <span className="text-xs font-mono text-muted-foreground tabular-nums w-12 text-right">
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
  );
}
