'use client';

import type { DragEvent, MutableRefObject } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bold,
  Bug,
  Code,
  Crop,
  FileCode2,
  GripVertical,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Layers,
  List,
  MessageSquareQuote,
  Quote,
  Scissors,
  Trash2,
  Type,
  Zap,
} from 'lucide-react';
import type {
  ImageContentBlock,
  InteractiveBlockType,
  LessonContentBlock,
} from '@/lib/core/lesson-blocks';
import {
  InteractiveBlockEditor,
  isInteractiveBlock,
} from './InteractiveBlockEditor';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

interface LessonBlocksListEditorProps {
  blocks: LessonContentBlock[];
  codeLang: string;
  dragIndex: number | null;
  dropTargetIndex: number | null;
  blockTextareaRefs: MutableRefObject<Record<number, HTMLTextAreaElement | null>>;
  blockTypeLabels: Record<LessonContentBlock['type'], string>;
  getRichBlockSummary: (block: LessonContentBlock) => string;
  handleDragStart: (index: number) => (e: DragEvent) => void;
  handleDragOver: (index: number) => (e: DragEvent) => void;
  handleDrop: (index: number) => (e: DragEvent) => void;
  handleDragEnd: () => void;
  splitMarkdownBlock: (index: number) => void;
  openAddImageAfterBlock: (index: number) => void;
  moveBlock: (fromIndex: number, toIndex: number) => void;
  deleteBlock: (index: number) => void;
  updateMarkdownBlock: (index: number, nextContent: string) => void;
  updateImageBlockMeta: (index: number, patch: Partial<ImageContentBlock>) => void;
  openEditImageBlock: (index: number) => void;
  addMarkdownBlockAfter: (index: number) => void;
  addInteractiveBlock: (type: InteractiveBlockType) => void;
  updateInteractiveBlock: (index: number, nextBlock: LessonContentBlock) => void;
  applySnippetToElement: (
    el: HTMLTextAreaElement | null,
    current: string,
    onUpdate: (next: string) => void,
    before: string,
    after?: string,
    placeholder?: string
  ) => void;
  insertLinePrefixToElement: (
    el: HTMLTextAreaElement | null,
    current: string,
    onUpdate: (next: string) => void,
    prefix: string,
    placeholder: string
  ) => void;
}

