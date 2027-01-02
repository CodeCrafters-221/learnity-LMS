'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Code2,
  Download,
  Hand,
  MapPin,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  PhoneOff,
  Pin,
  PinOff,
  Trash2,
  VolumeX,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  IllustratorSketchCard,
  getSketchCardKindMeta,
  getSketchCardStepCount,
} from '@/components/live-coach/IllustratorSketchCards';
import {
  clearIllustratorCards,
  setActiveCardIndex,
  setActiveStepIndex,
  setDockReservedBottomPx,
  setDockState,
  toggleDockPinned,
  triggerLiveEndSession,
  triggerLiveShareCode,
  triggerLiveStartPttHold,
  triggerLiveStopPttHold,
  triggerLiveToggleMic,
  triggerLiveUnlockAudio,
  triggerScrollToActiveFocus,
  useIllustratorBus,
  type IllustratorCardRecord,
} from '@/lib/live/illustrator-bus';

function formatTimer(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getPhaseLabel(
  active: boolean,
  phase: string,
  pttMode: boolean,
  pttHolding: boolean,
  mediaError: string | null,
  cardCount: number
): string {
  if (!active) {
    return cardCount > 1 ? `${cardCount} fiches sauvegardées` : '1 fiche sauvegardée';
  }
  if (mediaError) return 'Erreur micro';
  if (pttMode && pttHolding) return 'Parlez…';
  switch (phase) {
    case 'speaking':
      return 'Coach parle…';
    case 'thinking':
      return 'Réflexion…';
    case 'connecting':
      return 'Connexion…';
    case 'error':
      return 'Déconnecté';
    case 'listening':
      return pttMode ? 'PTT prêt' : 'À l’écoute';
    default:
      return 'Vocal actif';
  }
}

/**
 * Sanitizes text for jsPDF standard WinAnsi (Helvetica/Courier) fonts:
 * keeps French accented Latin-1 characters while converting typographic
 * punctuation, arrows, math operators, and stripping unsupported emojis.
 */
function toPdfSafeText(input: string): string {
  return input
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u00AB\u00BB]/g, '"')
    .replace(/[\u2013\u2014\u2015]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00B7/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u2194/g, '<->')
    .replace(/\u2260/g, '!=')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/\u0153/g, 'oe')
    .replace(/\u0152/g, 'OE')
    .replace(/\u20AC/g, 'EUR')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x0A\x20-\x7E\xA1-\xFF]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

