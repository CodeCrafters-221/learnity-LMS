'use client';

import { useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  FileText,
  Lightbulb,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import type {
  BlogAutomationSourceType,
  BlogAutomationStartConfig,
  BlogAutomationTone,
} from '@/lib/core/blog-ai-stream';
import type { Course } from '@/lib/core/types';

interface BlogAutomationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courses: Course[];
  onStartGeneration: (config: BlogAutomationStartConfig) => void;
}

const SOURCE_OPTIONS: Array<{
  value: BlogAutomationSourceType;
  label: string;
  hint: string;
  icon: typeof Lightbulb;
}> = [
  { value: 'topic', label: 'Sujet libre', hint: 'Idée ou titre', icon: Lightbulb },
  { value: 'course', label: 'Cours Learnity', hint: 'Ancré au programme', icon: BookOpen },
  { value: 'notes', label: 'Notes brutes', hint: 'Plan ou brouillon', icon: FileText },
];

const TOPIC_PRESETS = [
  'Comprendre async/await avec un exemple de paiement Wave en JavaScript',
  '3 erreurs React fréquentes chez les débutants (et comment les éviter)',
  'Comment décrocher son premier stage tech à Dakar avec un portfolio solide',
];

const SELECT_CLASS =
  'w-full h-10 appearance-none rounded-[10px] border border-border bg-card pl-3 pr-9 text-xs font-semibold text-foreground hover:border-input focus:border-foreground focus:outline-none focus:ring-2 focus:ring-foreground/10 cursor-pointer';

