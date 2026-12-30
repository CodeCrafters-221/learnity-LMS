'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { normalizeExternalSandboxUrl } from '@/lib/core/codesandbox-embed';
import type { LabItemKind } from '@/lib/core/lab-health';
import type {
  CodeLanguage,
  CodingExercise,
  GuidedProject,
  LabDifficulty,
} from '@/lib/core/lab-types';
import type { Course } from '@/lib/core/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { StudioDraft } from './lab-studio-draft';

function DynamicListEditor({
  label,
  placeholder,
  items,
  onChange,
}: {
  label: string;
  placeholder: string;
  items: string[];
  onChange: (next: string[]) => void;
}) {
  const [draft, setDraft] = useState('');

  const addItem = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    onChange([...items, trimmed]);
    setDraft('');
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= items.length) return;
    const copy = [...items];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    onChange(copy);
  };

  return (
    <div className="space-y-2">
      <Label className="text-[11px] font-bold text-[#E5E0D7]">{label}</Label>
      <div className="space-y-1.5">
        {items.map((item, idx) => (
          <div
            key={`${label}-${idx}`}
            className="flex items-center gap-1.5 bg-[#1B1A17] border border-[#2C2A25] rounded-lg px-2 py-1"
          >
            <span className="text-[10px] font-mono text-[#8C877E] w-5 shrink-0">
              {idx + 1}.
            </span>
            <input
              type="text"
              value={item}
              onChange={(e) => {
                const next = [...items];
                next[idx] = e.target.value;
                onChange(next);
              }}
              className="flex-1 bg-transparent text-xs text-[#FAF8F5] focus:outline-none min-w-0"
            />
            <button
              type="button"
              onClick={() => moveItem(idx, -1)}
              disabled={idx === 0}
              className="text-[#8C877E] hover:text-white disabled:opacity-25 cursor-pointer"
              aria-label="Monter"
            >
              <ArrowUp className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => moveItem(idx, 1)}
              disabled={idx === items.length - 1}
              className="text-[#8C877E] hover:text-white disabled:opacity-25 cursor-pointer"
              aria-label="Descendre"
            >
              <ArrowDown className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onChange(items.filter((_, i) => i !== idx))}
              className="text-red-400 hover:text-red-300 cursor-pointer"
              aria-label="Supprimer"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-1.5">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addItem();
            }
          }}
          placeholder={placeholder}
          className="h-8 rounded-lg bg-[#1B1A17] border-[#32302B] text-xs text-white placeholder:text-[#6E6B65]"
        />
        <Button
          type="button"
          size="sm"
          onClick={addItem}
          className="h-8 px-2.5 rounded-lg bg-[#262522] hover:bg-[#35332E] text-white border border-[#3B3932] cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
        </Button>
      </div>
    </div>
  );
}

interface LabPedagogyPanelProps {
  kind: LabItemKind;
  draft: StudioDraft;
  allCourses: Course[];
  patchDraft: (patch: Partial<StudioDraft>) => void;
}