async function exportCardsToPdf(cards: IllustratorCardRecord[]): Promise<void> {
  if (cards.length === 0) return;
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const margin = 44;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const maxWidth = pageWidth - margin * 2;
  let y = 52;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      y = 52;
    }
  };

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(20, 20, 19);
  doc.text(toPdfSafeText("Carnet de l'Illustrateur - Learnity LMS"), margin, y);
  y += 20;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(102, 98, 91);
  doc.text(
    toPdfSafeText(
      `Exporte le ${new Date().toLocaleDateString('fr-FR')} - ${cards.length} fiche(s)`
    ),
    margin,
    y
  );
  y += 24;

  for (let i = 0; i < cards.length; i += 1) {
    const { card } = cards[i];
    ensureSpace(80);

    doc.setDrawColor(223, 218, 206);
    doc.line(margin, y - 6, pageWidth - margin, y - 6);
    y += 10;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(255, 82, 24);
    const titleLines = doc.splitTextToSize(
      toPdfSafeText(`Fiche ${i + 1} - ${card.title}`),
      maxWidth
    ) as string[];
    doc.text(titleLines, margin, y);
    y += titleLines.length * 15 + 2;

    if (card.subtitle) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9.5);
      doc.setTextColor(102, 98, 91);
      const subLines = doc.splitTextToSize(
        toPdfSafeText(card.subtitle),
        maxWidth
      ) as string[];
      doc.text(subLines, margin, y);
      y += subLines.length * 13 + 4;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(20, 20, 19);

    if (card.kind === 'step_trace') {
      card.steps.forEach((step, idx) => {
        ensureSpace(36);
        const vars = step.variables?.map((v) => `${v.name}=${v.value}`).join(', ');
        const line = toPdfSafeText(
          `${idx + 1}. ${step.label}${vars ? `  [${vars}]` : ''}`
        );
        const wrapped = doc.splitTextToSize(line, maxWidth) as string[];
        doc.text(wrapped, margin + 6, y);
        y += wrapped.length * 13 + 2;
        if (step.output) {
          const outWrapped = doc.splitTextToSize(
            toPdfSafeText(`Sortie : ${step.output}`),
            maxWidth - 14
          ) as string[];
          doc.text(outWrapped, margin + 14, y);
          y += outWrapped.length * 12 + 2;
        }
        if (step.note) {
          const noteWrapped = doc.splitTextToSize(
            toPdfSafeText(`Note : ${step.note}`),
            maxWidth - 14
          ) as string[];
          doc.text(noteWrapped, margin + 14, y);
          y += noteWrapped.length * 12 + 2;
        }
      });
    } else if (card.kind === 'sketch_flow') {
      const labelById = new Map(card.nodes.map((n) => [n.id, n.label]));
      card.nodes.forEach((node, idx) => {
        ensureSpace(24);
        const line = toPdfSafeText(
          `${idx + 1}. ${node.label}${node.detail ? ` - ${node.detail}` : ''}`
        );
        const wrapped = doc.splitTextToSize(line, maxWidth) as string[];
        doc.text(wrapped, margin + 6, y);
        y += wrapped.length * 13 + 2;
      });
      if (card.edges.length > 0) {
        ensureSpace(24);
        y += 4;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(102, 98, 91);
        doc.text('Relations :', margin + 6, y);
        y += 13;
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(20, 20, 19);
        card.edges.forEach((edge) => {
          ensureSpace(18);
          const fromLabel = labelById.get(edge.from) ?? edge.from;
          const toLabel = labelById.get(edge.to) ?? edge.to;
          const edgeLine = toPdfSafeText(
            `- ${fromLabel} -> ${toLabel}${edge.label ? ` (${edge.label})` : ''}`
          );
          const wrapped = doc.splitTextToSize(edgeLine, maxWidth - 14) as string[];
          doc.text(wrapped, margin + 14, y);
          y += wrapped.length * 12.5 + 2;
        });
      }
    } else if (card.kind === 'code_spotlight') {
      ensureSpace(40);
      doc.setFont('courier', 'normal');
      doc.setFontSize(9);
      const codeLines = card.code.split('\n');
      codeLines.forEach((codeLine, idx) => {
        ensureSpace(14);
        const hl = card.highlights.find((h) => h.line === idx + 1);
        const suffix = hl?.note ? `   // ${hl.note}` : '';
        const wrapped = doc.splitTextToSize(
          toPdfSafeText(`${String(idx + 1).padStart(2, ' ')} | ${codeLine}${suffix}`),
          maxWidth
        ) as string[];
        doc.text(wrapped, margin + 6, y);
        y += wrapped.length * 11.5;
      });
      doc.setFont('helvetica', 'normal');
    }

    y += 14;
  }

  doc.save(`carnet-illustrateur-learnity-${Date.now()}.pdf`);
}

function preventFocusSteal(e: React.MouseEvent): void {
  e.preventDefault();
}

const WAVE_BAR_CONFIG = [
  { baseHeight: 10, delay: 0 },
  { baseHeight: 14, delay: 0.14 },
  { baseHeight: 9, delay: 0.28 },
  { baseHeight: 12, delay: 0.09 },
];

