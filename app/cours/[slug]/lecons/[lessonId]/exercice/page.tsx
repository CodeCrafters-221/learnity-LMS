'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { toast } from 'sonner';
import {
  Check,
  ChevronLeft,
  Code2,
  Eye,
  Lightbulb,
  Loader2,
  Lock,
  Monitor,
  Play,
  RotateCcw,
  Smartphone,
  Sparkles,
  Terminal,
  Trash2,
} from 'lucide-react';
import { AiRichResponse } from '@/components/ai/AiRichResponse';
import { useAppState } from '@/components/providers/AppProvider';
import { CodeBlock } from '@/components/shared/CodeBlock';
import { ExerciseIllustration } from '@/components/shared/ExerciseIllustration';
import { registerTailwindIntelliSense } from '@/lib/editor/monaco-tailwind';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

const MonacoEditor = dynamic(
  () => import('@monaco-editor/react').then((mod) => mod.default),
  {
    ssr: false,
    loading: () => (
      <div className="flex-1 flex items-center justify-center bg-[#1E1E1E] text-xs font-mono text-[#A6A199]">
        Chargement de l&apos;éditeur Monaco…
      </div>
    ),
  }
);

type SandboxTab = 'html' | 'css' | 'js';
type MobilePane = 'mission' | 'code' | 'preview';

interface ConsoleEntry {
  level: 'log' | 'warn' | 'error';
  text: string;
}

function detectInitialTab(technology?: string, codeLanguage?: string): SandboxTab {
  const combined = `${technology ?? ''} ${codeLanguage ?? ''}`.toLowerCase();
  if (combined.includes('css') && !combined.includes('html') && !combined.includes('tailwind')) {
    return 'css';
  }
  if (
    combined.includes('javascript') ||
    combined.includes('js') ||
    combined.includes('typescript') ||
    combined.includes('react') ||
    combined.includes('node')
  ) {
    return 'js';
  }
  return 'html';
}

function detectTailwindDefault(technology?: string, codeLanguage?: string): boolean {
  const combined = `${technology ?? ''} ${codeLanguage ?? ''}`.toLowerCase();
  return combined.includes('tailwind');
}

function getDefaultStarter(tab: SandboxTab, useTailwind: boolean) {
  if (tab === 'html') {
    return useTailwind
      ? `<div class="p-6 max-w-md mx-auto bg-white rounded-2xl border border-stone-200 space-y-3">\n  <h2 class="text-lg font-bold text-stone-900">Mon atelier Tailwind</h2>\n  <p class="text-sm text-stone-600">Modifie ce HTML et teste tes classes utilitaires en direct.</p>\n  <button id="btn" class="px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold">Tester</button>\n</div>`
      : `<div class="carte">\n  <h2>Mon exercice HTML</h2>\n  <p>Écris ton code ici puis clique sur Exécuter.</p>\n  <button id="btn">Tester</button>\n</div>`;
  }
  if (tab === 'css') {
    return useTailwind
      ? `/* Ajoute ici tes styles CSS personnalisés si besoin */`
      : `.carte {\n  padding: 24px;\n  border-radius: 14px;\n  background: #ffffff;\n  border: 1px solid #e8e5de;\n  font-family: system-ui, sans-serif;\n}\n\n#btn {\n  margin-top: 12px;\n  padding: 10px 16px;\n  border-radius: 10px;\n  background: #ff5218;\n  color: white;\n  border: none;\n  font-weight: 700;\n  cursor: pointer;\n}`;
  }
  return `// Écris ton code JavaScript ici\nconst btn = document.getElementById('btn');\nif (btn) {\n  btn.addEventListener('click', () => {\n    console.log('Bravo ! Bouton cliqué.');\n  });\n}`;
}

