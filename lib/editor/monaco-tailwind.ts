'use client';

import type * as MonacoNS from 'monaco-editor';

interface TailwindSuggestion {
  label: string;
  detail: string;
}

const TAILWIND_UTILITIES: TailwindSuggestion[] = [
  // Layout & Display
  { label: 'flex', detail: 'display: flex' },
  { label: 'inline-flex', detail: 'display: inline-flex' },
  { label: 'grid', detail: 'display: grid' },
  { label: 'block', detail: 'display: block' },
  { label: 'inline-block', detail: 'display: inline-block' },
  { label: 'hidden', detail: 'display: none' },
  { label: 'relative', detail: 'position: relative' },
  { label: 'absolute', detail: 'position: absolute' },
  { label: 'fixed', detail: 'position: fixed' },
  { label: 'sticky', detail: 'position: sticky' },
  { label: 'overflow-hidden', detail: 'overflow: hidden' },
  { label: 'overflow-auto', detail: 'overflow: auto' },

  // Flexbox & Grid
  { label: 'flex-col', detail: 'flex-direction: column' },
  { label: 'flex-row', detail: 'flex-direction: row' },
  { label: 'flex-wrap', detail: 'flex-wrap: wrap' },
  { label: 'flex-1', detail: 'flex: 1 1 0%' },
  { label: 'shrink-0', detail: 'flex-shrink: 0' },
  { label: 'items-center', detail: 'align-items: center' },
  { label: 'items-start', detail: 'align-items: flex-start' },
  { label: 'items-end', detail: 'align-items: flex-end' },
  { label: 'justify-center', detail: 'justify-content: center' },
  { label: 'justify-between', detail: 'justify-content: space-between' },
  { label: 'justify-end', detail: 'justify-content: flex-end' },
  { label: 'grid-cols-1', detail: 'grid-template-columns: repeat(1, minmax(0, 1fr))' },
  { label: 'grid-cols-2', detail: 'grid-template-columns: repeat(2, minmax(0, 1fr))' },
  { label: 'grid-cols-3', detail: 'grid-template-columns: repeat(3, minmax(0, 1fr))' },
  { label: 'grid-cols-4', detail: 'grid-template-columns: repeat(4, minmax(0, 1fr))' },
  { label: 'gap-1', detail: 'gap: 0.25rem' },
  { label: 'gap-2', detail: 'gap: 0.5rem' },
  { label: 'gap-3', detail: 'gap: 0.75rem' },
  { label: 'gap-4', detail: 'gap: 1rem' },
  { label: 'gap-6', detail: 'gap: 1.5rem' },
  { label: 'gap-8', detail: 'gap: 2rem' },
  { label: 'space-y-2', detail: 'margin-top: 0.5rem entre enfants' },
  { label: 'space-y-3', detail: 'margin-top: 0.75rem entre enfants' },
  { label: 'space-y-4', detail: 'margin-top: 1rem entre enfants' },
  { label: 'space-y-6', detail: 'margin-top: 1.5rem entre enfants' },

  // Spacing
  { label: 'p-2', detail: 'padding: 0.5rem' },
  { label: 'p-3', detail: 'padding: 0.75rem' },
  { label: 'p-4', detail: 'padding: 1rem' },
  { label: 'p-5', detail: 'padding: 1.25rem' },
  { label: 'p-6', detail: 'padding: 1.5rem' },
  { label: 'p-8', detail: 'padding: 2rem' },
  { label: 'px-3', detail: 'padding-left/right: 0.75rem' },
  { label: 'px-4', detail: 'padding-left/right: 1rem' },
  { label: 'px-6', detail: 'padding-left/right: 1.5rem' },
  { label: 'py-1.5', detail: 'padding-top/bottom: 0.375rem' },
  { label: 'py-2', detail: 'padding-top/bottom: 0.5rem' },
  { label: 'py-3', detail: 'padding-top/bottom: 0.75rem' },
  { label: 'py-4', detail: 'padding-top/bottom: 1rem' },
  { label: 'm-0', detail: 'margin: 0px' },
  { label: 'mx-auto', detail: 'margin-left/right: auto' },
  { label: 'mt-2', detail: 'margin-top: 0.5rem' },
  { label: 'mt-4', detail: 'margin-top: 1rem' },
  { label: 'mb-2', detail: 'margin-bottom: 0.5rem' },
  { label: 'mb-4', detail: 'margin-bottom: 1rem' },

  // Sizing
  { label: 'w-full', detail: 'width: 100%' },
  { label: 'w-fit', detail: 'width: fit-content' },
  { label: 'h-full', detail: 'height: 100%' },
  { label: 'h-10', detail: 'height: 2.5rem' },
  { label: 'min-h-screen', detail: 'min-height: 100vh' },
  { label: 'max-w-sm', detail: 'max-width: 24rem' },
  { label: 'max-w-md', detail: 'max-width: 28rem' },
  { label: 'max-w-lg', detail: 'max-width: 32rem' },
  { label: 'max-w-xl', detail: 'max-width: 36rem' },
  { label: 'max-w-4xl', detail: 'max-width: 56rem' },

  // Typography
  { label: 'text-xs', detail: 'font-size: 0.75rem' },
  { label: 'text-sm', detail: 'font-size: 0.875rem' },
  { label: 'text-base', detail: 'font-size: 1rem' },
  { label: 'text-lg', detail: 'font-size: 1.125rem' },
  { label: 'text-xl', detail: 'font-size: 1.25rem' },
  { label: 'text-2xl', detail: 'font-size: 1.5rem' },
  { label: 'text-3xl', detail: 'font-size: 1.875rem' },
  { label: 'font-medium', detail: 'font-weight: 500' },
  { label: 'font-semibold', detail: 'font-weight: 600' },
  { label: 'font-bold', detail: 'font-weight: 700' },
  { label: 'font-extrabold', detail: 'font-weight: 800' },
  { label: 'font-mono', detail: 'font-family: monospace' },
  { label: 'text-center', detail: 'text-align: center' },
  { label: 'text-left', detail: 'text-align: left' },
  { label: 'leading-relaxed', detail: 'line-height: 1.625' },
  { label: 'tracking-tight', detail: 'letter-spacing: -0.025em' },
  { label: 'uppercase', detail: 'text-transform: uppercase' },
  { label: 'truncate', detail: 'overflow: hidden; text-overflow: ellipsis' },

  // Colors (Text, Background, Border)
  { label: 'bg-white', detail: 'background-color: #ffffff' },
  { label: 'bg-black', detail: 'background-color: #000000' },
  { label: 'bg-stone-50', detail: 'background-color: #fafaf9' },
  { label: 'bg-stone-100', detail: 'background-color: #f5f5f4' },
  { label: 'bg-stone-900', detail: 'background-color: #1c1917' },
  { label: 'bg-slate-900', detail: 'background-color: #0f172a' },
  { label: 'bg-orange-500', detail: 'background-color: #f97316' },
  { label: 'bg-orange-600', detail: 'background-color: #ea580c' },
  { label: 'bg-blue-600', detail: 'background-color: #2563eb' },
  { label: 'bg-emerald-500', detail: 'background-color: #10b981' },
  { label: 'bg-red-500', detail: 'background-color: #ef4444' },
  { label: 'text-white', detail: 'color: #ffffff' },
  { label: 'text-stone-600', detail: 'color: #57534e' },
  { label: 'text-stone-900', detail: 'color: #1c1917' },
  { label: 'text-slate-600', detail: 'color: #475569' },
  { label: 'text-slate-900', detail: 'color: #0f172a' },
  { label: 'text-orange-600', detail: 'color: #ea580c' },
  { label: 'text-blue-600', detail: 'color: #2563eb' },
  { label: 'text-emerald-600', detail: 'color: #059669' },

  // Borders, Radius, Shadows & Effects
  { label: 'border', detail: 'border-width: 1px' },
  { label: 'border-stone-200', detail: 'border-color: #e7e5e4' },
  { label: 'border-slate-200', detail: 'border-color: #e2e8f0' },
  { label: 'rounded-lg', detail: 'border-radius: 0.5rem' },
  { label: 'rounded-xl', detail: 'border-radius: 0.75rem' },
  { label: 'rounded-2xl', detail: 'border-radius: 1rem' },
  { label: 'rounded-full', detail: 'border-radius: 9999px' },
  { label: 'shadow-sm', detail: 'box-shadow: small' },
  { label: 'shadow-md', detail: 'box-shadow: medium' },
  { label: 'shadow-lg', detail: 'box-shadow: large' },
  { label: 'transition', detail: 'transition-property: color, bg, border...' },
  { label: 'duration-200', detail: 'transition-duration: 200ms' },
  { label: 'cursor-pointer', detail: 'cursor: pointer' },

  // Interactive & Responsive Prefixes
  { label: 'hover:bg-orange-700', detail: 'bg-orange-700 au survol' },
  { label: 'hover:bg-stone-100', detail: 'bg-stone-100 au survol' },
  { label: 'hover:opacity-90', detail: 'opacity: 0.9 au survol' },
  { label: 'focus:outline-none', detail: 'outline: none au focus' },
  { label: 'focus:ring-2', detail: 'box-shadow ring au focus' },
  { label: 'sm:flex-row', detail: 'flex-direction: row (>= 640px)' },
  { label: 'md:grid-cols-2', detail: '2 colonnes (>= 768px)' },
  { label: 'lg:grid-cols-3', detail: '3 colonnes (>= 1024px)' },
];