function MiniVoiceWave({
  active,
  speaking,
  listening,
  error,
  reducedMotion,
}: {
  active: boolean;
  speaking: boolean;
  listening: boolean;
  error: boolean;
  reducedMotion: boolean;
}) {
  const animated = active && (speaking || listening) && !error && !reducedMotion;
  const barColor = !active
    ? 'bg-[#FF5218]/65'
    : error
      ? 'bg-red-500'
      : speaking
        ? 'bg-[#FF5218]'
        : listening
          ? 'bg-emerald-400'
          : 'bg-amber-400';

  return (
    <div
      className="flex items-center gap-[2px] h-5 px-1.5 rounded-full bg-[#FF5218]/12 shrink-0"
      aria-hidden="true"
    >
      {WAVE_BAR_CONFIG.map((bar, idx) => (
        <motion.span
          key={idx}
          className={`w-[2px] rounded-full ${barColor}`}
          style={{ height: `${bar.baseHeight}px`, transformOrigin: 'center' }}
          animate={
            animated
              ? {
                  scaleY: speaking ? [0.35, 1, 0.45, 0.9, 0.35] : [0.4, 0.72, 0.4],
                }
              : { scaleY: 0.55 }
          }
          transition={
            animated
              ? {
                  duration: speaking ? 0.85 : 1.4,
                  repeat: Infinity,
                  ease: 'easeInOut',
                  delay: bar.delay,
                }
              : { duration: 0.2 }
          }
        />
      ))}
    </div>
  );
}