export default function LessonExerciseStudioPage() {
  const params = useParams<{ slug: string; lessonId: string }>();
  const { state, setStateDirect } = useAppState();

  const allCourses = useMemo(
    () => (state ? [...state.courses, ...state.renforcementCourses] : []),
    [state]
  );
  const course = allCourses.find((c) => c.slug === params.slug || c.id === params.slug);
  const flatLessons = useMemo(
    () =>
      course
        ? course.chapters.flatMap((ch) =>
            ch.lessons.map((l) => ({ ...l, chapterTitle: ch.title, chapterOrder: ch.order }))
          )
        : [],
    [course]
  );
  const currentLesson = flatLessons.find((l) => l.id === params.lessonId);

  const initialTailwind = useMemo(
    () => detectTailwindDefault(course?.technology, currentLesson?.codeLanguage),
    [course?.technology, currentLesson?.codeLanguage]
  );
  const initialTab = useMemo(
    () => detectInitialTab(course?.technology, currentLesson?.codeLanguage),
    [course?.technology, currentLesson?.codeLanguage]
  );

  const [useTailwind, setUseTailwind] = useState(initialTailwind);
  const [activeTab, setActiveTab] = useState<SandboxTab>(initialTab);
  const [mobilePane, setMobilePane] = useState<MobilePane>('mission');
  const [viewportMode, setViewportMode] = useState<'desktop' | 'mobile'>('desktop');
  const [html, setHtml] = useState(() => getDefaultStarter('html', initialTailwind));
  const [css, setCss] = useState(() => getDefaultStarter('css', initialTailwind));
  const [js, setJs] = useState(() => getDefaultStarter('js', initialTailwind));
  const [runNonce, setRunNonce] = useState(1);
  const [logs, setLogs] = useState<ConsoleEntry[]>([]);

  const [showHint, setShowHint] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  const [aiFeedback, setAiFeedback] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [completing, setCompleting] = useState(false);

  const channelIdRef = useRef(`learnity-studio-${params.lessonId}`);

  useEffect(() => {
    setUseTailwind(initialTailwind);
    setActiveTab(initialTab);
    setHtml(getDefaultStarter('html', initialTailwind));
    setCss(getDefaultStarter('css', initialTailwind));
    setJs(getDefaultStarter('js', initialTailwind));
    setLogs([]);
    setRunNonce((n) => n + 1);
  }, [params.lessonId, initialTailwind, initialTab]);

  useEffect(() => {
    const channelId = channelIdRef.current;
    const handleMessage = (event: MessageEvent) => {
      const data = event.data as {
        channel?: string;
        type?: 'console';
        level?: 'log' | 'warn' | 'error';
        text?: string;
      } | null;
      if (!data || data.channel !== channelId || data.type !== 'console') return;
      setLogs((prev) => [
        ...prev.slice(-49),
        { level: data.level ?? 'log', text: String(data.text ?? '') },
      ]);
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  const srcDoc = useMemo(() => {
    const channelId = channelIdRef.current;
    const tailwindTag = useTailwind
      ? '<script src="https://cdn.tailwindcss.com"></script>'
      : '';
    const safeJs = js.replace(/<\/script>/gi, '<\\/script>');
    return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  ${tailwindTag}
  <style>
    body { margin: 20px; font-family: system-ui, -apple-system, sans-serif; background: #faf8f5; color: #141413; }
    ${css}
  </style>
</head>
<body>
  ${html}
  <script>
    (function() {
      var channel = ${JSON.stringify(channelId)};
      function formatArg(arg) {
        if (typeof arg === 'string') return arg;
        try { return JSON.stringify(arg); } catch (e) { return String(arg); }
      }
      function send(level, args) {
        var text = Array.prototype.slice.call(args).map(formatArg).join(' ');
        window.parent.postMessage({ channel: channel, type: 'console', level: level, text: text }, '*');
      }
      var origLog = console.log;
      var origWarn = console.warn;
      var origErr = console.error;
      console.log = function() { send('log', arguments); origLog.apply(console, arguments); };
      console.warn = function() { send('warn', arguments); origWarn.apply(console, arguments); };
      console.error = function() { send('error', arguments); origErr.apply(console, arguments); };
      window.addEventListener('error', function(ev) {
        send('error', [ev.message || 'Erreur JavaScript']);
      });
    })();
  </script>
  <script>
    try {
      ${safeJs}
    } catch (err) {
      console.error(err && err.message ? err.message : String(err));
    }
  </script>
</body>
</html>`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html, css, js, useTailwind, runNonce]);

  const handleRun = useCallback(() => {
    setLogs([]);
    setRunNonce((n) => n + 1);
    setMobilePane('preview');
  }, []);

  const handleReset = useCallback(() => {
    setHtml(getDefaultStarter('html', useTailwind));
    setCss(getDefaultStarter('css', useTailwind));
    setJs(getDefaultStarter('js', useTailwind));
    setLogs([]);
    setRunNonce((n) => n + 1);
  }, [useTailwind]);

  if (!state) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-6 text-sm text-[#6E6B65]">
        Chargement de l&apos;atelier de code…
      </div>
    );
  }

  if (!course || !currentLesson || !currentLesson.exercise) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-6">
        <Card className="max-w-md w-full rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
          <CardContent className="p-8 text-center space-y-4">
            <h1 className="text-xl font-extrabold text-[#141413]">Exercice introuvable</h1>
            <p className="text-xs text-[#6E6B65]">
              Cette leçon ne contient pas encore d&apos;exercice interactif.
            </p>
            <Button
              nativeButton={false}
              render={
                <Link
                  href={course ? `/cours/${course.slug}/lecons/${params.lessonId}` : '/formations'}
                  className="px-5 h-10 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold"
                />
              }
            >
              Retour à la leçon
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const isUnlocked =
    (currentLesson as unknown as { unlocked?: boolean }).unlocked ??
    currentLesson.previewRank === 1;

  if (!isUnlocked) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-6">
        <Card className="max-w-md w-full rounded-3xl bg-[#141413] text-white border-0 ring-0 py-0 shadow-none">
          <CardContent className="p-8 text-center space-y-4">
            <Lock className="w-10 h-10 text-[#FF5218] mx-auto" />
            <h1 className="text-xl font-extrabold">{currentLesson.title}</h1>
            <p className="text-xs text-[#A6A199]">
              Cet atelier pratique est réservé aux membres disposant d&apos;un accès actif.
            </p>
            <Button
              nativeButton={false}
              render={
                <Link
                  href={`/cours/${course.slug}/lecons/${currentLesson.id}`}
                  className="px-5 h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
                />
              }
            >
              Retour à la leçon
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const isExerciseDone = state.completedExerciseIds.includes(currentLesson.id);
  const currentCode = activeTab === 'html' ? html : activeTab === 'css' ? css : js;
  const setCurrentCode = (next: string) => {
    if (activeTab === 'html') setHtml(next);
    else if (activeTab === 'css') setCss(next);
    else setJs(next);
  };
  const monacoLanguage =
    activeTab === 'html' ? 'html' : activeTab === 'css' ? 'css' : 'javascript';

  const handleCompleteExercise = async () => {
    setCompleting(true);
    try {
      const res = await fetch('/api/learning', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'complete_exercise',
          courseId: course.id,
          lessonId: currentLesson.id,
          autoSession: true,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setStateDirect(data.state);
        const msg =
          data.xpAdded > 0
            ? `Exercice validé (+${data.xpAdded} XP) !`
            : 'Exercice validé !';
        toast.success(msg);
      } else {
        toast.error('Impossible de valider cet exercice.');
      }
    } finally {
      setCompleting(false);
    }
  };

  const handleExerciseAi = async () => {
    setAiLoading(true);
    try {
      const res = await fetch('/api/ai/quiz-assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scope: 'exercise',
          action: 'hint',
          courseId: course.id,
          lessonId: currentLesson.id,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error ?? 'Assistant IA indisponible pour cet exercice.');
        return;
      }
      setAiFeedback(data.message);
    } finally {
      setAiLoading(false);
    }
  };

  const handleLoadSolution = () => {
    const sol = currentLesson.exercise?.solutionCode ?? '';
    if (!sol.trim()) return;
    if (activeTab === 'css') setCss(sol);
    else if (activeTab === 'js') setJs(sol);
    else setHtml(sol);
    setRunNonce((n) => n + 1);
    toast.success(`Correction chargée dans ${activeTab === 'html' ? 'index.html' : activeTab === 'css' ? 'style.css' : 'script.js'}.`);
  };

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#FAF8F5]">
      {/* Studio Top Bar */}
      <header className="h-14 shrink-0 bg-[#141413] text-white border-b border-[#262522] px-3 sm:px-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href={`/cours/${course.slug}/lecons/${currentLesson.id}`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#D5D1C8] hover:text-white shrink-0"
          >
            <ChevronLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Retour à la leçon</span>
          </Link>
          <span className="w-px h-4 bg-[#2A2926] hidden sm:inline-block" />
          <div className="min-w-0 flex items-center gap-2">
            <span className="text-xs sm:text-sm font-extrabold truncate">
              {currentLesson.title}
            </span>
            <Badge className="hidden md:inline-flex bg-[#262522] text-[#FF8A65] border border-[#35332F] text-[10px] font-bold">
              {course.technology}
            </Badge>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Badge className="hidden lg:inline-flex bg-[#262522] text-[#F5F2EC] border border-[#35332F] text-xs font-bold px-2.5 py-1">
            {state.totalXp.toLocaleString('fr-FR')} XP
          </Badge>
          <button
            type="button"
            onClick={() => {
              setUseTailwind((v) => !v);
              setRunNonce((n) => n + 1);
            }}
            className={`hidden sm:inline-flex px-2.5 py-1.5 rounded-lg text-[11px] font-semibold items-center gap-1 cursor-pointer border transition-colors ${
              useTailwind
                ? 'bg-[#FF5218]/20 border-[#FF5218] text-[#FF8A65]'
                : 'bg-[#262522] border-[#35332F] text-[#A6A199] hover:text-white'
            }`}
          >
            <Sparkles className="w-3 h-3" />
            <span>Tailwind {useTailwind ? 'ON' : 'OFF'}</span>
          </button>

          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={handleReset}
            className="h-8 px-2.5 rounded-lg text-xs font-semibold text-[#D5D1C8] hover:text-white hover:bg-[#262522] cursor-pointer gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Réinitialiser</span>
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={handleRun}
            className="h-8 px-3.5 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer gap-1.5"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Exécuter</span>
          </Button>

          {isExerciseDone ? (
            <Badge className="bg-[#1D9A56]/20 text-[#4ADE80] border border-[#1D9A56]/40 text-xs font-bold px-2.5 py-1">
              ✓ Validé (+20 XP)
            </Badge>
          ) : (
            <Button
              type="button"
              size="sm"
              disabled={completing}
              onClick={handleCompleteExercise}
              className="h-8 px-3 rounded-lg bg-white hover:bg-[#F1EFEA] text-[#141413] text-xs font-bold cursor-pointer gap-1"
            >
              {completing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5 text-[#1D9A56]" />
              )}
              <span className="hidden sm:inline">Valider (+20 XP)</span>
              <span className="sm:hidden">+20 XP</span>
            </Button>
          )}
        </div>
      </header>

      {/* Mobile Tabs */}
      <div className="flex lg:hidden border-b border-[#E8E5DE] bg-white">
        {(
          [
            { id: 'mission', label: 'Consigne' },
            { id: 'code', label: 'Éditeur' },
            { id: 'preview', label: 'Aperçu' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setMobilePane(t.id)}
            className={`flex-1 py-2.5 text-xs font-bold cursor-pointer ${
              mobilePane === t.id
                ? 'text-[#141413] border-b-2 border-[#FF5218]'
                : 'text-[#6E6B65]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Main 3-Pane Studio */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12">
        {/* Left: Consigne, Illustration & Aide (3 cols) */}
        <aside
          className={`${
            mobilePane === 'mission' ? 'block' : 'hidden lg:block'
          } lg:col-span-3 bg-white border-r border-[#E8E5DE] overflow-y-auto p-5 space-y-5`}
        >
          <ExerciseIllustration technology={course.technology} compact />

          <div className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF5218]">
              MISSION PRATIQUE
            </p>
            <h1 className="text-base font-extrabold text-[#141413] leading-snug">
              {currentLesson.title}
            </h1>
            <p className="text-sm text-[#3D3B37] leading-relaxed bg-[#FAF8F5] p-3.5 rounded-xl border border-[#E8E5DE]">
              {currentLesson.exercise.prompt}
            </p>
          </div>

          {/* Step Guide */}
          <div className="space-y-2 pt-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#6E6B65]">
              Comment procéder
            </p>
            <ul className="space-y-1.5 text-xs text-[#5C5953]">
              <li className="flex items-start gap-2">
                <span className="w-4 h-4 rounded-full bg-[#FFEFE8] text-[#FF5218] font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <span>Code dans les onglets HTML, CSS ou JS au centre.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-4 h-4 rounded-full bg-[#FFEFE8] text-[#FF5218] font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <span>
                  Clique sur <strong>Exécuter</strong> (ou <code className="font-mono">Ctrl+Entrée</code>) pour voir le rendu.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-4 h-4 rounded-full bg-[#FFEFE8] text-[#FF5218] font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                  3
                </span>
                <span>Valide l&apos;exercice en haut pour gagner +20 XP.</span>
              </li>
            </ul>
          </div>

          {/* Help & Solution Actions */}
          <div className="pt-3 border-t border-[#E8E5DE] space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              {currentLesson.exercise.hint && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowHint((v) => !v)}
                  className="h-8 px-3 rounded-lg border-[#D8D4CC] text-xs font-semibold cursor-pointer gap-1.5"
                >
                  <Lightbulb className="w-3.5 h-3.5 text-[#FF5218]" />
                  <span>{showHint ? "Masquer l'indice" : 'Indice'}</span>
                </Button>
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={aiLoading}
                onClick={handleExerciseAi}
                className="h-8 px-3 rounded-lg border-[#D8D4CC] text-xs font-semibold cursor-pointer gap-1.5"
              >
                {aiLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-[#FF5218]" />
                )}
                <span>Indice IA</span>
              </Button>
            </div>

            {showHint && currentLesson.exercise.hint && (
              <div className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E8E5DE] text-xs text-[#3D3B37] leading-relaxed">
                {currentLesson.exercise.hint}
              </div>
            )}

            {aiFeedback && (
              <div className="p-3.5 rounded-xl bg-[#FFF9F0] border border-[#F3D7B6] space-y-2">
                <p className="text-[11px] font-extrabold text-[#141413] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#FF5218]" />
                  <span>Tuteur IA</span>
                </p>
                <AiRichResponse content={aiFeedback} />
              </div>
            )}

            {currentLesson.exercise.solutionCode && (
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowSolution((v) => !v)}
                  className="text-xs font-bold text-[#D94312] hover:underline cursor-pointer"
                >
                  {showSolution ? 'Masquer la correction' : 'Voir la correction'}
                </button>
                {showSolution && (
                  <div className="space-y-2">
                    <CodeBlock
                      language={currentLesson.codeLanguage ?? 'Code'}
                      code={currentLesson.exercise.solutionCode}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleLoadSolution}
                      className="w-full h-8 rounded-lg border-[#D8D4CC] text-xs font-bold cursor-pointer"
                    >
                      Charger dans l&apos;éditeur
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>

        {/* Center: Spacious Code Editor (5 cols) */}
        <section
          className={`${
            mobilePane === 'code' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-5 flex-col bg-[#1A1917] min-h-[420px] lg:min-h-0`}
        >
          <div className="h-10 shrink-0 px-3 bg-[#141413] border-b border-[#262522] flex items-center justify-between">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'html', label: 'index.html' },
                  { id: 'css', label: 'style.css' },
                  { id: 'js', label: 'script.js' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold cursor-pointer transition-colors ${
                    activeTab === tab.id
                      ? 'bg-[#262522] text-white'
                      : 'text-[#8D8982] hover:text-[#D5D1C8]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <span className="text-[11px] font-mono text-[#6E6B65] hidden sm:inline">
              Tab · Ctrl+Entrée
            </span>
          </div>

          <div className="flex-1 min-h-[380px] lg:min-h-0 bg-[#1E1E1E]">
            <MonacoEditor
              height="100%"
              language={monacoLanguage}
              theme="vs-dark"
              value={currentCode}
              onChange={(val) => setCurrentCode(val ?? '')}
              onMount={(editor, monaco) => {
                registerTailwindIntelliSense(monaco);
                editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
                  handleRun();
                });
              }}
              options={{
                fontSize: 13.5,
                fontFamily:
                  "var(--font-jetbrains), 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                fontLigatures: true,
                tabSize: 2,
                wordWrap: 'on',
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                automaticLayout: true,
                quickSuggestions: {
                  other: true,
                  comments: false,
                  strings: true,
                },
                suggestOnTriggerCharacters: true,
                autoClosingBrackets: 'always',
                autoClosingQuotes: 'always',
                formatOnPaste: true,
                padding: { top: 14, bottom: 14 },
              }}
            />
          </div>
        </section>

        {/* Right: Large Live Preview + Console (4 cols) */}
        <section
          className={`${
            mobilePane === 'preview' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-4 flex-col bg-[#F1EFEA] border-l border-[#E8E5DE] min-h-[420px] lg:min-h-0`}
        >
          <div className="h-10 shrink-0 px-3.5 bg-white border-b border-[#E8E5DE] flex items-center justify-between">
            <span className="text-xs font-bold text-[#141413] inline-flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-[#FF5218]" />
              <span>Aperçu en direct</span>
            </span>

            <div className="flex items-center gap-1 bg-[#FAF8F5] p-0.5 rounded-lg border border-[#E8E5DE]">
              <button
                type="button"
                onClick={() => setViewportMode('desktop')}
                title="Vue bureau"
                className={`p-1 rounded-md cursor-pointer ${
                  viewportMode === 'desktop'
                    ? 'bg-white text-[#141413] shadow-xs'
                    : 'text-[#6E6B65] hover:text-[#141413]'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewportMode('mobile')}
                title="Vue mobile"
                className={`p-1 rounded-md cursor-pointer ${
                  viewportMode === 'mobile'
                    ? 'bg-white text-[#141413] shadow-xs'
                    : 'text-[#6E6B65] hover:text-[#141413]'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Preview Frame */}
          <div className="flex-1 min-h-0 p-3 flex items-stretch justify-center overflow-auto">
            <iframe
              key={runNonce}
              title="Aperçu en direct de l'exercice"
              sandbox="allow-scripts"
              srcDoc={srcDoc}
              className={`h-full bg-[#FAF8F5] rounded-xl border border-[#E8E5DE] shadow-xs transition-all ${
                viewportMode === 'mobile' ? 'w-[375px] max-w-full' : 'w-full'
              }`}
            />
          </div>

          {/* JS Console */}
          <div className="h-36 shrink-0 border-t border-[#262522] bg-[#141413] text-white flex flex-col">
            <div className="px-3.5 py-1.5 flex items-center justify-between border-b border-[#262522]">
              <span className="text-[11px] font-mono font-bold text-[#A6A199] inline-flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-[#FF5218]" />
                <span>Console ({logs.length})</span>
              </span>
              {logs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setLogs([])}
                  className="text-[11px] text-[#8D8982] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Vider</span>
                </button>
              )}
            </div>
            <div className="flex-1 overflow-y-auto px-3.5 py-2 font-mono text-xs space-y-1">
              {logs.length === 0 ? (
                <p className="text-[#6E6B65]">Aucune sortie console pour le moment.</p>
              ) : (
                logs.map((entry, idx) => (
                  <p
                    key={idx}
                    className={
                      entry.level === 'error'
                        ? 'text-red-400'
                        : entry.level === 'warn'
                          ? 'text-amber-300'
                          : 'text-[#4ADE80]'
                    }
                  >
                    &gt; {entry.text}
                  </p>
                ))
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
