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
  Italic,
  List,
  ListOrdered,
  Pencil,
  Plus,
  Quote,
  Sparkles,
  X,
} from 'lucide-react';
import { AiRichResponse } from '@/components/ai/AiRichResponse';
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

interface LessonContentEditorProps {
  value: string;
  onChange: (next: string) => void;
  isTextLesson?: boolean;
  defaultLanguage?: string;
}

export function LessonContentEditor({
  value,
  onChange,
  isTextLesson = false,
  defaultLanguage,
}: LessonContentEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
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

  const applySnippet = (before: string, after = '', placeholder = '') => {
    const el = textareaRef.current;
    if (!el) {
      onChange(`${value}${value && !value.endsWith('\n') ? '\n' : ''}${before}${placeholder}${after}`);
      return;
    }

    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const selected = value.slice(start, end) || placeholder;
    const nextValue = value.slice(0, start) + before + selected + after + value.slice(end);
    onChange(nextValue);

    requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + before.length;
      const cursorEnd = cursorStart + selected.length;
      el.setSelectionRange(cursorStart, cursorEnd);
    });
  };

  const insertLinePrefix = (prefix: string, placeholder: string) => {
    const el = textareaRef.current;
    if (!el) {
      onChange(`${value}${value && !value.endsWith('\n') ? '\n' : ''}${prefix}${placeholder}`);
      return;
    }

    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const needsLeadingNewline = start > 0 && value[start - 1] !== '\n';
    const leading = needsLeadingNewline ? '\n' : '';
    const selected = value.slice(start, end) || placeholder;
    const inserted = `${leading}${prefix}${selected}`;
    const nextValue = value.slice(0, start) + inserted + value.slice(end);
    onChange(nextValue);

    requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + leading.length + prefix.length;
      el.setSelectionRange(cursorStart, cursorStart + selected.length);
    });
  };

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

  return (
    <div className="space-y-2.5 pt-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <Label htmlFor="ed-markdown" className="text-xs font-bold text-[#141413]">
            {isTextLesson
              ? 'Contenu complet de la leçon (sections, explications & blocs de code)'
              : 'Contenu écrit détaillé & blocs de code (optionnel)'}
          </Label>
          <p className="text-[11px] text-[#6E6B65]">
            Structure le cours avec des titres (<code className="font-mono">##</code>), listes,
            encadrés (<code className="font-mono">&gt;</code>) et plusieurs blocs de code (
            <code className="font-mono">```lang</code>).
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {!value.trim() && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onChange(LESSON_TEMPLATE)}
              className="h-8 px-2.5 rounded-lg border-[#D8D4CC] text-[11px] font-semibold text-[#141413] hover:border-[#FF5218] cursor-pointer gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#FF5218]" />
              <span>Modèle de leçon</span>
            </Button>
          )}
          <div className="inline-flex rounded-lg border border-[#E8E5DE] bg-[#FAF8F5] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('edit')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                viewMode === 'edit'
                  ? 'bg-white text-[#141413] shadow-xs'
                  : 'text-[#6E6B65] hover:text-[#141413]'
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
                  ? 'bg-white text-[#141413] shadow-xs'
                  : 'text-[#6E6B65] hover:text-[#141413]'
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
                  ? 'bg-white text-[#141413] shadow-xs'
                  : 'text-[#6E6B65] hover:text-[#141413]'
              }`}
            >
              <Columns2 className="w-3 h-3" />
              <span>Partagé</span>
            </button>
          </div>
        </div>
      </div>

      {/* Formatting Toolbar */}
      {viewMode !== 'preview' && (
        <div className="flex flex-wrap items-center gap-1.5 p-2 rounded-xl border border-[#E8E5DE] bg-[#FAF8F5]">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            title="Titre de section (H2)"
            onClick={() => insertLinePrefix('## ', 'Titre de section')}
            className="h-7 px-2 rounded-lg text-xs font-semibold text-[#141413] hover:bg-white cursor-pointer"
          >
            <Heading2 className="w-3.5 h-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            title="Sous-titre (H3)"
            onClick={() => insertLinePrefix('### ', 'Sous-section')}
            className="h-7 px-2 rounded-lg text-xs font-semibold text-[#141413] hover:bg-white cursor-pointer"
          >
            <Heading3 className="w-3.5 h-3.5" />
          </Button>

          <span className="w-px h-4 bg-[#E0DCD3] mx-0.5" />

          <Button
            type="button"
            variant="ghost"
            size="sm"
            title="Gras"
            onClick={() => applySnippet('**', '**', 'texte important')}
            className="h-7 px-2 rounded-lg text-xs font-semibold text-[#141413] hover:bg-white cursor-pointer"
          >
            <Bold className="w-3.5 h-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            title="Italique"
            onClick={() => applySnippet('*', '*', 'texte en italique')}
            className="h-7 px-2 rounded-lg text-xs font-semibold text-[#141413] hover:bg-white cursor-pointer"
          >
            <Italic className="w-3.5 h-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            title="Code en ligne"
            onClick={() => applySnippet('`', '`', 'maVariable')}
            className="h-7 px-2 rounded-lg text-xs font-semibold text-[#141413] hover:bg-white cursor-pointer"
          >
            <Code className="w-3.5 h-3.5" />
          </Button>

          <span className="w-px h-4 bg-[#E0DCD3] mx-0.5" />

          <Button
            type="button"
            variant="ghost"
            size="sm"
            title="Liste à puces"
            onClick={() => insertLinePrefix('- ', 'Élément de liste')}
            className="h-7 px-2 rounded-lg text-xs font-semibold text-[#141413] hover:bg-white cursor-pointer"
          >
            <List className="w-3.5 h-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            title="Liste numérotée"
            onClick={() => insertLinePrefix('1. ', 'Première étape')}
            className="h-7 px-2 rounded-lg text-xs font-semibold text-[#141413] hover:bg-white cursor-pointer"
          >
            <ListOrdered className="w-3.5 h-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            title="Encadré / Astuce"
            onClick={() => insertLinePrefix('> ', 'Astuce ou remarque clé pour les étudiants.')}
            className="h-7 px-2 rounded-lg text-xs font-semibold text-[#141413] hover:bg-white cursor-pointer"
          >
            <Quote className="w-3.5 h-3.5" />
          </Button>

          <span className="w-px h-4 bg-[#E0DCD3] mx-0.5" />

          <div className="flex items-center gap-1.5 ml-auto">
            <Select value={codeLang} onValueChange={(v) => v && setCodeLang(v)}>
              <SelectTrigger className="h-7 w-[112px] px-2 rounded-lg border-[#D8D4CC] bg-white text-[11px] font-mono">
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

      {viewMode !== 'preview' && stepBuilderOpen && (
        <div className="rounded-xl border border-[#FF5218]/35 bg-[#FFF8F5] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold text-[#141413]">
                Nouvelle étape de coding (Timeline du Lab)
              </p>
              <p className="text-[11px] text-[#6E6B65]">
                Ce bloc apparaît automatiquement comme étape cliquable dans le Lab étudiant.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStepBuilderOpen(false)}
              className="w-7 h-7 rounded-lg text-[#6E6B65] hover:bg-white inline-flex items-center justify-center cursor-pointer"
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
              className="h-9 px-3 rounded-lg border border-[#D8D4CC] bg-white text-xs text-[#141413] focus:outline-none focus:border-[#FF5218]"
            />
            <input
              type="text"
              value={stepNote}
              onChange={(e) => setStepNote(e.target.value)}
              placeholder="Consigne courte (optionnel)"
              className="h-9 px-3 rounded-lg border border-[#D8D4CC] bg-white text-xs text-[#141413] focus:outline-none focus:border-[#FF5218]"
            />
          </div>

          <Textarea
            rows={4}
            value={stepCode}
            onChange={(e) => setStepCode(e.target.value)}
            placeholder={`Code ${codeLang} de cette étape...`}
            className="w-full p-2.5 rounded-lg border-[#D8D4CC] bg-white text-xs font-mono text-[#141413]"
          />

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono text-[#6E6B65]">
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
        {viewMode !== 'preview' && (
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
            className="w-full p-3.5 rounded-xl border-[#D8D4CC] bg-white text-sm text-[#141413] font-mono leading-relaxed min-h-[220px]"
          />
        )}

        {viewMode !== 'edit' && (
          <div className="rounded-xl border border-[#E8E5DE] bg-[#FAF8F5] p-4 sm:p-5 min-h-[220px] max-h-[480px] overflow-y-auto">
            {value.trim() ? (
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
    </div>
  );
}