export function BlogAutomationModal({
  open,
  onOpenChange,
  courses,
  onStartGeneration,
}: BlogAutomationModalProps) {
  const [sourceType, setSourceType] = useState<BlogAutomationSourceType>('topic');
  const [prompt, setPrompt] = useState('');
  const [courseId, setCourseId] = useState('');
  const [chapterId, setChapterId] = useState('__all__');
  const [sectionCount, setSectionCount] = useState(4);
  const [tone, setTone] = useState<BlogAutomationTone>('pedagogique');
  const [includeCode, setIncludeCode] = useState(true);

  const selectedCourse = useMemo(
    () => courses.find((c) => c.id === courseId),
    [courses, courseId]
  );

  const handleLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    if (sourceType === 'course' && !courseId) {
      toast.error('Choisis une formation Learnity pour amorcer l’article.');
      return;
    }
    if (sourceType !== 'course' && !prompt.trim()) {
      toast.error(
        sourceType === 'notes'
          ? 'Colle tes notes brutes ou ton plan.'
          : 'Indique le sujet de ton article.'
      );
      return;
    }

    onStartGeneration({
      sourceType,
      prompt: prompt.trim(),
      courseId: sourceType === 'course' ? courseId : undefined,
      courseSlug: sourceType === 'course' ? selectedCourse?.slug : undefined,
      chapterId:
        sourceType === 'course' && chapterId !== '__all__' ? chapterId : undefined,
      sectionCount,
      includeCode,
      tone,
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[640px] max-h-[90vh] flex flex-col gap-0 p-0 overflow-hidden rounded-2xl bg-card border border-border shadow-2xl">
        {/* Header */}
        <div className="shrink-0 px-6 pt-5 pb-4 pr-12 border-b border-border bg-gradient-to-b from-background/70 to-card">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-[12px] bg-[#FFF1EB] border border-[#FFD8C7] flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-[#FF5218]" />
            </div>
            <div className="space-y-0.5 min-w-0">
              <DialogTitle className="text-[17px] font-extrabold tracking-tight text-foreground">
                Rédiger un article en direct avec l’IA
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
                L’IA rédige un brouillon complet mot à mot (titre, sections, code, encadré Méthode et SEO) que tu pourras ensuite co-éditer en temps réel.
              </DialogDescription>
            </div>
          </div>
        </div>

        <form onSubmit={handleLaunch} className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Source picker */}
          <div className="space-y-2">
            <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Source de l’article
            </Label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {SOURCE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = sourceType === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSourceType(opt.value)}
                    className={`flex items-center gap-2.5 p-3 rounded-[12px] border text-left transition-all cursor-pointer ${
                      active
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-card text-foreground border-border hover:border-input hover:bg-muted/60'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-[9px] flex items-center justify-center shrink-0 ${
                        active ? 'bg-primary-foreground/10 text-[#FF5218]' : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold leading-tight">{opt.label}</p>
                      <p
                        className={`text-[10px] mt-0.5 truncate ${
                          active ? 'text-primary-foreground/70' : 'text-muted-foreground'
                        }`}
                      >
                        {opt.hint}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Course selectors */}
          {sourceType === 'course' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-[11px] font-bold text-muted-foreground">Formation</Label>
                <div className="relative">
                  <select
                    value={courseId}
                    onChange={(e) => {
                      setCourseId(e.target.value);
                      setChapterId('__all__');
                    }}
                    className={SELECT_CLASS}
                  >
                    <option value="">Choisir une formation…</option>
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              {selectedCourse && selectedCourse.chapters.length > 0 && (
                <div className="space-y-1.5">
                  <Label className="text-[11px] font-bold text-muted-foreground">Chapitre ciblé</Label>
                  <div className="relative">
                    <select
                      value={chapterId}
                      onChange={(e) => setChapterId(e.target.value)}
                      className={SELECT_CLASS}
                    >
                      <option value="__all__">Toute la formation</option>
                      {selectedCourse.chapters.map((ch) => (
                        <option key={ch.id} value={ch.id}>
                          {ch.title}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Prompt / Notes */}
          <div className="space-y-2">
            <Label className="text-[11px] font-bold text-muted-foreground">
              {sourceType === 'notes'
                ? 'Notes brutes ou plan'
                : sourceType === 'course'
                  ? 'Angle souhaité (optionnel)'
                  : 'Sujet de l’article'}
            </Label>
            <Textarea
              rows={sourceType === 'notes' ? 5 : 3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                sourceType === 'notes'
                  ? '- Intro : pourquoi Flexbox simplifie les layouts\n- Propriété display: flex et axes\n- Exemple navbar responsive…'
                  : sourceType === 'course'
                    ? 'Ex. Angle « 5 notions clés pour débuter sereinement »'
                    : 'Ex. Comprendre les Promises et async/await en JavaScript'
              }
              className="rounded-[10px] border-border bg-card text-xs leading-relaxed resize-none focus-visible:border-foreground focus-visible:ring-foreground/10"
            />
            {sourceType === 'topic' && (
              <div className="flex flex-wrap gap-1.5">
                {TOPIC_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setPrompt(preset)}
                    className="text-[10px] font-semibold text-muted-foreground bg-muted hover:bg-secondary hover:text-foreground px-2.5 py-1 rounded-[8px] transition-colors cursor-pointer text-left"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-[11px] font-bold text-muted-foreground">Ton éditorial</Label>
              <div className="relative">
                <select
                  value={tone}
                  onChange={(e) => setTone(e.target.value as BlogAutomationTone)}
                  className={SELECT_CLASS}
                >
                  <option value="pedagogique">Pédagogique (tutoriel débutant)</option>
                  <option value="pratique">Pratique (orienté projet &amp; code)</option>
                  <option value="carriere">Carrière &amp; retours d’expérience</option>
                </select>
                <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-[11px] font-bold text-muted-foreground">Structure</Label>
              <div className="relative">
                <select
                  value={sectionCount}
                  onChange={(e) => setSectionCount(Number(e.target.value))}
                  className={SELECT_CLASS}
                >
                  {[3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {n} sections
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
              </div>
            </div>
          </div>

          <label className="flex items-center justify-between rounded-xl bg-background border border-border px-4 py-3 cursor-pointer">
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-foreground">Inclure des extraits de code</p>
              <p className="text-[11px] text-muted-foreground">
                Désactive-le pour les articles Carrière ou Méthodologie.
              </p>
            </div>
            <Switch checked={includeCode} onCheckedChange={setIncludeCode} />
          </label>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="rounded-xl border-input text-xs font-bold cursor-pointer"
            >
              Annuler
            </Button>
            <Button
              type="submit"
              className="rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 mr-1.5" />
              Lancer la rédaction en direct
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
