'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { Sparkles, X } from 'lucide-react';
import { AiIllustratorOverlay } from '@/components/live-coach/AiIllustratorOverlay';
import { LiveIllustratorDock } from '@/components/live-coach/LiveIllustratorDock';
import {
  clearIllustratorCards,
  dispatchIllustratorToolDirect,
  syncIllustratorRoute,
  useIllustratorBus,
} from '@/lib/live/illustrator-bus';

function pickFirstVisibleAnchor(): { anchorId: string; excerpt: string } | null {
  if (typeof document === 'undefined') return null;
  const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-anchor-id]'));
  if (nodes.length === 0) return null;

  const visible =
    nodes.find((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.bottom > 80 && r.top < window.innerHeight - 100;
    }) ?? nodes[0];

  const anchorId = visible.getAttribute('data-anchor-id') ?? '';
  if (!anchorId) return null;

  const rawText = (visible.innerText || visible.textContent || '')
    .replace(/\s+/g, ' ')
    .trim();
  const words = rawText.split(' ').filter((w) => w.length >= 2);
  const excerpt = words.slice(0, 5).join(' ').slice(0, 60);

  return { anchorId, excerpt };
}

function IllustratorDemoToolbar({ onClose }: { onClose: () => void }) {
  const { syncTelemetry } = useIllustratorBus();

  const triggerPointAt = useCallback(() => {
    const target = pickFirstVisibleAnchor();
    if (!target) return;
    dispatchIllustratorToolDirect('point_at', {
      anchorId: target.anchorId,
      excerpt: target.excerpt || undefined,
      label: 'Démo · Regarde ici',
      tone: 'info',
    });
  }, []);

  const triggerFrame = useCallback(() => {
    const target = pickFirstVisibleAnchor();
    if (!target) return;
    dispatchIllustratorToolDirect('frame_block', {
      anchorId: target.anchorId,
      label: 'Démo · Bloc encadré',
    });
  }, []);

  const triggerUnderline = useCallback(() => {
    const target = pickFirstVisibleAnchor();
    if (!target || !target.excerpt) return;
    dispatchIllustratorToolDirect('underline_excerpt', {
      anchorId: target.anchorId,
      excerpt: target.excerpt,
      label: 'Démo · Notion clé',
    });
  }, []);

  const triggerCodeLines = useCallback(() => {
    dispatchIllustratorToolDirect('highlight_code_lines', {
      startLine: 2,
      endLine: 4,
      label: 'Démo · Zone de code ciblée',
      severity: 'warning',
    });
  }, []);

  const triggerStepTrace = useCallback(() => {
    dispatchIllustratorToolDirect('open_sketch_card', {
      kind: 'step_trace',
      title: 'Trace pas-à-pas : .push() vs [...items]',
      subtitle: 'Pourquoi React compare par référence mémoire',
      steps: [
        {
          label: 'État initial',
          variables: [
            { name: 'items', value: '[10, 20]' },
            { name: 'ref', value: '#A1' },
          ],
          note: 'React mémorise la référence #A1.',
        },
        {
          label: 'items.push(30)',
          variables: [
            { name: 'items', value: '[10, 20, 30]' },
            { name: 'ref', value: '#A1 (inchangée)' },
          ],
          output: 'Aucun re-rendu React !',
          note: 'Object.is(#A1, #A1) === true.',
        },
        {
          label: '[...items, 30]',
          variables: [
            { name: 'next', value: '[10, 20, 30]' },
            { name: 'ref', value: '#B2 (nouvelle)' },
          ],
          output: 'Re-rendu déclenché : 3 articles',
          note: 'Nouvelle référence → UI mise à jour.',
        },
      ],
    });
  }, []);

  const triggerSketchFlow = useCallback(() => {
    dispatchIllustratorToolDirect('open_sketch_card', {
      kind: 'sketch_flow',
      title: 'Flux immuable React',
      subtitle: 'De la copie spread au re-rendu du DOM',
      nodes: [
        { id: 'n1', label: 'État actuel', detail: '[10, 20] · #A1', tone: 'default' },
        { id: 'n2', label: 'Copie Spread', detail: '[...items, 30] · #B2', tone: 'accent' },
        { id: 'n3', label: 'Re-rendu UI', detail: '#A1 != #B2', tone: 'success' },
      ],
      edges: [
        { from: 'n1', to: 'n2', label: 'copie' },
        { from: 'n2', to: 'n3', label: 'setState' },
      ],
    });
  }, []);

  const triggerCodeSpotlight = useCallback(() => {
    dispatchIllustratorToolDirect('open_sketch_card', {
      kind: 'code_spotlight',
      title: 'Exemple propre à adapter',
      subtitle: 'Sans muter le tableau d’origine',
      language: 'tsx',
      code: "const [tags, setTags] = useState(['JS']);\nfunction addTag(tag: string) {\n  setTags((prev) => [...prev, tag]);\n}",
      highlights: [
        { line: 3, note: 'Nouvelle copie propre', tone: 'accent' },
      ],
    });
  }, []);

  const triggerClear = useCallback(() => {
    dispatchIllustratorToolDirect('clear_in_situ', {});
    clearIllustratorCards();
  }, []);

  return (
    <div
      data-illustrator-demo-bar="true"
      className="fixed top-16 right-3 z-50 max-w-[min(92vw,340px)] rounded-xl border border-[#FF5218]/50 bg-card/95 backdrop-blur-md shadow-xl p-2.5 space-y-2 text-card-foreground"
      role="region"
      aria-label="Barre de test Démo Illustrateur"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-[#FF5218]">
          <Sparkles className="w-3.5 h-3.5" />
          Démo Illustrateur (0 quota)
        </span>
        <button
          type="button"
          onClick={onClose}
          className="w-6 h-6 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted inline-flex items-center justify-center cursor-pointer"
          aria-label="Fermer la barre de démo"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          onClick={triggerPointAt}
          className="px-2 py-1 rounded-md border border-border bg-background hover:border-[#FF5218] text-[10.5px] font-semibold cursor-pointer"
        >
          0. Pointer
        </button>
        <button
          type="button"
          onClick={triggerFrame}
          className="px-2 py-1 rounded-md border border-border bg-background hover:border-[#FF5218] text-[10.5px] font-semibold cursor-pointer"
        >
          1. Encadrer
        </button>
        <button
          type="button"
          onClick={triggerUnderline}
          className="px-2 py-1 rounded-md border border-border bg-background hover:border-[#FF5218] text-[10.5px] font-semibold cursor-pointer"
        >
          2. Souligner
        </button>
        <button
          type="button"
          onClick={triggerCodeLines}
          className="px-2 py-1 rounded-md border border-border bg-background hover:border-[#FF5218] text-[10.5px] font-semibold cursor-pointer"
        >
          3. Lignes code
        </button>
        <button
          type="button"
          onClick={triggerStepTrace}
          className="px-2 py-1 rounded-md border border-border bg-background hover:border-[#FF5218] text-[10.5px] font-semibold cursor-pointer"
        >
          4. Trace
        </button>
        <button
          type="button"
          onClick={triggerSketchFlow}
          className="px-2 py-1 rounded-md border border-border bg-background hover:border-[#FF5218] text-[10.5px] font-semibold cursor-pointer"
        >
          5. Flux
        </button>
        <button
          type="button"
          onClick={triggerCodeSpotlight}
          className="px-2 py-1 rounded-md border border-border bg-background hover:border-[#FF5218] text-[10.5px] font-semibold cursor-pointer"
        >
          6. Spotlight
        </button>
        <button
          type="button"
          onClick={triggerClear}
          className="px-2 py-1 rounded-md border border-border bg-muted text-muted-foreground hover:text-foreground text-[10.5px] font-semibold cursor-pointer"
        >
          Effacer
        </button>
      </div>
      <div
        data-illustrator-telemetry-hud="true"
        className="rounded-lg border border-border/80 bg-muted/60 px-2 py-1.5 font-mono text-[10px] leading-tight text-muted-foreground grid grid-cols-2 gap-x-2 gap-y-0.5 tabular-nums"
      >
        <span>Queue: {syncTelemetry.queueDepthMs}ms</span>
        <span>OutLat: {syncTelemetry.outputLatencyMs}ms</span>
        <span>
          ΔTrig:{' '}
          {syncTelemetry.lastTriggerDeltaMs === null
            ? '—'
            : `${syncTelemetry.lastTriggerDeltaMs >= 0 ? '+' : ''}${syncTelemetry.lastTriggerDeltaMs}ms`}
        </span>
        <span>Pend: {syncTelemetry.pendingCount}</span>
        <span>Underrun: {syncTelemetry.underrunShiftMs}ms</span>
        <span>Ep: #{syncTelemetry.turnEpoch}</span>
        <span className="col-span-2 truncate">
          Target: {syncTelemetry.lastTargetStatus ?? '—'}
        </span>
      </div>
    </div>
  );
}

function subscribeDemoParam(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('popstate', callback);
  return () => window.removeEventListener('popstate', callback);
}

function getDemoParamSnapshot(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('illustrator-demo') === '1';
}

function getDemoParamServerSnapshot(): boolean {
  return false;
}

export function LiveIllustratorRoot() {
  const pathname = usePathname();
  const demoParamEnabled = useSyncExternalStore(
    subscribeDemoParam,
    getDemoParamSnapshot,
    getDemoParamServerSnapshot
  );
  const [demoDismissed, setDemoDismissed] = useState(false);

  useEffect(() => {
    syncIllustratorRoute(pathname || '/');
  }, [pathname]);

  const showDemo = demoParamEnabled && !demoDismissed;

  return (
    <>
      <AiIllustratorOverlay />
      <LiveIllustratorDock />
      {showDemo && <IllustratorDemoToolbar onClose={() => setDemoDismissed(true)} />}
    </>
  );
}
