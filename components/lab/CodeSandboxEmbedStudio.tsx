'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ExternalLink,
  Lightbulb,
  Loader2,
  RotateCw,
} from 'lucide-react';
import { LabMissionModal } from '@/components/lab/LabMissionModal';
import { LabMissionStrip } from '@/components/lab/LabMissionStrip';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { ResolvedExternalSandbox } from '@/lib/core/codesandbox-embed';
import type { LiveCodingAtelierBlock } from '@/lib/core/lesson-blocks';
import type { Course, Lesson } from '@/lib/core/types';

export interface CodeSandboxEmbedStudioProps {
  course: Course;
  currentLesson: Lesson;
  sandbox: ResolvedExternalSandbox;
  atelier: LiveCodingAtelierBlock | null;
  missionSummaryLine: string;
  isExerciseDone: boolean;
  completing: boolean;
  onCompleteExercise: () => Promise<void>;
}

export function CodeSandboxEmbedStudio({
  course,
  currentLesson,
  sandbox,
  atelier,
  missionSummaryLine,
  isExerciseDone,
  completing,
  onCompleteExercise,
}: CodeSandboxEmbedStudioProps) {
  const [guideModalOpen, setGuideModalOpen] = useState(false);
  const [showExerciseHint, setShowExerciseHint] = useState(false);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  return (
    <div className="h-screen bg-[#141413] text-[#FAF8F5] flex flex-col overflow-hidden">
      {/* Top Bar */}
      <header className="shrink-0 h-[52px] bg-[#141413] border-b border-[#262522] px-3 sm:px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            href={`/cours/${course.slug}/lecons/${currentLesson.id}`}
            className="w-8 h-8 rounded-lg bg-[#1F1E1B] border border-[#2F2D28] text-[#C7C2B8] hover:text-white hover:border-[#4A4740] inline-flex items-center justify-center shrink-0 transition-colors"
            title="Retour à la leçon"
            aria-label="Retour à la leçon"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>

          <div className="min-w-0 flex items-center gap-2">
            <h1 className="text-sm font-bold text-[#FAF8F5] truncate">
              {currentLesson.title}
            </h1>
            <Badge className="hidden md:inline-flex bg-[#0EA5E9]/15 text-[#7DD3FC] border border-[#0EA5E9]/35 text-[10px] font-semibold">
              {course.technology ? `${course.technology} · ` : ''}
              {sandbox.label}
            </Badge>
            {isExerciseDone && (
              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                <Check className="w-3.5 h-3.5" />
                Validé
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setGuideModalOpen(true)}
            className={`px-2.5 h-8 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
              guideModalOpen
                ? 'bg-[#2B2925] text-white border-[#FF5218]/60'
                : 'bg-[#1F1E1B] text-[#C7C2B8] border-[#2F2D28] hover:text-white'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Consigne</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIframeLoaded(false);
              setReloadNonce((n) => n + 1);
            }}
            className="w-8 h-8 rounded-lg bg-[#1F1E1B] border border-[#2F2D28] text-[#C7C2B8] hover:text-white hover:border-[#4A4740] inline-flex items-center justify-center transition-colors cursor-pointer"
            title="Recharger l'environnement"
            aria-label="Recharger l'environnement"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>

          <a
            href={sandbox.openUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-[11px] font-semibold bg-[#1F1E1B] border border-[#2F2D28] text-[#C7C2B8] hover:text-white hover:border-[#4A4740] transition-colors"
            title="Ouvrir en plein écran dans un nouvel onglet"
          >
            <ExternalLink className="w-3 h-3" />
            <span className="hidden sm:inline">Plein écran</span>
          </a>

          {!isExerciseDone && (
            <Button
              type="button"
              onClick={() => void onCompleteExercise()}
              disabled={completing}
              className="h-8 px-3.5 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
            >
              {completing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
              ) : (
                <Check className="w-3.5 h-3.5 mr-1" />
              )}
              Valider
            </Button>
          )}
        </div>
      </header>

      {/* Mission Strip */}
      <LabMissionStrip
        summary={missionSummaryLine}
        onClick={() => setGuideModalOpen(true)}
      />

      {/* Embedded Cloud Devbox */}
      <main className="relative flex-1 min-h-0 bg-[#0F0F0E]">
        {!iframeLoaded && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-[#141413]/95 text-center px-6">
            <Loader2 className="w-6 h-6 animate-spin text-[#FF5218]" />
            <p className="text-xs font-semibold text-[#FAF8F5]">
              Démarrage de l&apos;environnement {sandbox.label}…
            </p>
            <p className="text-[11px] text-[#9C968B] max-w-md">
              Si ton navigateur bloque les iframes tierces, tu peux ouvrir l&apos;atelier directement en plein écran.
            </p>
            <a
              href={sandbox.openUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#262522] border border-[#3D3B35] text-xs font-semibold text-white hover:bg-[#35332E]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Ouvrir dans {sandbox.label}
            </a>
          </div>
        )}

        <iframe
          key={`${sandbox.embedUrl}:${reloadNonce}`}
          src={sandbox.embedUrl}
          title={`Atelier ${currentLesson.title}`}
          onLoad={() => setIframeLoaded(true)}
          allow="accelerometer; ambient-light-sensor; camera; encrypted-media; geolocation; gyroscope; hid; microphone; midi; payment; usb; vr; xr-spatial-tracking"
          sandbox="allow-forms allow-modals allow-popups allow-presentation allow-same-origin allow-scripts"
          className="w-full h-full border-0"
        />
      </main>

      {/* Mission / Guide Modal */}
      <LabMissionModal
        open={guideModalOpen}
        onClose={() => setGuideModalOpen(false)}
        onOpenAiTutor={() => {
          setGuideModalOpen(false);
          window.open(sandbox.openUrl, '_blank', 'noopener,noreferrer');
        }}
        badgeLabel={sandbox.label}
        title={atelier?.title || currentLesson.title}
        subtitle={course.technology || 'Atelier Cloud'}
        primaryActionLabel="Retour à l’atelier"
        leftContent={
          <div className="space-y-4 text-xs text-[#E8E5DE]">
            {currentLesson.exercise?.prompt ? (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF8A65]">
                  Consigne
                </p>
                <p className="leading-relaxed whitespace-pre-wrap">
                  {currentLesson.exercise.prompt}
                </p>
              </div>
            ) : (
              <p className="leading-relaxed text-[#C7C2B8]">
                {currentLesson.summary || missionSummaryLine}
              </p>
            )}

            {currentLesson.exercise?.hint && (
              <div className="pt-2 border-t border-[#262522]">
                <button
                  type="button"
                  onClick={() => setShowExerciseHint((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FBBF24] hover:underline cursor-pointer"
                >
                  <Lightbulb className="w-3.5 h-3.5" />
                  {showExerciseHint ? 'Masquer l’indice' : 'Afficher un indice'}
                </button>
                {showExerciseHint && (
                  <p className="mt-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-100 leading-relaxed">
                    {currentLesson.exercise.hint}
                  </p>
                )}
              </div>
            )}
          </div>
        }
        rightContent={
          <div className="space-y-4 text-xs text-[#E8E5DE]">
            {atelier && atelier.steps.length > 0 ? (
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF8A65]">
                  Étapes guidées
                </p>
                <ol className="space-y-2">
                  {atelier.steps.map((step) => (
                    <li
                      key={step.number}
                      className="p-2.5 rounded-xl bg-[#1F1E1B] border border-[#2F2D28]"
                    >
                      <p className="font-bold text-white">
                        {step.number}. {step.label}
                      </p>
                      {step.content && (
                        <p className="mt-1 text-[#C7C2B8] leading-relaxed">
                          {step.content}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            ) : (
              <p className="text-[#C7C2B8] leading-relaxed">
                Travaille directement dans l&apos;environnement cloud ci-contre, puis clique sur <strong>Valider</strong> en haut à droite une fois ton exercice terminé.
              </p>
            )}

            <div className="pt-3 border-t border-[#262522] flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#9C968B]">
                Besoin de plus d&apos;espace ?
              </span>
              <a
                href={sandbox.openUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#262522] border border-[#3D3B35] text-xs font-semibold text-white hover:bg-[#35332E]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Ouvrir dans {sandbox.label}
              </a>
            </div>
          </div>
        }
      />
    </div>
  );
}
