'use client';

import { Plus, Trash2 } from 'lucide-react';
import type {
  FlashcardsDeckBlock,
  LessonContentBlock,
  MicroCheckBlock,
  SpotTheBugBlock,
  StoryScenarioBlock,
} from '@/lib/core/lesson-blocks';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

type EditableInteractiveBlock =
  | StoryScenarioBlock
  | FlashcardsDeckBlock
  | SpotTheBugBlock
  | MicroCheckBlock;

export function isInteractiveBlock(
  block: LessonContentBlock
): block is EditableInteractiveBlock {
  return (
    block.type === 'story_scenario' ||
    block.type === 'flashcards_deck' ||
    block.type === 'spot_the_bug' ||
    block.type === 'micro_check'
  );
}

interface InteractiveBlockEditorProps {
  block: EditableInteractiveBlock;
  onChange: (next: EditableInteractiveBlock) => void;
}

export function InteractiveBlockEditor({
  block,
  onChange,
}: InteractiveBlockEditorProps) {
  if (block.type === 'story_scenario') {
    return (
      <div className="p-3.5 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Input
            type="text"
            value={block.title}
            onChange={(e) => onChange({ ...block, title: e.target.value })}
            placeholder="Titre de la mission"
            className="h-8 text-xs"
          />
          <Input
            type="text"
            value={block.character ?? ''}
            onChange={(e) =>
              onChange({ ...block, character: e.target.value || undefined })
            }
            placeholder="Personnage (ex: Awa · Lead Dev)"
            className="h-8 text-xs"
          />
        </div>

        <Textarea
          rows={2}
          value={block.context}
          onChange={(e) => onChange({ ...block, context: e.target.value })}
          placeholder="Contexte narratif (le problème concret à résoudre)..."
          className="text-xs"
        />

        <Input
          type="text"
          value={block.question}
          onChange={(e) => onChange({ ...block, question: e.target.value })}
          placeholder="Question posée à l’apprenant"
          className="h-8 text-xs"
        />

        <div className="space-y-2">
          <p className="text-[11px] font-bold text-muted-foreground">
            Choix possibles ({block.choices.length})
          </p>
          {block.choices.map((choice, idx) => (
            <div
              key={choice.id}
              className="rounded-lg border border-border bg-background p-2.5 space-y-2"
            >
              <div className="flex items-center gap-2">
                <Input
                  type="text"
                  value={choice.label}
                  onChange={(e) => {
                    const choices = block.choices.map((c, i) =>
                      i === idx ? { ...c, label: e.target.value } : c
                    );
                    onChange({ ...block, choices });
                  }}
                  placeholder={`Choix ${idx + 1}`}
                  className="h-8 text-xs flex-1"
                />
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-foreground shrink-0 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(choice.isRecommended)}
                    onChange={(e) => {
                      const choices = block.choices.map((c, i) =>
                        i === idx ? { ...c, isRecommended: e.target.checked } : c
                      );
                      onChange({ ...block, choices });
                    }}
                  />
                  Recommandé
                </label>
                {block.choices.length > 2 && (
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...block,
                        choices: block.choices.filter((_, i) => i !== idx),
                      })
                    }
                    className="w-7 h-7 rounded-md border border-border text-muted-foreground hover:text-destructive inline-flex items-center justify-center cursor-pointer"
                    aria-label="Supprimer ce choix"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <Input
                type="text"
                value={choice.outcome}
                onChange={(e) => {
                  const choices = block.choices.map((c, i) =>
                    i === idx ? { ...c, outcome: e.target.value } : c
                  );
                  onChange({ ...block, choices });
                }}
                placeholder="Conséquence / explication affichée après le clic"
                className="h-8 text-xs"
              />
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() =>
              onChange({
                ...block,
                choices: [
                  ...block.choices,
                  {
                    id: `c_${Date.now()}`,
                    label: '',
                    outcome: '',
                    isRecommended: false,
                  },
                ],
              })
            }
            className="h-7 text-[11px] font-bold gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            Ajouter un choix
          </Button>
        </div>
      </div>
    );
  }

  if (block.type === 'flashcards_deck') {
    return (
      <div className="p-3.5 space-y-3">
        <Input
          type="text"
          value={block.title}
          onChange={(e) => onChange({ ...block, title: e.target.value })}
          placeholder="Titre du paquet de flashcards"
          className="h-8 text-xs"
        />

        <div className="space-y-2">
          {block.cards.map((card, idx) => (
            <div
              key={card.id}
              className="rounded-lg border border-border bg-background p-2.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-muted-foreground">
                  Carte #{idx + 1}
                </span>
                {block.cards.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...block,
                        cards: block.cards.filter((_, i) => i !== idx),
                      })
                    }
                    className="w-6 h-6 rounded-md border border-border text-muted-foreground hover:text-destructive inline-flex items-center justify-center cursor-pointer"
                    aria-label="Supprimer cette carte"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
              <Input
                type="text"
                value={card.front}
                onChange={(e) => {
                  const cards = block.cards.map((c, i) =>
                    i === idx ? { ...c, front: e.target.value } : c
                  );
                  onChange({ ...block, cards });
                }}
                placeholder="Recto (question ou concept)"
                className="h-8 text-xs"
              />
              <Input
                type="text"
                value={card.back}
                onChange={(e) => {
                  const cards = block.cards.map((c, i) =>
                    i === idx ? { ...c, back: e.target.value } : c
                  );
                  onChange({ ...block, cards });
                }}
                placeholder="Verso (réponse courte)"
                className="h-8 text-xs"
              />
              <Input
                type="text"
                value={card.example ?? ''}
                onChange={(e) => {
                  const cards = block.cards.map((c, i) =>
                    i === idx
                      ? { ...c, example: e.target.value || undefined }
                      : c
                  );
                  onChange({ ...block, cards });
                }}
                placeholder="Exemple de code court (optionnel)"
                className="h-8 text-xs font-mono"
              />
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() =>
              onChange({
                ...block,
                cards: [
                  ...block.cards,
                  { id: `fc_${Date.now()}`, front: '', back: '' },
                ],
              })
            }
            className="h-7 text-[11px] font-bold gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            Ajouter une carte
          </Button>
        </div>
      </div>
    );
  }

  if (block.type === 'spot_the_bug') {
    const maxLines = Math.max(1, block.code.split('\n').length);
    return (
      <div className="p-3.5 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <Input
            type="text"
            value={block.title}
            onChange={(e) => onChange({ ...block, title: e.target.value })}
            placeholder="Titre du défi"
            className="h-8 text-xs sm:col-span-2"
          />
          <Input
            type="text"
            value={block.language}
            onChange={(e) => onChange({ ...block, language: e.target.value })}
            placeholder="Langage (ex: JavaScript)"
            className="h-8 text-xs font-mono"
          />
        </div>

        <Input
          type="text"
          value={block.prompt}
          onChange={(e) => onChange({ ...block, prompt: e.target.value })}
          placeholder="Consigne courte"
          className="h-8 text-xs"
        />

        <Textarea
          rows={5}
          value={block.code}
          onChange={(e) => onChange({ ...block, code: e.target.value })}
          placeholder="Code contenant un bug (1 instruction par ligne)"
          className="text-xs font-mono"
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div>
            <label className="block text-[10px] font-bold text-muted-foreground mb-1">
              Ligne buggée (1 à {maxLines})
            </label>
            <Input
              type="number"
              min={1}
              max={maxLines}
              value={block.bugLine}
              onChange={(e) =>
                onChange({
                  ...block,
                  bugLine: Math.max(1, Number.parseInt(e.target.value, 10) || 1),
                })
              }
              className="h-8 text-xs font-mono"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[10px] font-bold text-muted-foreground mb-1">
              Ligne corrigée (optionnel)
            </label>
            <Input
              type="text"
              value={block.fixedLine ?? ''}
              onChange={(e) =>
                onChange({ ...block, fixedLine: e.target.value || undefined })
              }
              placeholder="Ex: for (let i = 0; i < notes.length; i++) {"
              className="h-8 text-xs font-mono"
            />
          </div>
        </div>

        <Input
          type="text"
          value={block.hint ?? ''}
          onChange={(e) =>
            onChange({ ...block, hint: e.target.value || undefined })
          }
          placeholder="Indice progressif (optionnel)"
          className="h-8 text-xs"
        />

        <Textarea
          rows={2}
          value={block.explanation}
          onChange={(e) => onChange({ ...block, explanation: e.target.value })}
          placeholder="Explication affichée une fois le bug trouvé"
          className="text-xs"
        />
      </div>
    );
  }

  // micro_check
  return (
    <div className="p-3.5 space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <Input
          type="text"
          value={block.title ?? ''}
          onChange={(e) =>
            onChange({ ...block, title: e.target.value || undefined })
          }
          placeholder="Titre (ex: Check-in express)"
          className="h-8 text-xs"
        />
        <Input
          type="text"
          value={block.question}
          onChange={(e) => onChange({ ...block, question: e.target.value })}
          placeholder="Question rapide"
          className="h-8 text-xs"
        />
      </div>

      <div className="space-y-1.5">
        <p className="text-[11px] font-bold text-muted-foreground">
          Options (coche la bonne réponse)
        </p>
        {block.options.map((opt, idx) => (
          <div key={opt.id} className="flex items-center gap-2">
            <input
              type="radio"
              name={`micro-check-${block.question.slice(0, 12)}`}
              checked={block.correctOptionId === opt.id}
              onChange={() => onChange({ ...block, correctOptionId: opt.id })}
              className="cursor-pointer"
              aria-label={`Marquer l'option ${idx + 1} comme correcte`}
            />
            <Input
              type="text"
              value={opt.text}
              onChange={(e) => {
                const options = block.options.map((o, i) =>
                  i === idx ? { ...o, text: e.target.value } : o
                );
                onChange({ ...block, options });
              }}
              placeholder={`Option ${idx + 1}`}
              className="h-8 text-xs flex-1"
            />
            {block.options.length > 2 && (
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...block,
                    options: block.options.filter((_, i) => i !== idx),
                  })
                }
                className="w-7 h-7 rounded-md border border-border text-muted-foreground hover:text-destructive inline-flex items-center justify-center cursor-pointer"
                aria-label="Supprimer cette option"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() =>
            onChange({
              ...block,
              options: [...block.options, { id: `opt_${Date.now()}`, text: '' }],
            })
          }
          className="h-7 text-[11px] font-bold gap-1 cursor-pointer"
        >
          <Plus className="w-3 h-3" />
          Ajouter une option
        </Button>
      </div>

      <Textarea
        rows={2}
        value={block.explanation}
        onChange={(e) => onChange({ ...block, explanation: e.target.value })}
        placeholder="Explication immédiate"
        className="text-xs"
      />
    </div>
  );
}
