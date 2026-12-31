'use client';

import { GitBranch, Layers, Table2, Trash2, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { LiveWhiteboardItem } from '@/lib/live/visual-tools';
import { SafeMermaidDiagram } from './SafeMermaidDiagram';

export interface LiveWhiteboardDrawerProps {
  open: boolean;
  items: LiveWhiteboardItem[];
  activeItemId: string | null;
  onSelectItem: (id: string) => void;
  onClose: () => void;
  onClear?: () => void;
}

/**
 * Non-destructive "Tableau blanc" slide-over drawer (right side on desktop,
 * bottom sheet on mobile) that displays Mermaid diagrams and structured tables
 * generated live by the Coach Vocal without overwriting the lesson content.
 */
export function LiveWhiteboardDrawer({
  open,
  items,
  activeItemId,
  onSelectItem,
  onClose,
  onClear,
}: LiveWhiteboardDrawerProps) {
  if (!open) return null;

  const activeItem =
    items.find((item) => item.id === activeItemId) ?? items[0] ?? null;

  return (
    <div
      data-live-coach-panel="true"
      role="complementary"
      aria-label="Tableau blanc du Coach Vocal Live"
      className="fixed inset-x-0 bottom-0 z-40 max-h-[78vh] rounded-t-3xl border-t border-border bg-card text-card-foreground shadow-2xl flex flex-col lg:inset-x-auto lg:right-4 lg:top-20 lg:bottom-4 lg:w-[440px] lg:max-h-none lg:rounded-2xl lg:border"
    >
      {/* Mobile drag handle */}
      <div className="lg:hidden flex justify-center pt-2.5 pb-1">
        <span className="w-10 h-1 rounded-full bg-border" aria-hidden="true" />
      </div>

      {/* Header */}
      <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-[#FFEFE8] text-[#FF5218] flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-extrabold text-foreground truncate">
              Tableau blanc Live
            </h2>
            <p className="text-[10px] text-muted-foreground">
              Schémas et tableaux synchronisés à la voix
            </p>
          </div>
          {items.length > 0 && (
            <Badge
              variant="secondary"
              className="text-[10px] font-mono tabular-nums px-1.5 py-0.5"
            >
              {items.length}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {items.length > 0 && onClear && (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              onClick={onClear}
              title="Effacer le Tableau blanc"
              aria-label="Effacer le Tableau blanc"
              className="w-8 h-8 rounded-lg text-muted-foreground hover:text-destructive cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          )}
          <Button
            type="button"
            size="icon"
            variant="ghost"
            onClick={onClose}
            title="Fermer le Tableau blanc"
            aria-label="Fermer le Tableau blanc"
            className="w-8 h-8 rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* History tabs if multiple visuals were pushed */}
      {items.length > 1 && (
        <div className="px-4 py-2 border-b border-border flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          {items.map((item) => {
            const isSelected = activeItem?.id === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectItem(item.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#141413] text-white'
                    : 'bg-muted text-muted-foreground hover:text-foreground'
                }`}
              >
                {item.kind === 'diagram' ? (
                  <GitBranch className="w-3 h-3 text-[#FF5218]" />
                ) : (
                  <Table2 className="w-3 h-3 text-[#FF5218]" />
                )}
                <span className="max-w-[140px] truncate">{item.title}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {!activeItem ? (
          <div className="rounded-2xl border border-dashed border-border bg-muted/40 p-6 text-center space-y-2">
            <Layers className="w-6 h-6 text-muted-foreground mx-auto" />
            <p className="text-xs font-bold text-foreground">
              Le Tableau blanc est prêt
            </p>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              Demande au Coach Vocal un schéma (ex. « dessine le flux d’un if/else ») ou un tableau comparatif (ex. « compare let et const »).
            </p>
          </div>
        ) : activeItem.kind === 'diagram' ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Badge className="bg-[#FF5218]/15 text-[#FF5218] border border-[#FF5218]/30 text-[10px] font-bold">
                <GitBranch className="w-3 h-3 mr-1" />
                Diagramme
              </Badge>
              <h3 className="text-sm font-extrabold text-foreground truncate">
                {activeItem.title}
              </h3>
            </div>
            <SafeMermaidDiagram
              code={activeItem.mermaidCode}
              title={activeItem.title}
            />
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Badge className="bg-[#FF5218]/15 text-[#FF5218] border border-[#FF5218]/30 text-[10px] font-bold">
                <Table2 className="w-3 h-3 mr-1" />
                Tableau
              </Badge>
              <h3 className="text-sm font-extrabold text-foreground truncate">
                {activeItem.title}
              </h3>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-border bg-white">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#141413] text-white">
                    {activeItem.headers.map((header, hIdx) => (
                      <th
                        key={hIdx}
                        className="px-3.5 py-2.5 font-bold text-[11px] tracking-wide whitespace-nowrap"
                      >
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {activeItem.rows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className={rIdx % 2 === 1 ? 'bg-background/70' : 'bg-white'}
                    >
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className="px-3.5 py-2.5 text-foreground align-top leading-relaxed"
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
