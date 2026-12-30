'use client';

import React, { useRef, useState } from 'react';
import {
  Bold,
  Code,
  Columns2,
  Eye,
  FileCode2,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  Pencil,
  Plus,
  Quote,
  Sparkles,
  X,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { AiRichResponse } from '@/components/ai/AiRichResponse';
import { LessonBlocksRenderer } from '@/components/course/LessonBlocksRenderer';
import { LessonBlocksListEditor } from '@/components/admin/lesson-editor/LessonBlocksListEditor';

// Chargée uniquement à l'ouverture de la modale de recadrage (clic « + Illustration »).
const ManualImageCropModal = dynamic(
  () =>
    import('@/components/admin/ManualImageCropModal').then((mod) => mod.ManualImageCropModal),
  { ssr: false }
);
import {
  createDefaultInteractiveBlock,
  type ImageContentBlock,
  type InteractiveBlockType,
  type LessonContentBlock,
} from '@/lib/core/lesson-blocks';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

const CODE_LANGUAGES = [
  'TypeScript',
  'JavaScript',
  'JSX',
  'TSX',
  'HTML',
  'CSS',
  'Python',
  'SQL',
  'Bash',
  'JSON',
  'Dart',
  'PHP',
] as const;

const LESSON_TEMPLATE = `## Objectif de la leçon

Explique ici en 2 ou 3 phrases ce que l'étudiant va comprendre et maîtriser à la fin de cette leçon.

## 1. Notion principale

Décris le concept pas à pas avec des exemples concrets. Utilise \`le code en ligne\` pour nommer les variables, fonctions ou balises.

\`\`\`javascript
// Exemple pratique commenté
function saluerEtudiant(prenom) {
  return \`Bienvenue dans ce cours, \${prenom} !\`;
}

console.log(saluerEtudiant('Aminata'));
\`\`\`

## 2. Points d'attention

- Premier point important à retenir
- Deuxième bonne pratique à appliquer

> Astuce : Teste toujours ton code étape par étape dans la console ou le bac à sable Learnity.`;

const BLOCK_TYPE_LABELS: Record<LessonContentBlock['type'], string> = {
  markdown: 'Texte / Markdown',
  image: 'Illustration',
  code: 'Bloc de code',
  table: 'Tableau',
  comparison: 'Comparaison',
  zones: 'Schéma en zones',
  callout: 'Encadré pédagogique',
  live_coding_atelier: 'Atelier Live Coding',
  checklist: 'Checklist',
  spaced_repetition: 'Répétition espacée',
  story_scenario: 'Mise en situation',
  flashcards_deck: 'Flashcards interactives',
  spot_the_bug: 'Trouve le bug',
  micro_check: 'Check-in express',
};

function getRichBlockSummary(block: LessonContentBlock): string {
  switch (block.type) {
    case 'code':
      return `${block.title ? `${block.title} · ` : ''}${block.language}`;
    case 'table':
      return `${block.title || 'Tableau'} (${block.rows.length} ligne${block.rows.length > 1 ? 's' : ''})`;
    case 'comparison':
      return `${block.title || 'Comparaison'} (${block.left.title} vs ${block.right.title})`;
    case 'zones':
      return `${block.title || 'Zones'} (${block.cards.length} zone${block.cards.length > 1 ? 's' : ''})`;
    case 'callout':
      return block.title || block.body.slice(0, 70);
    case 'live_coding_atelier':
      return block.title || 'Atelier guidé';
    case 'checklist':
      return `${block.title || 'Checklist'} (${block.columns.length} colonnes)`;
    case 'spaced_repetition':
      return `${block.title || 'Répétition espacée'} (${block.rows.length} lignes)`;
    case 'image':
      return block.caption || block.alt || 'Illustration';
    case 'story_scenario':
      return `${block.title} (${block.choices.length} choix)`;
    case 'flashcards_deck':
      return `${block.title} (${block.cards.length} carte${block.cards.length > 1 ? 's' : ''})`;
    case 'spot_the_bug':
      return `${block.title} · ligne ${block.bugLine}`;
    case 'micro_check':
      return block.question.slice(0, 70);
    case 'markdown':
      return block.content.slice(0, 80);
  }
}

export function extractMarkdownFromBlocks(blocks: LessonContentBlock[]): string {
  return blocks
    .filter((b): b is { type: 'markdown'; content: string } => b.type === 'markdown')
    .map((b) => b.content.trim())
    .filter(Boolean)
    .join('\n\n');
}

interface LessonContentEditorProps {
  lessonId?: string;
  value: string;
  onChange: (next: string) => void;
  contentBlocks?: LessonContentBlock[];
  onContentBlocksChange?: (next: LessonContentBlock[] | undefined) => void;
  isTextLesson?: boolean;
  defaultLanguage?: string;
}

export function LessonContentEditor({
  lessonId = 'preview',
  value,
  onChange,
  contentBlocks,
  onContentBlocksChange,
  isTextLesson = false,
  defaultLanguage,
}: LessonContentEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const blockTextareaRefs = useRef<Record<number, HTMLTextAreaElement | null>>({});
  const pendingSplitRef = useRef<{ index: number; cursor: number } | null>(null);

  const [viewMode, setViewMode] = useState<'edit' | 'preview' | 'split'>('edit');
  const [codeLang, setCodeLang] = useState<string>(
    defaultLanguage && CODE_LANGUAGES.includes(defaultLanguage as (typeof CODE_LANGUAGES)[number])
      ? defaultLanguage
      : 'JavaScript'
  );
  const [stepBuilderOpen, setStepBuilderOpen] = useState(false);
  const [stepTitle, setStepTitle] = useState('');
  const [stepNote, setStepNote] = useState('');
  const [stepCode, setStepCode] = useState('');

  // Image crop modal state
  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [editingImageIndex, setEditingImageIndex] = useState<number | null>(null);
  const [insertAfterIndex, setInsertAfterIndex] = useState<number | null>(null);

  // Drag & drop state
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);

  const isBlocksMode = Boolean(onContentBlocksChange && contentBlocks && contentBlocks.length > 0);
  const blocks = contentBlocks ?? [];

  const updateBlocks = (nextBlocks: LessonContentBlock[]) => {
    if (!onContentBlocksChange) return;
    if (nextBlocks.length === 0) {
      onContentBlocksChange(undefined);
      onChange('');
      return;
    }
    onContentBlocksChange(nextBlocks);
    const derivedMd = extractMarkdownFromBlocks(nextBlocks);
    if (derivedMd || nextBlocks.every((b) => b.type === 'markdown' || b.type === 'image')) {
      onChange(derivedMd);
    }
  };

  const applySnippetToElement = (
    el: HTMLTextAreaElement | null,
    current: string,
    setText: (next: string) => void,
    before: string,
    after = '',
    placeholder = ''
  ) => {
    if (!el) {
      setText(`${current}${current && !current.endsWith('\n') ? '\n' : ''}${before}${placeholder}${after}`);
      return;
    }
    const start = el.selectionStart ?? current.length;
    const end = el.selectionEnd ?? current.length;
    const selected = current.slice(start, end) || placeholder;
    const nextValue = current.slice(0, start) + before + selected + after + current.slice(end);
    setText(nextValue);

    requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + before.length;
      el.setSelectionRange(cursorStart, cursorStart + selected.length);
    });
  };

  const insertLinePrefixToElement = (
    el: HTMLTextAreaElement | null,
    current: string,
    setText: (next: string) => void,
    prefix: string,
    placeholder: string
  ) => {
    if (!el) {
      setText(`${current}${current && !current.endsWith('\n') ? '\n' : ''}${prefix}${placeholder}`);
      return;
    }
    const start = el.selectionStart ?? current.length;
    const end = el.selectionEnd ?? current.length;
    const needsLeadingNewline = start > 0 && current[start - 1] !== '\n';
    const leading = needsLeadingNewline ? '\n' : '';
    const selected = current.slice(start, end) || placeholder;
    const inserted = `${leading}${prefix}${selected}`;
    const nextValue = current.slice(0, start) + inserted + current.slice(end);
    setText(nextValue);

    requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + leading.length + prefix.length;
      el.setSelectionRange(cursorStart, cursorStart + selected.length);
    });
  };

  const applySnippet = (before: string, after = '', placeholder = '') =>
    applySnippetToElement(textareaRef.current, value, onChange, before, after, placeholder);

  const insertLinePrefix = (prefix: string, placeholder: string) =>
    insertLinePrefixToElement(textareaRef.current, value, onChange, prefix, placeholder);

  const insertCodeBlock = () => {
    const el = textareaRef.current;
    const langTag = codeLang.toLowerCase();
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const selected = value.slice(start, end).trim() || '// Écris ton exemple de code ici';
    const needsLeading = start > 0 && value[start - 1] !== '\n';
    const prefix = `${needsLeading ? '\n\n' : ''}\`\`\`${langTag}\n`;
    const suffix = `\n\`\`\`\n`;
    const nextValue = value.slice(0, start) + prefix + selected + suffix + value.slice(end);
    onChange(nextValue);

    if (el) {
      requestAnimationFrame(() => {
        el.focus();
        const cursorStart = start + prefix.length;
        el.setSelectionRange(cursorStart, cursorStart + selected.length);
      });
    }
  };

  const insertCodingStep = () => {
    const title = stepTitle.trim() || 'Étape pratique';
    const note = stepNote.trim();
    const code = stepCode.trim() || '// Code de cette étape';
    const langTag = codeLang.toLowerCase();
    const block = [
      `### ${title}`,
      note ? `${note}\n` : '',
      `\`\`\`${langTag}`,
      code,
      '```',
    ]
      .filter((part) => part !== '')
      .join('\n');
    const separator = value.trim().length > 0 ? '\n\n' : '';
    onChange(`${value.trimEnd()}${separator}${block}\n`);
    setStepTitle('');
    setStepNote('');
    setStepCode('');
    setStepBuilderOpen(false);
  };

  const openAddImageFromMarkdown = () => {
    const el = textareaRef.current;
    if (el && value.trim()) {
      pendingSplitRef.current = { index: -1, cursor: el.selectionStart ?? value.length };
    } else {
      pendingSplitRef.current = null;
    }
    setEditingImageIndex(null);
    setInsertAfterIndex(null);
    setImageModalOpen(true);
  };

  const openAddImageAfterBlock = (idx: number | null) => {
    pendingSplitRef.current = null;
    setEditingImageIndex(null);
    setInsertAfterIndex(idx);
    setImageModalOpen(true);
  };

  const openEditImageBlock = (idx: number) => {
    pendingSplitRef.current = null;
    setEditingImageIndex(idx);
    setInsertAfterIndex(null);
    setImageModalOpen(true);
  };

  const handleImageConfirm = (newBlocks: ImageContentBlock[]) => {
    if (!onContentBlocksChange) {
      // Fallback if parent doesn't support blocks: insert markdown image tags
      const tags = newBlocks
        .map((b) => `![${b.caption || b.alt || 'Illustration'}](${b.url})`)
        .join('\n\n');
      onChange(`${value.trimEnd()}${value.trim() ? '\n\n' : ''}${tags}\n`);
      return;
    }

    // Editing an existing image block
    if (editingImageIndex !== null && blocks[editingImageIndex]?.type === 'image') {
      const next = [...blocks];
      next.splice(editingImageIndex, 1, ...newBlocks);
      updateBlocks(next);
      setEditingImageIndex(null);
      return;
    }

    // Promoting classic Markdown editor into blocks mode (splitting at cursor if possible)
    if (!isBlocksMode) {
      const trimmed = value.trim();
      const splitInfo = pendingSplitRef.current;
      pendingSplitRef.current = null;

      if (!trimmed) {
        updateBlocks(newBlocks);
        return;
      }

      if (splitInfo && splitInfo.index === -1 && splitInfo.cursor > 0 && splitInfo.cursor < value.length) {
        const before = value.slice(0, splitInfo.cursor).trim();
        const after = value.slice(splitInfo.cursor).trim();
        const promoted: LessonContentBlock[] = [];
        if (before) promoted.push({ type: 'markdown', content: before });
        promoted.push(...newBlocks);
        if (after) promoted.push({ type: 'markdown', content: after });
        updateBlocks(promoted);
        return;
      }

      updateBlocks([{ type: 'markdown', content: trimmed }, ...newBlocks]);
      return;
    }

    // Already in blocks mode: insert after requested block (or at end)
    const next = [...blocks];
    if (insertAfterIndex !== null && insertAfterIndex >= 0 && insertAfterIndex < next.length) {
      next.splice(insertAfterIndex + 1, 0, ...newBlocks);
    } else {
      next.push(...newBlocks);
    }
    setInsertAfterIndex(null);
    updateBlocks(next);
  };

  const moveBlock = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= blocks.length || fromIdx === toIdx) return;
    const next = [...blocks];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    updateBlocks(next);
  };

  const deleteBlock = (idx: number) => {
    const next = blocks.filter((_, i) => i !== idx);
    updateBlocks(next);
  };

  const splitMarkdownBlock = (idx: number) => {
    const block = blocks[idx];
    if (!block || block.type !== 'markdown') return;
    const el = blockTextareaRefs.current[idx];
    const text = block.content;
    const cursor = el?.selectionStart ?? Math.floor(text.length / 2);
    const before = text.slice(0, cursor).trim();
    const after = text.slice(cursor).trim();

    if (!before || !after) {
      // Insert a new empty markdown block right after so user can still separate easily
      const next = [...blocks];
      next.splice(idx + 1, 0, { type: 'markdown', content: '' });
      updateBlocks(next);
      return;
    }

    const next = [...blocks];
    next.splice(
      idx,
      1,
      { type: 'markdown', content: before },
      { type: 'markdown', content: after }
    );
    updateBlocks(next);
  };

  const addMarkdownBlockAfter = (idx: number | null) => {
    const next = [...blocks];
    const newBlock: LessonContentBlock = { type: 'markdown', content: '' };
    if (idx !== null && idx >= 0 && idx < next.length) {
      next.splice(idx + 1, 0, newBlock);
    } else {
      next.push(newBlock);
    }
    updateBlocks(next);
  };

  const addInteractiveBlock = (type: InteractiveBlockType) => {
    const newBlock = createDefaultInteractiveBlock(type);
    const base: LessonContentBlock[] = isBlocksMode
      ? [...blocks]
      : value.trim()
        ? [{ type: 'markdown', content: value.trim() }]
        : [];
    updateBlocks([...base, newBlock]);
  };

  const updateInteractiveBlock = (idx: number, nextBlock: LessonContentBlock) => {
    const next = blocks.map((b, i) => (i === idx ? nextBlock : b));
    updateBlocks(next);
  };

  const handleDragStart = (idx: number) => (e: React.DragEvent) => {
    setDragIndex(idx);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(idx));
  };

  const handleDragOver = (idx: number) => (e: React.DragEvent) => {
    e.preventDefault();
    if (dragIndex === null || dragIndex === idx) return;
    setDropTargetIndex(idx);
  };

  const handleDrop = (idx: number) => (e: React.DragEvent) => {
    e.preventDefault();
    if (dragIndex !== null && dragIndex !== idx) {
      moveBlock(dragIndex, idx);
    }
    setDragIndex(null);
    setDropTargetIndex(null);
  };

  const handleDragEnd = () => {
    setDragIndex(null);
    setDropTargetIndex(null);
  };

  const updateMarkdownBlock = (idx: number, nextContent: string) => {
    const current = blocks[idx];
    const next = [...blocks];
    next[idx] = {
      type: 'markdown',
      ...(current?.type === 'markdown' && current.title ? { title: current.title } : {}),
      content: nextContent,
    };
    updateBlocks(next);
  };

  const updateImageBlockMeta = (
    idx: number,
    patch: Partial<Pick<ImageContentBlock, 'caption' | 'alt' | 'layout'>>
  ) => {
    const current = blocks[idx];
    if (!current || current.type !== 'image') return;
    const next = [...blocks];
    next[idx] = { ...current, ...patch };
    updateBlocks(next);
  };

  const collapseToPlainMarkdown = () => {
    if (!onContentBlocksChange) return;
    const merged = extractMarkdownFromBlocks(blocks);
    onContentBlocksChange(undefined);
    onChange(merged);
  };

  const hasNonMarkdownBlocks = blocks.some((b) => b.type !== 'markdown');
  const editingImageBlock =
    editingImageIndex !== null && blocks[editingImageIndex]?.type === 'image'
      ? (blocks[editingImageIndex] as ImageContentBlock)
      : null;

  return (
    <div className="space-y-2.5 pt-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <Label htmlFor="ed-markdown" className="text-xs font-bold text-foreground">
            {isTextLesson
              ? 'Contenu complet de la leçon (sections, explications, code & illustrations)'
              : 'Contenu écrit détaillé, blocs de code & illustrations (optionnel)'}
          </Label>
          <p className="text-[11px] text-muted-foreground">
            {isBlocksMode
              ? 'Mode blocs actif : glisse les poignées ou utilise ↑ ↓ pour déplacer tes illustrations où tu veux.'
              : (
                <>
                  Structure le cours avec des titres (<code className="font-mono">##</code>), listes,
                  encadrés (<code className="font-mono">&gt;</code>), blocs de code (
                  <code className="font-mono">```lang</code>) et illustrations découpées manuellement.
                </>
              )}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {!isBlocksMode && !value.trim() && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onChange(LESSON_TEMPLATE)}
              className="h-8 px-2.5 rounded-lg border-input text-[11px] font-semibold text-foreground hover:border-[#FF5218] cursor-pointer gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#FF5218]" />
              <span>Modèle de leçon</span>
            </Button>
          )}
          {isBlocksMode && !hasNonMarkdownBlocks && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={collapseToPlainMarkdown}
              className="h-8 px-2.5 rounded-lg border-input text-[11px] font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Mode texte simple
            </Button>
          )}
          <div className="inline-flex rounded-lg border border-border bg-background p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('edit')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                viewMode === 'edit'
                  ? 'bg-white text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Pencil className="w-3 h-3" />
              <span>Éditer</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('preview')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                viewMode === 'preview'
                  ? 'bg-white text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Eye className="w-3 h-3" />
              <span>Aperçu</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('split')}
              className={`hidden md:inline-flex px-2.5 py-1 rounded-md text-[11px] font-semibold items-center gap-1 cursor-pointer transition-colors ${
                viewMode === 'split'
                  ? 'bg-white text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Columns2 className="w-3 h-3" />
              <span>Partagé</span>
            </button>
          </div>
        </div>
      </div>

      {/* Classic Formatting Toolbar (when not in blocks mode) */}
      {!isBlocksMode && viewMode !== 'preview' && (
        <div className="flex flex-wrap items-center gap-1.5 p-2 rounded-xl border border-border bg-background">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            title="Titre de section (H2)"
            onClick={() => insertLinePrefix('## ', 'Titre de section')}
            className="h-7 px-2 rounded-lg text-xs font-semibold text-foreground hover:bg-white cursor-pointer"
          >
            <Heading2 className="w-3.5 h-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            title="Sous-titre (H3)"
            onClick={() => insertLinePrefix('### ', 'Sous-section')}
            className="h-7 px-2 rounded-lg text-xs font-semibold text-foreground hover:bg-white cursor-pointer"
          >
            <Heading3 className="w-3.5 h-3.5" />
          </Button>

          <span className="w-px h-4 bg-secondary mx-0.5" />

          <Button
            type="button"
            variant="ghost"
            size="sm"
            title="Gras"
            onClick={() => applySnippet('**', '**', 'texte important')}
            className="h-7 px-2 rounded-lg text-xs font-semibold text-foreground hover:bg-white cursor-pointer"
          >
            <Bold className="w-3.5 h-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            title="Italique"
            onClick={() => applySnippet('*', '*', 'texte en italique')}
            className="h-7 px-2 rounded-lg text-xs font-semibold text-foreground hover:bg-white cursor-pointer"
          >
            <Italic className="w-3.5 h-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            title="Code en ligne"
            onClick={() => applySnippet('`', '`', 'maVariable')}
            className="h-7 px-2 rounded-lg text-xs font-semibold text-foreground hover:bg-white cursor-pointer"
          >
            <Code className="w-3.5 h-3.5" />
          </Button>

          <span className="w-px h-4 bg-secondary mx-0.5" />

          <Button
            type="button"
            variant="ghost"
            size="sm"
            title="Liste à puces"
            onClick={() => insertLinePrefix('- ', 'Élément de liste')}
            className="h-7 px-2 rounded-lg text-xs font-semibold text-foreground hover:bg-white cursor-pointer"
          >
            <List className="w-3.5 h-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            title="Liste numérotée"
            onClick={() => insertLinePrefix('1. ', 'Première étape')}
            className="h-7 px-2 rounded-lg text-xs font-semibold text-foreground hover:bg-white cursor-pointer"
          >
            <ListOrdered className="w-3.5 h-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            title="Encadré / Astuce"
            onClick={() => insertLinePrefix('> ', 'Astuce ou remarque clé pour les étudiants.')}
            className="h-7 px-2 rounded-lg text-xs font-semibold text-foreground hover:bg-white cursor-pointer"
          >
            <Quote className="w-3.5 h-3.5" />
          </Button>

          <span className="w-px h-4 bg-secondary mx-0.5" />

          <div className="flex flex-wrap items-center gap-1.5 ml-auto">
            <Select value={codeLang} onValueChange={(v) => v && setCodeLang(v)}>
              <SelectTrigger className="h-7 w-[108px] px-2 rounded-lg border-input bg-white text-[11px] font-mono">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CODE_LANGUAGES.map((lang) => (
                  <SelectItem key={lang} value={lang} className="text-xs font-mono">
                    {lang}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={openAddImageFromMarkdown}
              className="h-7 px-2.5 rounded-lg border-input bg-white text-foreground hover:border-[#FF5218] hover:text-[#D94312] text-[11px] font-bold cursor-pointer gap-1"
              title="Ajouter une illustration avec découpage manuel (sans IA)"
            >
              <ImagePlus className="w-3.5 h-3.5 text-[#FF5218]" />
              <span>Illustration</span>
            </Button>
            <Select
              value=""
              onValueChange={(val) => {
                if (
                  val === 'story_scenario' ||
                  val === 'flashcards_deck' ||
                  val === 'spot_the_bug' ||
                  val === 'micro_check'
                ) {
                  addInteractiveBlock(val);
                }
              }}
            >
              <SelectTrigger className="h-7 w-[142px] px-2.5 rounded-lg border-input bg-card text-[11px] font-bold text-foreground">
                <SelectValue placeholder="+ Format interactif" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="story_scenario" className="text-xs">
                  Mise en situation
                </SelectItem>
                <SelectItem value="flashcards_deck" className="text-xs">
                  Flashcards interactives
                </SelectItem>
                <SelectItem value="spot_the_bug" className="text-xs">
                  Trouve le bug
                </SelectItem>
                <SelectItem value="micro_check" className="text-xs">
                  Check-in express
                </SelectItem>
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setStepBuilderOpen((v) => !v)}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-bold cursor-pointer gap-1 ${
                stepBuilderOpen
                  ? 'border-[#FF5218] bg-[#FFEFE8] text-[#D94312]'
                  : 'border-[#FF5218]/40 bg-white text-[#D94312] hover:bg-[#FFEFE8]'
              }`}
              title="Ajouter une étape interactive qui apparaîtra dans la timeline du Lab"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Étape de coding</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={insertCodeBlock}
              className="h-7 px-2.5 rounded-lg border-[#141413] bg-[#141413] hover:bg-[#2A2926] text-white hover:text-white text-[11px] font-bold cursor-pointer gap-1.5"
            >
              <FileCode2 className="w-3.5 h-3.5 text-[#FF5218]" />
              <span>+ Bloc de code</span>
            </Button>
          </div>
        </div>
      )}

      {!isBlocksMode && viewMode !== 'preview' && stepBuilderOpen && (
        <div className="rounded-xl border border-[#FF5218]/35 bg-[#FFF8F5] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold text-foreground">
                Nouvelle étape de coding (Timeline du Lab)
              </p>
              <p className="text-[11px] text-muted-foreground">
                Ce bloc apparaît automatiquement comme étape cliquable dans le Lab étudiant.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStepBuilderOpen(false)}
              className="w-7 h-7 rounded-lg text-muted-foreground hover:bg-white inline-flex items-center justify-center cursor-pointer"
              aria-label="Fermer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={stepTitle}
              onChange={(e) => setStepTitle(e.target.value)}
              placeholder="Titre (ex: 1. Structure de la carte)"
              className="h-9 px-3 rounded-lg border border-input bg-white text-xs text-foreground focus:outline-none focus:border-[#FF5218]"
            />
            <input
              type="text"
              value={stepNote}
              onChange={(e) => setStepNote(e.target.value)}
              placeholder="Consigne courte (optionnel)"
              className="h-9 px-3 rounded-lg border border-input bg-white text-xs text-foreground focus:outline-none focus:border-[#FF5218]"
            />
          </div>

          <Textarea
            rows={4}
            value={stepCode}
            onChange={(e) => setStepCode(e.target.value)}
            placeholder={`Code ${codeLang} de cette étape...`}
            className="w-full p-2.5 rounded-lg border-input bg-white text-xs font-mono text-foreground"
          />

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono text-muted-foreground">
              Langage sélectionné : <strong>{codeLang}</strong>
            </span>
            <Button
              type="button"
              size="sm"
              onClick={insertCodingStep}
              className="h-8 px-3 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
            >
              Insérer l’étape dans la leçon
            </Button>
          </div>
        </div>
      )}

      {/* Editor & Live Preview */}
      <div
        className={
          viewMode === 'split'
            ? 'grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch'
            : 'block'
        }
      >
        {viewMode !== 'preview' && !isBlocksMode && (
          <Textarea
            ref={textareaRef}
            id="ed-markdown"
            rows={isTextLesson ? 14 : 8}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={
              isTextLesson
                ? 'Rédige le cours complet ici...\n\n## Introduction\nExplique la notion avec du texte clair et des blocs de code :\n\n```js\nconst message = "Bonjour Learnity";\n```'
                : 'Ajoute des explications détaillées, étapes ou blocs de code supplémentaires pour accompagner la vidéo...'
            }
            className="w-full p-3.5 rounded-xl border-input bg-white text-sm text-foreground font-mono leading-relaxed min-h-[220px]"
          />
        )}

        {/* Block-based Reorderable Editor */}
        {viewMode !== 'preview' && isBlocksMode && (
          <LessonBlocksListEditor
            blocks={blocks}
            codeLang={codeLang}
            dragIndex={dragIndex}
            dropTargetIndex={dropTargetIndex}
            blockTextareaRefs={blockTextareaRefs}
            blockTypeLabels={BLOCK_TYPE_LABELS}
            getRichBlockSummary={getRichBlockSummary}
            handleDragStart={handleDragStart}
            handleDragOver={handleDragOver}
            handleDrop={handleDrop}
            handleDragEnd={handleDragEnd}
            splitMarkdownBlock={splitMarkdownBlock}
            openAddImageAfterBlock={openAddImageAfterBlock}
            moveBlock={moveBlock}
            deleteBlock={deleteBlock}
            updateMarkdownBlock={updateMarkdownBlock}
            updateImageBlockMeta={updateImageBlockMeta}
            openEditImageBlock={openEditImageBlock}
            addMarkdownBlockAfter={addMarkdownBlockAfter}
            addInteractiveBlock={addInteractiveBlock}
            updateInteractiveBlock={updateInteractiveBlock}
            applySnippetToElement={applySnippetToElement}
            insertLinePrefixToElement={insertLinePrefixToElement}
          />
        )}

        {viewMode !== 'edit' && (
          <div className="rounded-xl border border-border bg-background p-4 sm:p-5 min-h-[220px] max-h-[540px] overflow-y-auto">
            {isBlocksMode ? (
              <LessonBlocksRenderer lessonId={lessonId} blocks={blocks} />
            ) : value.trim() ? (
              <AiRichResponse content={value} />
            ) : (
              <p className="text-xs text-[#8D8982] italic">
                Aucun contenu rédigé pour l&apos;instant. Passe en mode Éditer ou clique sur « Modèle
                de leçon » pour démarrer.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Manual Image Crop Modal (no AI) — montée seulement quand ouverte */}
      {imageModalOpen && (
        <ManualImageCropModal
          open={imageModalOpen}
          onOpenChange={(nextOpen) => {
            setImageModalOpen(nextOpen);
            if (!nextOpen) {
              setEditingImageIndex(null);
              setInsertAfterIndex(null);
              pendingSplitRef.current = null;
            }
          }}
          initialBlock={editingImageBlock}
          onConfirm={handleImageConfirm}
        />
      )}
    </div>
  );
}