export function LessonBlocksListEditor({
  blocks,
  codeLang,
  dragIndex,
  dropTargetIndex,
  blockTextareaRefs,
  blockTypeLabels,
  getRichBlockSummary,
  handleDragStart,
  handleDragOver,
  handleDrop,
  handleDragEnd,
  splitMarkdownBlock,
  openAddImageAfterBlock,
  moveBlock,
  deleteBlock,
  updateMarkdownBlock,
  updateImageBlockMeta,
  openEditImageBlock,
  addMarkdownBlockAfter,
  addInteractiveBlock,
  updateInteractiveBlock,
  applySnippetToElement,
  insertLinePrefixToElement,
}: LessonBlocksListEditorProps) {
  return (
    <div className="space-y-2.5">
      {blocks.map((block, idx) => {
        const isDragging = dragIndex === idx;
        const isDropTarget = dropTargetIndex === idx;
        return (
          <div
            key={`${block.type}-${idx}`}
            draggable
            onDragStart={handleDragStart(idx)}
            onDragOver={handleDragOver(idx)}
            onDrop={handleDrop(idx)}
            onDragEnd={handleDragEnd}
            className={`rounded-xl border bg-white transition-all ${
              isDropTarget ? 'border-[#FF5218] ring-2 ring-[#FF5218]/25' : 'border-border'
            } ${isDragging ? 'opacity-50' : ''}`}
          >
            {/* Block Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-border bg-background rounded-t-xl">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="text-[#8D8982] hover:text-foreground cursor-grab active:cursor-grabbing"
                  title="Glisser pour déplacer ce bloc"
                >
                  <GripVertical className="w-4 h-4" />
                </span>
                <span className="text-[11px] font-extrabold text-foreground inline-flex items-center gap-1.5">
                  {block.type === 'image' ? (
                    <ImagePlus className="w-3.5 h-3.5 text-[#FF5218]" />
                  ) : block.type === 'story_scenario' ? (
                    <MessageSquareQuote className="w-3.5 h-3.5 text-[#FF5218]" />
                  ) : block.type === 'flashcards_deck' ? (
                    <Layers className="w-3.5 h-3.5 text-[#FF5218]" />
                  ) : block.type === 'spot_the_bug' ? (
                    <Bug className="w-3.5 h-3.5 text-[#FF5218]" />
                  ) : block.type === 'micro_check' ? (
                    <Zap className="w-3.5 h-3.5 text-[#FF5218]" />
                  ) : block.type === 'markdown' ? (
                    <Type className="w-3.5 h-3.5 text-muted-foreground" />
                  ) : (
                    <FileCode2 className="w-3.5 h-3.5 text-muted-foreground" />
                  )}
                  <span>{blockTypeLabels[block.type]}</span>
                </span>
                <span className="text-[10px] font-mono text-[#8D8982]">#{idx + 1}</span>
              </div>

              <div className="flex items-center gap-1">
                {block.type === 'markdown' && (
                  <>
                    <button
                      type="button"
                      onClick={() => splitMarkdownBlock(idx)}
                      className="h-6 px-2 rounded-md border border-border bg-white hover:border-[#FF5218] text-[10px] font-bold text-muted-foreground hover:text-[#D94312] inline-flex items-center gap-1 cursor-pointer"
                      title="Scinder ce bloc de texte au curseur pour glisser une illustration au milieu"
                    >
                      <Scissors className="w-3 h-3" />
                      <span className="hidden sm:inline">Scinder</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openAddImageAfterBlock(idx)}
                      className="h-6 px-2 rounded-md border border-border bg-white hover:border-[#FF5218] text-[10px] font-bold text-muted-foreground hover:text-[#D94312] inline-flex items-center gap-1 cursor-pointer"
                      title="Insérer une illustration juste après ce bloc"
                    >
                      <ImagePlus className="w-3 h-3 text-[#FF5218]" />
                      <span className="hidden sm:inline">+ Image</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveBlock(idx, idx - 1)}
                  className="w-6 h-6 rounded-md border border-border bg-white text-muted-foreground hover:text-foreground disabled:opacity-35 inline-flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                  title="Monter ce bloc"
                  aria-label="Monter ce bloc"
                >
                  <ArrowUp className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  disabled={idx === blocks.length - 1}
                  onClick={() => moveBlock(idx, idx + 1)}
                  className="w-6 h-6 rounded-md border border-border bg-white text-muted-foreground hover:text-foreground disabled:opacity-35 inline-flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                  title="Descendre ce bloc"
                  aria-label="Descendre ce bloc"
                >
                  <ArrowDown className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteBlock(idx)}
                  className="w-6 h-6 rounded-md border border-border bg-white text-muted-foreground hover:text-[#D9383A] hover:border-[#D9383A]/40 inline-flex items-center justify-center cursor-pointer"
                  title="Supprimer ce bloc"
                  aria-label="Supprimer ce bloc"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Block Body */}
            {block.type === 'markdown' ? (
              <div className="p-2.5 space-y-2">
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      insertLinePrefixToElement(
                        blockTextareaRefs.current[idx] ?? null,
                        block.content,
                        (next) => updateMarkdownBlock(idx, next),
                        '## ',
                        'Titre'
                      )
                    }
                    className="h-6 px-1.5 rounded hover:bg-background text-foreground cursor-pointer"
                    title="Titre (H2)"
                  >
                    <Heading2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      insertLinePrefixToElement(
                        blockTextareaRefs.current[idx] ?? null,
                        block.content,
                        (next) => updateMarkdownBlock(idx, next),
                        '### ',
                        'Sous-titre'
                      )
                    }
                    className="h-6 px-1.5 rounded hover:bg-background text-foreground cursor-pointer"
                    title="Sous-titre (H3)"
                  >
                    <Heading3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      applySnippetToElement(
                        blockTextareaRefs.current[idx] ?? null,
                        block.content,
                        (next) => updateMarkdownBlock(idx, next),
                        '**',
                        '**',
                        'gras'
                      )
                    }
                    className="h-6 px-1.5 rounded hover:bg-background text-foreground cursor-pointer"
                    title="Gras"
                  >
                    <Bold className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      applySnippetToElement(
                        blockTextareaRefs.current[idx] ?? null,
                        block.content,
                        (next) => updateMarkdownBlock(idx, next),
                        '*',
                        '*',
                        'italique'
                      )
                    }
                    className="h-6 px-1.5 rounded hover:bg-background text-foreground cursor-pointer"
                    title="Italique"
                  >
                    <Italic className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      applySnippetToElement(
                        blockTextareaRefs.current[idx] ?? null,
                        block.content,
                        (next) => updateMarkdownBlock(idx, next),
                        '`',
                        '`',
                        'code'
                      )
                    }
                    className="h-6 px-1.5 rounded hover:bg-background text-foreground cursor-pointer"
                    title="Code inline"
                  >
                    <Code className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      insertLinePrefixToElement(
                        blockTextareaRefs.current[idx] ?? null,
                        block.content,
                        (next) => updateMarkdownBlock(idx, next),
                        '- ',
                        'Élément'
                      )
                    }
                    className="h-6 px-1.5 rounded hover:bg-background text-foreground cursor-pointer"
                    title="Liste"
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      insertLinePrefixToElement(
                        blockTextareaRefs.current[idx] ?? null,
                        block.content,
                        (next) => updateMarkdownBlock(idx, next),
                        '> ',
                        'Astuce'
                      )
                    }
                    className="h-6 px-1.5 rounded hover:bg-background text-foreground cursor-pointer"
                    title="Citation / Astuce"
                  >
                    <Quote className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const langTag = codeLang.toLowerCase();
                      const el = blockTextareaRefs.current[idx] ?? null;
                      const start = el?.selectionStart ?? block.content.length;
                      const end = el?.selectionEnd ?? block.content.length;
                      const selected = block.content.slice(start, end).trim() || '// Code ici';
                      const needsLead = start > 0 && block.content[start - 1] !== '\n';
                      const prefix = `${needsLead ? '\n\n' : ''}\`\`\`${langTag}\n`;
                      const suffix = `\n\`\`\`\n`;
                      updateMarkdownBlock(
                        idx,
                        block.content.slice(0, start) +
                          prefix +
                          selected +
                          suffix +
                          block.content.slice(end)
                      );
                    }}
                    className="ml-auto h-6 px-2 rounded-md bg-[#141413] text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <FileCode2 className="w-3 h-3 text-[#FF5218]" />
                    <span>+ Code</span>
                  </button>
                </div>
                <Textarea
                  ref={(el) => {
                    blockTextareaRefs.current[idx] = el;
                  }}
                  rows={Math.max(3, Math.min(12, block.content.split('\n').length + 1))}
                  value={block.content}
                  onChange={(e) => updateMarkdownBlock(idx, e.target.value)}
                  placeholder="Écris le texte de cette section…"
                  className="w-full p-2.5 rounded-lg border-input bg-white text-xs text-foreground font-mono leading-relaxed"
                />
              </div>
            ) : block.type === 'image' ? (
              <div className="p-3 flex flex-col sm:flex-row gap-3 items-start">
                <div className="relative w-full sm:w-44 h-28 rounded-xl border border-border bg-background overflow-hidden shrink-0 flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={block.url}
                    alt={block.alt || block.caption || 'Illustration'}
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="flex-1 w-full space-y-2">
                  <Input
                    type="text"
                    value={block.caption ?? ''}
                    onChange={(e) =>
                      updateImageBlockMeta(idx, { caption: e.target.value || undefined })
                    }
                    placeholder="Légende affichée sous l’illustration (optionnel)"
                    className="h-8 px-2.5 rounded-lg border-input text-xs"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      type="text"
                      value={block.alt ?? ''}
                      onChange={(e) =>
                        updateImageBlockMeta(idx, { alt: e.target.value || undefined })
                      }
                      placeholder="Texte alternatif (alt)"
                      className="h-8 px-2.5 rounded-lg border-input text-xs flex-1 min-w-[140px]"
                    />
                    <div className="inline-flex rounded-lg border border-border bg-background p-0.5">
                      {(
                        [
                          { id: 'full', label: 'Pleine' },
                          { id: 'centered', label: 'Centré' },
                          { id: 'compact', label: 'Petit' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateImageBlockMeta(idx, { layout: opt.id })}
                          className={`px-2 py-1 rounded-md text-[10px] font-bold cursor-pointer transition-colors ${
                            (block.layout ?? 'full') === opt.id
                              ? 'bg-[#141413] text-white'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => openEditImageBlock(idx)}
                      className="h-8 px-2.5 rounded-lg border-input text-[11px] font-bold cursor-pointer gap-1"
                    >
                      <Crop className="w-3 h-3 text-[#FF5218]" />
                      <span>Recadrer / Remplacer</span>
                    </Button>
                  </div>
                </div>
              </div>
            ) : isInteractiveBlock(block) ? (
              <InteractiveBlockEditor
                block={block}
                onChange={(nextBlock) => updateInteractiveBlock(idx, nextBlock)}
              />
            ) : (
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="truncate font-medium">{getRichBlockSummary(block)}</span>
                <span className="text-[10px] font-mono bg-background border border-border px-2 py-0.5 rounded shrink-0">
                  Bloc importé
                </span>
              </div>
            )}
          </div>
        );
      })}

      {/* Add Block Bar */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => addMarkdownBlockAfter(blocks.length - 1)}
          className="h-8 px-3 rounded-xl border-dashed border-input text-xs font-bold text-foreground hover:border-[#141413] cursor-pointer gap-1.5"
        >
          <Type className="w-3.5 h-3.5" />
          <span>+ Bloc de texte</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => openAddImageAfterBlock(blocks.length - 1)}
          className="h-8 px-3 rounded-xl border-[#FF5218]/40 bg-[#FFEFE8] text-[#D94312] hover:bg-[#FFE3D6] text-xs font-bold cursor-pointer gap-1.5"
        >
          <ImagePlus className="w-3.5 h-3.5" />
          <span>+ Illustration (découpage manuel)</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => addInteractiveBlock('story_scenario')}
          className="h-8 px-3 rounded-xl border-border bg-card text-xs font-bold text-foreground hover:border-[#FF5218] cursor-pointer gap-1.5"
        >
          <MessageSquareQuote className="w-3.5 h-3.5 text-[#FF5218]" />
          <span>+ Scénario</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => addInteractiveBlock('flashcards_deck')}
          className="h-8 px-3 rounded-xl border-border bg-card text-xs font-bold text-foreground hover:border-[#FF5218] cursor-pointer gap-1.5"
        >
          <Layers className="w-3.5 h-3.5 text-[#FF5218]" />
          <span>+ Flashcards</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => addInteractiveBlock('spot_the_bug')}
          className="h-8 px-3 rounded-xl border-border bg-card text-xs font-bold text-foreground hover:border-[#FF5218] cursor-pointer gap-1.5"
        >
          <Bug className="w-3.5 h-3.5 text-[#FF5218]" />
          <span>+ Trouve le bug</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => addInteractiveBlock('micro_check')}
          className="h-8 px-3 rounded-xl border-border bg-card text-xs font-bold text-foreground hover:border-[#FF5218] cursor-pointer gap-1.5"
        >
          <Zap className="w-3.5 h-3.5 text-[#FF5218]" />
          <span>+ Check-in</span>
        </Button>
      </div>
    </div>
  );
}