export function LabPedagogyPanel({
  kind,
  draft,
  allCourses,
  patchDraft,
}: LabPedagogyPanelProps) {
  return (
    <div className="h-full overflow-y-auto p-4 space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label className="text-[11px] font-bold text-[#E5E0D7]">
            Slug (URL)
          </Label>
          <Input
            value={draft.slug}
            onChange={(e) => patchDraft({ slug: e.target.value })}
            placeholder="calculateur-remise"
            className="h-8 rounded-lg bg-[#1B1A17] border-[#32302B] text-xs font-mono text-white"
          />
        </div>
        <div className="space-y-1">
          <Label className="text-[11px] font-bold text-[#E5E0D7]">
            Langage principal
          </Label>
          <select
            value={draft.primaryLanguage}
            onChange={(e) =>
              patchDraft({ primaryLanguage: e.target.value as CodeLanguage })
            }
            className="w-full h-8 px-2.5 rounded-lg bg-[#1B1A17] border border-[#32302B] text-xs text-white"
          >
            {kind !== 'challenge' && <option value="html">HTML5</option>}
            {kind !== 'challenge' && <option value="css">CSS3</option>}
            <option value="javascript">JavaScript</option>
            <option value="typescript">TypeScript</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {kind === 'exercise' && (
          <div className="space-y-1">
            <Label className="text-[11px] font-bold text-[#E5E0D7]">
              Catégorie
            </Label>
            <select
              value={draft.category}
              onChange={(e) =>
                patchDraft({
                  category: e.target.value as CodingExercise['category'],
                })
              }
              className="w-full h-8 px-2 rounded-lg bg-[#1B1A17] border border-[#32302B] text-xs text-white"
            >
              <option value="HTML/CSS">HTML/CSS</option>
              <option value="JavaScript">JavaScript</option>
              <option value="TypeScript">TypeScript</option>
              <option value="DOM">DOM</option>
              <option value="React">React</option>
              <option value="Next.js">Next.js</option>
            </select>
          </div>
        )}

        <div className="space-y-1">
          <Label className="text-[11px] font-bold text-[#E5E0D7]">
            Difficulté
          </Label>
          <select
            value={draft.difficulty}
            onChange={(e) =>
              patchDraft({ difficulty: e.target.value as LabDifficulty })
            }
            className="w-full h-8 px-2 rounded-lg bg-[#1B1A17] border border-[#32302B] text-xs text-white"
          >
            <option value="Débutant">Débutant</option>
            <option value="Intermédiaire">Intermédiaire</option>
            <option value="Avancé">Avancé</option>
          </select>
        </div>

        {kind === 'project' ? (
          <div className="space-y-1">
            <Label className="text-[11px] font-bold text-[#E5E0D7]">
              Durée
            </Label>
            <Input
              value={draft.estimatedHours}
              onChange={(e) => patchDraft({ estimatedHours: e.target.value })}
              placeholder="2h 30"
              className="h-8 rounded-lg bg-[#1B1A17] border-[#32302B] text-xs text-white"
            />
          </div>
        ) : (
          <div className="space-y-1">
            <Label className="text-[11px] font-bold text-[#E5E0D7]">
              Durée (min)
            </Label>
            <Input
              type="number"
              min={5}
              max={240}
              value={draft.durationMinutes}
              onChange={(e) =>
                patchDraft({ durationMinutes: Number(e.target.value) || 15 })
              }
              className="h-8 rounded-lg bg-[#1B1A17] border-[#32302B] text-xs text-white"
            />
          </div>
        )}

        <div className="space-y-1">
          <Label className="text-[11px] font-bold text-[#E5E0D7]">XP</Label>
          <Input
            type="number"
            min={10}
            max={1000}
            value={draft.xpReward}
            onChange={(e) =>
              patchDraft({ xpReward: Number(e.target.value) || 40 })
            }
            className="h-8 rounded-lg bg-[#1B1A17] border-[#32302B] text-xs text-white"
          />
        </div>
      </div>

      {kind !== 'project' && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-[11px] font-bold text-[#E5E0D7]">
              URL CodeSandbox / GitHub (optionnel — surcharge l’export auto)
            </Label>
            {draft.sandboxUrl.trim() && (
              <Badge
                className={`text-[10px] font-bold px-2 py-0.5 ${
                  normalizeExternalSandboxUrl(draft.sandboxUrl)
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                    : 'bg-red-500/20 text-red-300 border border-red-500/35'
                }`}
              >
                {normalizeExternalSandboxUrl(draft.sandboxUrl)
                  ? `✓ ${normalizeExternalSandboxUrl(draft.sandboxUrl)?.label}`
                  : 'URL non reconnue'}
              </Badge>
            )}
          </div>
          <Input
            type="url"
            value={draft.sandboxUrl}
            onChange={(e) => patchDraft({ sandboxUrl: e.target.value })}
            placeholder="https://codesandbox.io/p/devbox/... ou https://github.com/org/starter-nextjs"
            className="h-8 rounded-lg bg-[#1B1A17] border-[#32302B] text-xs font-mono text-white"
          />
        </div>
      )}

      {kind === 'project' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label className="text-[11px] font-bold text-[#E5E0D7]">
              Accroche (Tagline)
            </Label>
            <Input
              value={draft.tagline}
              onChange={(e) => patchDraft({ tagline: e.target.value })}
              className="h-8 rounded-lg bg-[#1B1A17] border-[#32302B] text-xs text-white"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] font-bold text-[#E5E0D7]">
              Couleur de bannière
            </Label>
            <select
              value={draft.accentVariant}
              onChange={(e) =>
                patchDraft({
                  accentVariant: e.target.value as GuidedProject['accentVariant'],
                })
              }
              className="w-full h-8 px-2 rounded-lg bg-[#1B1A17] border border-[#32302B] text-xs text-white"
            >
              <option value="dark">Sombre</option>
              <option value="orange">Orange Learnity</option>
              <option value="yellow">Jaune</option>
              <option value="cream">Crème</option>
              <option value="peach">Pêche</option>
            </select>
          </div>
        </div>
      )}

      <div className="space-y-1">
        <Label className="text-[11px] font-bold text-[#E5E0D7]">
          Description
        </Label>
        <Textarea
          rows={3}
          value={draft.description}
          onChange={(e) => patchDraft({ description: e.target.value })}
          placeholder="Contexte et objectif général de cet exercice..."
          className="rounded-lg bg-[#1B1A17] border-[#32302B] text-xs text-white"
        />
      </div>

      {kind !== 'challenge' ? (
        <div className="space-y-1">
          <Label className="text-[11px] font-bold text-[#E5E0D7]">
            Cours associé
          </Label>
          <select
            value={draft.courseSlug}
            onChange={(e) => patchDraft({ courseSlug: e.target.value })}
            className="w-full h-8 px-2.5 rounded-lg bg-[#1B1A17] border border-[#32302B] text-xs text-white"
          >
            <option value="">— Aucun cours associé —</option>
            {allCourses.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.title} ({c.technology})
              </option>
            ))}
          </select>
        </div>
      ) : (
        <div className="space-y-1">
          <Label className="text-[11px] font-bold text-[#E5E0D7]">
            Tags (séparés par des virgules)
          </Label>
          <Input
            value={draft.tags.join(', ')}
            onChange={(e) =>
              patchDraft({
                tags: e.target.value
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
            className="h-8 rounded-lg bg-[#1B1A17] border-[#32302B] text-xs text-white"
          />
        </div>
      )}

      {kind === 'project' && (
        <div className="space-y-1">
          <Label className="text-[11px] font-bold text-[#E5E0D7]">
            Compétences (séparées par des virgules)
          </Label>
          <Input
            value={draft.skills.join(', ')}
            onChange={(e) =>
              patchDraft({
                skills: e.target.value
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
            className="h-8 rounded-lg bg-[#1B1A17] border-[#32302B] text-xs text-white"
          />
        </div>
      )}

      <DynamicListEditor
        label="Objectifs pédagogiques"
        placeholder="Ajouter un objectif puis Entrée..."
        items={draft.objectives}
        onChange={(objectives) => patchDraft({ objectives })}
      />

      <DynamicListEditor
        label="Consignes"
        placeholder="Ajouter une consigne puis Entrée..."
        items={draft.instructions}
        onChange={(instructions) => patchDraft({ instructions })}
      />

      <DynamicListEditor
        label="Critères de validation"
        placeholder="Ajouter un critère puis Entrée..."
        items={draft.validationCriteria}
        onChange={(validationCriteria) => patchDraft({ validationCriteria })}
      />

      <div className="space-y-1">
        <Label className="text-[11px] font-bold text-[#E5E0D7]">
          Explication pédagogique de la solution
        </Label>
        <Textarea
          rows={3}
          value={draft.solutionExplanation}
          onChange={(e) => patchDraft({ solutionExplanation: e.target.value })}
          placeholder="Explique pourquoi cette solution fonctionne et les pièges à éviter..."
          className="rounded-lg bg-[#1B1A17] border-[#32302B] text-xs text-white"
        />
      </div>
    </div>
  );
}