const registeredMonacos = new WeakSet<typeof MonacoNS>();

export function registerTailwindIntelliSense(monaco: typeof MonacoNS): void {
  if (registeredMonacos.has(monaco)) return;
  registeredMonacos.add(monaco);

  const targetLanguages = ['html', 'javascript', 'typescript'];

  for (const lang of targetLanguages) {
    monaco.languages.registerCompletionItemProvider(lang, {
      triggerCharacters: ['"', "'", ' ', ':', '-', '/'],
      provideCompletionItems(model, position) {
        const lineUntilCursor = model.getValueInRange({
          startLineNumber: position.lineNumber,
          startColumn: 1,
          endLineNumber: position.lineNumber,
          endColumn: position.column,
        });

        // Only suggest Tailwind classes inside class="..." or className="..."
        const inClassAttr = /\bclass(?:Name)?\s*=\s*(?:"[^"]*|'[^']*|`[^`]*)$/.test(
          lineUntilCursor
        );
        if (!inClassAttr) {
          return { suggestions: [] };
        }

        const wordMatch = lineUntilCursor.match(/([a-zA-Z0-9:/_-]+)$/);
        const startColumn = wordMatch
          ? position.column - wordMatch[1].length
          : position.column;

        const range: MonacoNS.IRange = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn,
          endColumn: position.column,
        };

        return {
          suggestions: TAILWIND_UTILITIES.map((item) => ({
            label: item.label,
            kind: monaco.languages.CompletionItemKind.Property,
            detail: `Tailwind CSS · ${item.detail}`,
            insertText: item.label,
            range,
          })),
        };
      },
    });
  }
}
