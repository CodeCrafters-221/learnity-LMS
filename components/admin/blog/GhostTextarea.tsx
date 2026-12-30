'use client';

import { useEffect, useRef, useState } from 'react';
import { CornerDownRight, Loader2 } from 'lucide-react';
import {
  getGhostInsertion,
  mergeGhostSuggestion,
} from '@/lib/core/blog-ai-stream';

interface GhostTextareaProps {
  value: string;
  onChange: (next: string) => void;
  onRequestSuggestion: (
    textBeforeCursor: string,
    signal: AbortSignal
  ) => Promise<string>;
  ghostEnabled: boolean;
  disabled?: boolean;
  placeholder?: string;
  rows?: number;
  className?: string;
}

const GHOST_DEBOUNCE_MS = 700;
const GHOST_MIN_CHARS = 20;
const GHOST_TIMEOUT_MS = 3500;

export function GhostTextarea({
  value,
  onChange,
  onRequestSuggestion,
  ghostEnabled,
  disabled = false,
  placeholder,
  rows = 5,
  className = '',
}: GhostTextareaProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const mirrorRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dismissedForRef = useRef<string | null>(null);
  const latestValueRef = useRef(value);
  const requestFnRef = useRef(onRequestSuggestion);

  const [isFocused, setIsFocused] = useState(false);
  const [suggestionState, setSuggestionState] = useState<{
    text: string;
    forValue: string;
  } | null>(null);
  const [suggestingFor, setSuggestingFor] = useState<string | null>(null);

  const suggestion =
    ghostEnabled &&
    !disabled &&
    isFocused &&
    suggestionState?.forValue === value
      ? suggestionState.text
      : '';
  const suggesting =
    ghostEnabled && !disabled && isFocused && suggestingFor === value;

  useEffect(() => {
    latestValueRef.current = value;
  }, [value]);

  useEffect(() => {
    requestFnRef.current = onRequestSuggestion;
  }, [onRequestSuggestion]);

  const abortRefs = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  };

  const cancelPending = () => {
    abortRefs();
    setSuggestingFor(null);
  };

  useEffect(() => {
    return () => {
      abortRefs();
    };
  }, []);

  // Auto-grow textarea height to stay aligned with mirror layer
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, rows * 22 + 24)}px`;
  }, [value, suggestion, rows]);

  useEffect(() => {
    abortRefs();

    if (!ghostEnabled || disabled || !isFocused) return;
    if (value.trim().length < GHOST_MIN_CHARS) return;
    if (dismissedForRef.current === value) return;

    const el = textareaRef.current;
    if (!el || el.selectionStart !== value.length || el.selectionEnd !== value.length) {
      return;
    }

    timerRef.current = setTimeout(() => {
      const targetValue = latestValueRef.current;
      const node = textareaRef.current;
      if (
        !node ||
        document.activeElement !== node ||
        node.selectionStart !== targetValue.length ||
        node.selectionEnd !== targetValue.length
      ) {
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;
      const timeoutId = setTimeout(() => controller.abort(), GHOST_TIMEOUT_MS);
      setSuggestingFor(targetValue);

      requestFnRef
        .current(targetValue.slice(-600), controller.signal)
        .then((raw) => {
          if (controller.signal.aborted) return;
          if (latestValueRef.current !== targetValue) return;
          const cleaned = raw.replace(/\r?\n/g, ' ').trim();
          if (cleaned) {
            setSuggestionState({ text: cleaned, forValue: targetValue });
          }
        })
        .catch(() => {
          // Échec silencieux pour ne jamais gêner la frappe
        })
        .finally(() => {
          clearTimeout(timeoutId);
          if (abortRef.current === controller) {
            abortRef.current = null;
            setSuggestingFor(null);
          }
        });
    }, GHOST_DEBOUNCE_MS);

    return () => {
      abortRefs();
    };
  }, [value, ghostEnabled, disabled, isFocused]);

  const ghostText = suggestion ? getGhostInsertion(value, suggestion) : '';

  const acceptSuggestion = () => {
    if (!suggestion) return;
    cancelPending();
    const merged = mergeGhostSuggestion(value, suggestion);
    setSuggestionState(null);
    dismissedForRef.current = null;
    onChange(merged);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(merged.length, merged.length);
      }
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab' && ghostText) {
      e.preventDefault();
      acceptSuggestion();
      return;
    }
    if (e.key === 'Escape' && (suggestion || suggesting)) {
      e.preventDefault();
      cancelPending();
      dismissedForRef.current = value;
      setSuggestionState(null);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    dismissedForRef.current = null;
    if (suggestionState) setSuggestionState(null);
    onChange(e.target.value);
  };

  const handleCaretOrScroll = () => {
    const el = textareaRef.current;
    if (mirrorRef.current && el) {
      mirrorRef.current.scrollTop = el.scrollTop;
    }
    if (el && (el.selectionStart !== value.length || el.selectionEnd !== value.length)) {
      if (suggestion || suggesting) {
        cancelPending();
        setSuggestionState(null);
      }
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="relative rounded-xl border border-input bg-white focus-within:border-[#141413] focus-within:ring-2 focus-within:ring-[#141413]/10 transition-colors">
        {/* Transparent mirror layer for inline ghost suggestion */}
        {ghostText && (
          <div
            ref={mirrorRef}
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words px-3.5 py-2.5 text-[13px] leading-[1.6] font-sans ${className}`}
          >
            <span className="text-transparent">{value}</span>
            <span className="text-[#9E9A92] italic">{ghostText}</span>
          </div>
        )}

        <textarea
          ref={textareaRef}
          value={value}
          rows={rows}
          disabled={disabled}
          placeholder={placeholder}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onFocus={() => setIsFocused(true)}
          onBlur={() => {
            setIsFocused(false);
            cancelPending();
            setSuggestionState(null);
          }}
          onClick={handleCaretOrScroll}
          onKeyUp={handleCaretOrScroll}
          onScroll={handleCaretOrScroll}
          className={`relative z-10 w-full resize-none rounded-xl bg-transparent px-3.5 py-2.5 text-[13px] leading-[1.6] font-sans text-foreground placeholder:text-[#9E9A92] focus:outline-none disabled:opacity-70 ${className}`}
        />
      </div>

      {/* Subtle status / mobile accept strip */}
      {ghostEnabled && isFocused && (suggesting || ghostText) && (
        <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-[#7A766F]">
          {suggesting && !ghostText ? (
            <span className="inline-flex items-center gap-1.5">
              <Loader2 className="w-3 h-3 animate-spin text-[#FF5218]" />
              Suggestion IA…
            </span>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  acceptSuggestion();
                }}
                className="inline-flex items-center gap-1 rounded-md bg-muted hover:bg-[#E7E2D8] px-2 py-0.5 font-semibold text-foreground cursor-pointer transition-colors"
              >
                <CornerDownRight className="w-3 h-3 text-[#FF5218]" />
                Accepter <kbd className="font-mono text-[10px] text-muted-foreground">Tab</kbd>
              </button>
              <span className="text-[10px] text-[#9E9A92]">Échap pour masquer</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