export function LiveIllustratorDock() {
  const bus = useIllustratorBus();
  const prefersReducedMotion = Boolean(useReducedMotion());
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pttHolding, setPttHolding] = useState(false);
  const [hasBottomNav, setHasBottomNav] = useState(false);

  const hasContent = bus.active || bus.cards.length > 0;
  // P1-5: Avoid duplicate voice pill when inline LiveSessionPanel is visible & no cards exist
  const hiddenByInlinePanel =
    bus.inlinePanelVisible && bus.dockState === 0 && bus.cards.length === 0;
  const visible = hasContent && !hiddenByInlinePanel;

  const activeRecord =
    bus.cards.length > 0
      ? bus.cards[Math.max(0, Math.min(bus.cards.length - 1, bus.activeCardIndex))]
      : null;

  // Detect LearnerShell mobile bottom nav so we only lift above it when present
  useEffect(() => {
    const checkBottomNav = () => {
      if (typeof document === 'undefined') return;
      setHasBottomNav(Boolean(document.querySelector('[data-learner-bottom-nav]')));
    };
    checkBottomNav();
    const timer = window.setTimeout(checkBottomNav, 350);
    return () => window.clearTimeout(timer);
  }, [bus.routeKey, visible]);

  const isPttHolding = bus.active && bus.pttMode && pttHolding;

  // Report reserved bottom height so site-vision & AiIllustratorOverlay avoid collisions
  useEffect(() => {
    if (!visible) {
      setDockReservedBottomPx(0);
      return;
    }

    const updateHeight = () => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const reserved = Math.max(0, Math.round(window.innerHeight - rect.top + 8));
      setDockReservedBottomPx(reserved);
    };

    updateHeight();

    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') {
      return () => setDockReservedBottomPx(0);
    }

    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);
    window.addEventListener('resize', updateHeight);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateHeight);
      setDockReservedBottomPx(0);
    };
  }, [visible, bus.dockState, bus.cards.length]);

  // Escape collapses the notebook to State 0 without ever touching Spacebar (PTT) or Monaco
  useEffect(() => {
    if (!visible || bus.dockState === 0) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          Boolean(target.closest('.monaco-editor')))
      ) {
        return;
      }
      setDockState(0);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible, bus.dockState]);

  const handlePttPressStart = useCallback(() => {
    if (!bus.active || !bus.pttMode) return;
    setPttHolding(true);
    triggerLiveStartPttHold();
  }, [bus.active, bus.pttMode]);

  const handlePttPressEnd = useCallback(() => {
    setPttHolding((wasHolding) => {
      if (wasHolding) {
        triggerLiveStopPttHold();
      }
      return false;
    });
  }, []);

  const handleExportPdf = useCallback(async () => {
    if (exportingPdf || bus.cards.length === 0) return;
    setExportingPdf(true);
    try {
      await exportCardsToPdf(bus.cards);
      toast.success('Carnet exporté en PDF.');
    } catch {
      toast.error('Impossible d’exporter le carnet en PDF.');
    } finally {
      setExportingPdf(false);
    }
  }, [bus.cards, exportingPdf]);

  if (!visible) return null;

  const isExpanded = bus.dockState === 1 || bus.dockState === 2;
  const isFocus = bus.dockState === 2;
  const phaseLabel = getPhaseLabel(
    bus.active,
    bus.phase,
    bus.pttMode,
    isPttHolding,
    bus.mediaError,
    bus.cards.length
  );
  const subtitleText = bus.subtitle.trim();
  const cardCount = bus.cards.length;
  const activeStepCount = activeRecord ? getSketchCardStepCount(activeRecord.card) : 0;
  const activeKindMeta = activeRecord ? getSketchCardKindMeta(activeRecord.card.kind) : null;
  const isErrorState = Boolean(bus.mediaError || bus.phase === 'error');

  const statusDotClass = !bus.active
    ? 'bg-[#FF5218]'
    : isErrorState
      ? 'bg-red-500'
      : bus.phase === 'speaking'
        ? 'bg-[#FF5218] animate-ping'
        : bus.phase === 'listening'
          ? 'bg-emerald-400 animate-pulse'
          : 'bg-amber-400 animate-pulse';

  const bottomPositionClass = hasBottomNav
    ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-4'
    : 'bottom-[max(0.75rem,env(safe-area-inset-bottom))] md:bottom-4';

  return (
    <div
      ref={containerRef}
      data-live-illustrator-dock="true"
      className={`fixed ${bottomPositionClass} left-1/2 -translate-x-1/2 z-40 w-[calc(100vw-1rem)] sm:w-[calc(100vw-1.5rem)] max-w-fit pointer-events-none`}
      role="region"
      aria-label="Carnet et contrôles de l’Illustrateur vocal"
    >
      {!isExpanded ? (
        /* État 0 : Pilule Audio & Carnet discrète (44px) */
        <motion.div
          layout={!prefersReducedMotion}
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="pointer-events-auto mx-auto h-11 max-w-[min(95vw,700px)] rounded-full bg-[#1F1E1B]/95 backdrop-blur-md border border-[#FF5218]/45 shadow-2xl px-2.5 sm:px-3 flex items-center gap-1.5 sm:gap-2 text-[#FAF8F5]"
        >
          <MiniVoiceWave
            active={bus.active}
            speaking={bus.phase === 'speaking'}
            listening={bus.phase === 'listening'}
            error={isErrorState}
            reducedMotion={prefersReducedMotion}
          />

          <div className="min-w-[84px] flex items-center gap-1.5 flex-1 overflow-hidden">
            <span className="text-xs font-semibold truncate max-w-[180px] sm:max-w-[260px]">
              {bus.active && subtitleText ? subtitleText : phaseLabel}
            </span>
            {bus.active && typeof bus.remainingSec === 'number' && (
              <span className="hidden sm:inline font-mono text-[10px] text-[#B8B3AA] tabular-nums shrink-0">
                {formatTimer(bus.remainingSec)}
              </span>
            )}
          </div>

          {bus.activeLocation && (
            <button
              type="button"
              onMouseDown={preventFocusSteal}
              onClick={() => triggerScrollToActiveFocus()}
              className="h-7 px-2 sm:px-2.5 rounded-full bg-[#FF5218]/20 hover:bg-[#FF5218]/35 border border-[#FF5218]/50 text-[11px] font-bold text-[#FFB093] inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors max-w-[180px] sm:max-w-[220px]"
              title={`Aller à : ${bus.activeLocation.label}${bus.activeLocation.detail ? ` (${bus.activeLocation.detail})` : ''}`}
              aria-label={`Aller à l'endroit montré par le Coach : ${bus.activeLocation.label}`}
            >
              <MapPin className="w-3 h-3 text-[#FF5218] shrink-0" />
              <span className="truncate">
                {bus.activeLocation.label}
                {bus.activeLocation.detail ? ` · ${bus.activeLocation.detail}` : ''}
              </span>
            </button>
          )}

          {bus.active && bus.audioSuspended && (
            <button
              type="button"
              onMouseDown={preventFocusSteal}
              onClick={() => triggerLiveUnlockAudio()}
              className="h-7 px-2 sm:px-2.5 rounded-full bg-[#FF5218] hover:bg-[#E0430F] text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
              aria-label="Activer le son du coach"
              title="Activer le son du coach"
            >
              <VolumeX className="w-3 h-3" />
              <span className="hidden sm:inline">Activer le son</span>
              <span className="sm:hidden">Son</span>
            </button>
          )}

          {bus.active && bus.hasShareCode && (
            <button
              type="button"
              onMouseDown={preventFocusSteal}
              onClick={() => triggerLiveShareCode()}
              className="h-7 px-2 rounded-full bg-[#2A2824] hover:bg-[#36332E] text-[11px] font-semibold text-[#FF9B76] inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
              title="Montrer mon code actuel au Coach Vocal"
              aria-label="Montrer mon code actuel au Coach Vocal"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Code</span>
            </button>
          )}

          {cardCount > 0 && (
            <button
              type="button"
              onMouseDown={preventFocusSteal}
              onClick={() => setDockState(1)}
              className="h-7 px-2 sm:px-2.5 rounded-full bg-[#FAF8F5]/12 hover:bg-[#FAF8F5]/20 border border-[#FAF8F5]/15 text-[11px] font-semibold text-[#FCE068] inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
              title="Ouvrir le carnet de croquis"
              aria-label={`Ouvrir le carnet (${cardCount} ${cardCount > 1 ? 'fiches' : 'fiche'})`}
            >
              <BookOpen className="w-3 h-3" />
              <span>{cardCount}</span>
              <span className="hidden sm:inline">
                {cardCount > 1 ? 'fiches' : 'fiche'}
              </span>
            </button>
          )}

          {bus.active && (
            <>
              <div className="h-4 w-px bg-[#35332E] shrink-0" />
              {bus.pttMode ? (
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handlePttPressStart();
                  }}
                  onMouseUp={handlePttPressEnd}
                  onMouseLeave={handlePttPressEnd}
                  onTouchStart={(e) => {
                    e.preventDefault();
                    handlePttPressStart();
                  }}
                  onTouchEnd={handlePttPressEnd}
                  onTouchCancel={handlePttPressEnd}
                  className={`h-7 px-2 rounded-full inline-flex items-center justify-center gap-1 text-[10.5px] font-bold transition-colors select-none cursor-pointer shrink-0 ${
                    isPttHolding || bus.micOpen
                      ? 'bg-emerald-600 text-white shadow-inner'
                      : 'bg-[#FF5218]/20 text-[#FF9B76] hover:bg-[#FF5218]/30'
                  }`}
                  title="Maintenir pour parler (Push-to-Talk)"
                  aria-label="Maintenir pour parler (Push-to-Talk)"
                >
                  <Hand className="w-3 h-3" />
                  <span>{isPttHolding ? 'Parlez' : 'PTT'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onMouseDown={preventFocusSteal}
                  onClick={() => triggerLiveToggleMic()}
                  className={`w-7 h-7 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                    bus.micOpen
                      ? 'bg-[#2A2824] text-emerald-400 hover:bg-[#36332E]'
                      : 'bg-red-500/20 text-red-400 hover:bg-red-500/30'
                  }`}
                  title={bus.micOpen ? 'Couper le micro' : 'Réactiver le micro'}
                  aria-label={bus.micOpen ? 'Couper le micro' : 'Réactiver le micro'}
                >
                  {bus.micOpen ? (
                    <Mic className="w-3.5 h-3.5" />
                  ) : (
                    <MicOff className="w-3.5 h-3.5" />
                  )}
                </button>
              )}

              <button
                type="button"
                onMouseDown={preventFocusSteal}
                onClick={() => triggerLiveEndSession()}
                className="w-7 h-7 rounded-full bg-red-600 hover:bg-red-500 text-white inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                title="Terminer la session vocale"
                aria-label="Terminer la session vocale"
              >
                <PhoneOff className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          {!bus.active && cardCount > 0 && (
            <button
              type="button"
              onMouseDown={preventFocusSteal}
              onClick={() => clearIllustratorCards()}
              className="w-7 h-7 rounded-full bg-[#2A2824] hover:bg-[#36332E] text-[#B8B3AA] hover:text-white inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
              title="Effacer les fiches de cette page"
              aria-label="Effacer les fiches de cette page"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </motion.div>
      ) : (
        /* État 1 (Demi-Cahier) & État 2 (Mode Focus) */
        <motion.div
          layout={!prefersReducedMotion}
          initial={prefersReducedMotion ? false : { opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          style={{
            backgroundImage:
              'radial-gradient(rgba(128, 122, 112, 0.22) 1px, transparent 1px)',
            backgroundSize: '16px 16px',
          }}
          className={`pointer-events-auto mx-auto rounded-2xl border border-border bg-[#FAF8F5] dark:bg-[#1E1D1A] text-foreground shadow-2xl overflow-hidden flex flex-col ${
            isFocus
              ? 'w-[min(94vw,48rem)] max-h-[70vh]'
              : 'w-[min(94vw,42rem)] max-h-[320px]'
          }`}
        >
          {/* En-tête du Carnet */}
          <div className="px-3.5 py-2 border-b border-border bg-card/90 backdrop-blur-xs flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass}`} />
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#FF5218] shrink-0">
                Carnet
              </span>
              {activeKindMeta && (
                <span className="hidden sm:inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-[10.5px] font-semibold text-muted-foreground shrink-0">
                  <activeKindMeta.Icon className="w-3 h-3 text-[#FF5218]" />
                  {activeKindMeta.label}
                </span>
              )}
              {bus.active && subtitleText && (
                <span className="text-[11px] text-muted-foreground truncate hidden md:inline">
                  · {subtitleText}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {/* Pagination Fiche X / N */}
              {cardCount > 1 && (
                <div className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-background px-1 py-0.5 mr-1">
                  <button
                    type="button"
                    onMouseDown={preventFocusSteal}
                    disabled={bus.activeCardIndex <= 0}
                    onClick={() => setActiveCardIndex(bus.activeCardIndex - 1)}
                    className="w-5 h-5 rounded inline-flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-35 cursor-pointer"
                    aria-label="Fiche précédente"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="px-1.5 font-mono text-[10.5px] font-bold tabular-nums text-foreground">
                    {bus.activeCardIndex + 1}/{cardCount}
                  </span>
                  <button
                    type="button"
                    onMouseDown={preventFocusSteal}
                    disabled={bus.activeCardIndex >= cardCount - 1}
                    onClick={() => setActiveCardIndex(bus.activeCardIndex + 1)}
                    className="w-5 h-5 rounded inline-flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-35 cursor-pointer"
                    aria-label="Fiche suivante"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Punaiser */}
              <button
                type="button"
                onMouseDown={preventFocusSteal}
                onClick={() => toggleDockPinned()}
                className={`h-7 px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                  bus.pinned
                    ? 'bg-[#FF5218]/15 border-[#FF5218]/45 text-[#FF5218]'
                    : 'bg-background border-border text-muted-foreground hover:text-foreground'
                }`}
                title={bus.pinned ? 'Détacher le carnet' : 'Punaiser le carnet ouvert'}
                aria-pressed={bus.pinned}
              >
                {bus.pinned ? (
                  <PinOff className="w-3.5 h-3.5" />
                ) : (
                  <Pin className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">
                  {bus.pinned ? 'Épinglé' : 'Punaiser'}
                </span>
              </button>

              {/* Export PDF */}
              {cardCount > 0 && (
                <button
                  type="button"
                  disabled={exportingPdf}
                  onMouseDown={preventFocusSteal}
                  onClick={() => void handleExportPdf()}
                  className="h-7 px-2 rounded-lg border border-border bg-background text-muted-foreground hover:text-foreground text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                  title="Exporter les fiches en PDF"
                  aria-label="Exporter les fiches en PDF"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">PDF</span>
                </button>
              )}

              {/* Focus / Demi-Cahier */}
              <button
                type="button"
                onMouseDown={preventFocusSteal}
                onClick={() => setDockState(isFocus ? 1 : 2)}
                className="w-7 h-7 rounded-lg border border-border bg-background text-muted-foreground hover:text-foreground inline-flex items-center justify-center transition-colors cursor-pointer"
                title={isFocus ? 'Revenir au demi-cahier' : 'Agrandir en mode Focus'}
                aria-label={isFocus ? 'Revenir au demi-cahier' : 'Agrandir en mode Focus'}
              >
                {isFocus ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>

              {/* Réduire en pilule */}
              <button
                type="button"
                onMouseDown={preventFocusSteal}
                onClick={() => setDockState(0)}
                className="w-7 h-7 rounded-lg border border-border bg-background text-muted-foreground hover:text-foreground inline-flex items-center justify-center transition-colors cursor-pointer"
                title="Réduire le carnet"
                aria-label="Réduire le carnet"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Contenu de la fiche active */}
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5">
            {activeRecord ? (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold tracking-tight text-foreground leading-snug">
                      {activeRecord.card.title}
                    </h3>
                    {activeRecord.card.subtitle && (
                      <p className="text-[11.5px] text-muted-foreground mt-0.5 leading-snug">
                        {activeRecord.card.subtitle}
                      </p>
                    )}
                  </div>
                  {activeStepCount > 1 && (
                    <div className="inline-flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onMouseDown={preventFocusSteal}
                        disabled={bus.activeStepIndex <= 0}
                        onClick={() => setActiveStepIndex(bus.activeStepIndex - 1)}
                        className="h-6 px-1.5 rounded-md border border-border bg-card text-[10.5px] font-semibold text-muted-foreground hover:text-foreground disabled:opacity-35 cursor-pointer"
                        aria-label="Étape précédente"
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        onMouseDown={preventFocusSteal}
                        disabled={bus.activeStepIndex >= activeStepCount - 1}
                        onClick={() => setActiveStepIndex(bus.activeStepIndex + 1)}
                        className="h-6 px-1.5 rounded-md border border-border bg-card text-[10.5px] font-semibold text-muted-foreground hover:text-foreground disabled:opacity-35 cursor-pointer"
                        aria-label="Étape suivante"
                      >
                        →
                      </button>
                    </div>
                  )}
                </div>

                <IllustratorSketchCard
                  card={activeRecord.card}
                  activeStepIndex={bus.activeStepIndex}
                  onSelectStep={setActiveStepIndex}
                  expanded={isFocus}
                />
              </>
            ) : (
              <p className="text-xs text-muted-foreground py-4 text-center">
                Les exemples et croquis du Coach Vocal apparaîtront ici en direct.
              </p>
            )}
          </div>

          {/* Barre inférieure compacte (contrôles vocaux ou nettoyage) */}
          <div className="px-3.5 py-1.5 border-t border-border bg-card/85 flex items-center justify-between gap-2 text-[11px] shrink-0">
            <div className="flex items-center gap-2 min-w-0 text-muted-foreground">
              <span className="font-semibold text-foreground shrink-0">
                {phaseLabel}
              </span>
              {bus.active && typeof bus.remainingSec === 'number' && (
                <span className="font-mono text-[10.5px] tabular-nums">
                  {formatTimer(bus.remainingSec)}
                </span>
              )}
              {bus.activeLocation && (
                <button
                  type="button"
                  onMouseDown={preventFocusSteal}
                  onClick={() => triggerScrollToActiveFocus()}
                  className="px-2 py-0.5 rounded-full bg-[#FF5218]/15 hover:bg-[#FF5218]/25 border border-[#FF5218]/40 text-[#FF5218] text-[10.5px] font-bold inline-flex items-center gap-1 max-w-[190px] cursor-pointer transition-colors"
                  title="Centrer sur l'élément montré par le Coach"
                >
                  <MapPin className="w-3 h-3 shrink-0" />
                  <span className="truncate">
                    {bus.activeLocation.label}
                    {bus.activeLocation.detail ? ` · ${bus.activeLocation.detail}` : ''}
                  </span>
                </button>
              )}
              {bus.active && bus.audioSuspended && (
                <button
                  type="button"
                  onMouseDown={preventFocusSteal}
                  onClick={() => triggerLiveUnlockAudio()}
                  className="px-2 py-0.5 rounded-full bg-[#FF5218] text-white text-[10.5px] font-bold cursor-pointer"
                >
                  Activer le son
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {bus.active ? (
                <>
                  {bus.hasShareCode && (
                    <button
                      type="button"
                      onMouseDown={preventFocusSteal}
                      onClick={() => triggerLiveShareCode()}
                      className="h-6 px-2 rounded-md border border-[#FF5218]/40 bg-[#FF5218]/10 text-[#FF5218] text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors hover:bg-[#FF5218]/20"
                      title="Montrer mon code actuel au Coach Vocal"
                    >
                      <Code2 className="w-3 h-3" />
                      <span className="hidden sm:inline">Montrer mon code</span>
                    </button>
                  )}

                  {bus.pttMode ? (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handlePttPressStart();
                      }}
                      onMouseUp={handlePttPressEnd}
                      onMouseLeave={handlePttPressEnd}
                      onTouchStart={(e) => {
                        e.preventDefault();
                        handlePttPressStart();
                      }}
                      onTouchEnd={handlePttPressEnd}
                      onTouchCancel={handlePttPressEnd}
                      className={`h-6 px-2 rounded-md border text-[10.5px] font-semibold inline-flex items-center gap-1 select-none cursor-pointer transition-colors ${
                        isPttHolding || bus.micOpen
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-[#FF5218]/45 bg-[#FF5218]/15 text-[#FF5218]'
                      }`}
                      title="Maintenir pour parler (Push-to-Talk)"
                    >
                      <Hand className="w-3 h-3" />
                      <span>{isPttHolding ? 'Parlez…' : 'Maintenir (PTT)'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onMouseDown={preventFocusSteal}
                      onClick={() => triggerLiveToggleMic()}
                      className={`h-6 px-2 rounded-md border text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                        bus.micOpen
                          ? 'border-border bg-background text-success-foreground'
                          : 'border-danger-border bg-danger-subtle text-danger-foreground'
                      }`}
                    >
                      {bus.micOpen ? (
                        <>
                          <Mic className="w-3 h-3" />
                          <span>Micro</span>
                        </>
                      ) : (
                        <>
                          <MicOff className="w-3 h-3" />
                          <span>Muet</span>
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onMouseDown={preventFocusSteal}
                    onClick={() => triggerLiveEndSession()}
                    className="h-6 px-2 rounded-md bg-red-600 hover:bg-red-500 text-white text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <PhoneOff className="w-3 h-3" />
                    <span className="hidden sm:inline">Terminer</span>
                  </button>
                </>
              ) : (
                cardCount > 0 && (
                  <button
                    type="button"
                    onMouseDown={preventFocusSteal}
                    onClick={() => clearIllustratorCards()}
                    className="h-6 px-2 rounded-md border border-border bg-background text-muted-foreground hover:text-destructive text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Vider le carnet</span>
                  </button>
                )
              )}
            </div>
          </div>
        </motion.div>
      )}
    </div>
  );
}
