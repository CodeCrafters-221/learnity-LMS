'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { editor as MonacoEditorNS } from 'monaco-editor';
import type { WorkspaceFileLanguage } from '@/lib/core/lab-types';
import {
  attachHtmlAutoCloseTags,
  registerHtmlEmmetSnippets,
} from '@/lib/editor/monaco-html-emmet';
import { registerTailwindIntelliSense } from '@/lib/editor/monaco-tailwind';
import {
  getIllustratorBusSnapshot,
  sendLiveRealtimeText,
  setMonacoHighlightState,
  subscribeIllustratorBus,
} from '@/lib/live/illustrator-bus';
import type { CodeHighlightSeverity } from '@/lib/live/illustrator-tools';

const MonacoEditor = dynamic(
  () => import('@monaco-editor/react').then((mod) => mod.default),
  {
    ssr: false,
    loading: () => (
      <div className="flex-1 h-full flex items-center justify-center bg-[#141413] text-xs font-mono text-[#8C877E]">
        Chargement de l’éditeur…
      </div>
    ),
  }
);

const AI_MONACO_STYLE_ID = 'learnity-monaco-ai-illustrator-styles';

function ensureAiMonacoStyles(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(AI_MONACO_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = AI_MONACO_STYLE_ID;
  style.textContent = `
    .ai-illustrator-line-info { background: rgba(255, 82, 24, 0.16); border-left: 3px solid #FF5218; }
    .ai-illustrator-line-warning { background: rgba(245, 158, 11, 0.18); border-left: 3px solid #F59E0B; }
    .ai-illustrator-line-error { background: rgba(239, 68, 68, 0.20); border-left: 3px solid #EF4444; }
    .ai-illustrator-line-success { background: rgba(16, 185, 129, 0.18); border-left: 3px solid #10B981; }
    .ai-illustrator-gutter { background: #FF5218; width: 4px !important; margin-left: 3px; border-radius: 2px; }
    .ai-illustrator-gutter-warning { background: #F59E0B; width: 4px !important; margin-left: 3px; border-radius: 2px; }
    .ai-illustrator-gutter-error { background: #EF4444; width: 4px !important; margin-left: 3px; border-radius: 2px; }
    .ai-illustrator-gutter-success { background: #10B981; width: 4px !important; margin-left: 3px; border-radius: 2px; }
    .ai-illustrator-code-badge {
      pointer-events: none;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 2px 10px;
      border-radius: 9999px;
      background: #FF5218;
      color: #FFFFFF;
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 11px;
      font-weight: 700;
      line-height: 1.4;
      white-space: nowrap;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
      transform: translateY(-2px);
    }
    .ai-illustrator-code-badge[data-severity="warning"] { background: #D97706; }
    .ai-illustrator-code-badge[data-severity="error"] { background: #DC2626; }
    .ai-illustrator-code-badge[data-severity="success"] { background: #059669; }
  `;
  document.head.appendChild(style);
}

function matchesCodeFilePath(
  requestedFilePath: string | undefined,
  currentEditorPath: string
): boolean {
  if (!requestedFilePath) return true;
  const reqNorm = requestedFilePath.trim().replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
  if (!reqNorm) return true;
  const curNorm = currentEditorPath.trim().replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
  if (curNorm === reqNorm || curNorm.endsWith(`/${reqNorm}`) || reqNorm.endsWith(`/${curNorm}`)) {
    return true;
  }
  const reqBase = reqNorm.split('/').pop() ?? '';
  const curBase = curNorm.split('/').pop() ?? '';
  return Boolean(reqBase) && reqBase === curBase;
}

function getSeverityClasses(severity?: CodeHighlightSeverity): {
  lineClass: string;
  gutterClass: string;
} {
  switch (severity) {
    case 'warning':
      return {
        lineClass: 'ai-illustrator-line-warning',
        gutterClass: 'ai-illustrator-gutter-warning',
      };
    case 'error':
      return {
        lineClass: 'ai-illustrator-line-error',
        gutterClass: 'ai-illustrator-gutter-error',
      };
    case 'success':
      return {
        lineClass: 'ai-illustrator-line-success',
        gutterClass: 'ai-illustrator-gutter-success',
      };
    default:
      return {
        lineClass: 'ai-illustrator-line-info',
        gutterClass: 'ai-illustrator-gutter',
      };
  }
}

interface LabCodeEditorProps {
  path: string;
  language: WorkspaceFileLanguage;
  value: string;
  changedLines?: number[];
  fontSize?: number;
  readOnly?: boolean;
  formatSignal?: number;
  onChange: (value: string) => void;
}

export function LabCodeEditor({
  path,
  language,
  value,
  changedLines = [],
  fontSize = 13.5,
  readOnly = false,
  formatSignal = 0,
  onChange,
}: LabCodeEditorProps) {
  const [monacoMounted, setMonacoMounted] = useState(false);
  const [useLightweightEditor, setUseLightweightEditor] = useState(false);
  const editorRef = useRef<MonacoEditorNS.IStandaloneCodeEditor | null>(null);
  const decorationsRef = useRef<string[]>([]);
  const aiDecorationsRef = useRef<MonacoEditorNS.IEditorDecorationsCollection | null>(null);
  const aiLabelWidgetRef = useRef<MonacoEditorNS.IContentWidget | null>(null);
  const autoCloseDisposableRef = useRef<{ dispose: () => void } | null>(null);
  const lastUserActivityAtRef = useRef<number>(0);
  const lastEmittedContextRef = useRef<string>('');

  // Keep latest callbacks/values in refs so Monaco listeners never re-subscribe per keystroke.
  const onChangeRef = useRef(onChange);
  const pathRef = useRef(path);
  const isApplyingExternalRef = useRef(false);
  const lastEmittedByPathRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    pathRef.current = path;
  }, [path]);

  // Fallback to a lightweight textarea only if Monaco fails to load within 10s.
  useEffect(() => {
    if (monacoMounted || useLightweightEditor) return;
    const timer = window.setTimeout(() => {
      if (!monacoMounted) setUseLightweightEditor(true);
    }, 10000);
    return () => window.clearTimeout(timer);
  }, [monacoMounted, useLightweightEditor]);

  // Synchronize external value updates (reset, checkpoint, restore, file switch)
  // WITHOUT fighting Monaco's live buffer while the user is actively typing.
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !monacoMounted) return;

    const model = editor.getModel();
    if (!model) return;

    const currentModelValue = model.getValue();
    const lastEmitted = lastEmittedByPathRef.current.get(path);

    // If this value is simply echoing what the user just typed in Monaco, do nothing.
    if (lastEmitted === value) return;

    // If the model already matches the prop, just record it and return.
    if (currentModelValue === value) {
      lastEmittedByPathRef.current.set(path, value);
      return;
    }

    isApplyingExternalRef.current = true;
    try {
      if (readOnly) {
        model.setValue(value);
      } else {
        const position = editor.getPosition();
        model.pushEditOperations(
          [],
          [
            {
              range: model.getFullModelRange(),
              text: value,
            },
          ],
          () => null
        );
        if (position) {
          const maxLine = model.getLineCount();
          const lineNumber = Math.min(position.lineNumber, maxLine);
          const column = Math.min(
            position.column,
            model.getLineMaxColumn(lineNumber)
          );
          editor.setPosition({ lineNumber, column });
        }
      }
      lastEmittedByPathRef.current.set(path, value);
    } finally {
      isApplyingExternalRef.current = false;
    }
  }, [value, path, readOnly, monacoMounted]);

  // Apply gentle changed-line decorations inside Monaco (kept strictly separate from AI highlights).
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !monacoMounted) return;
    const nextDecorations: MonacoEditorNS.IModelDeltaDecoration[] = changedLines.map(
      (line) => ({
        range: {
          startLineNumber: line,
          startColumn: 1,
          endLineNumber: line,
          endColumn: 1,
        },
        options: {
          isWholeLine: true,
          className: 'studio-line-diff',
          linesDecorationsClassName: 'studio-gutter-diff',
        },
      })
    );
    decorationsRef.current = editor.deltaDecorations(
      decorationsRef.current,
      nextDecorations
    );
  }, [changedLines, monacoMounted, path]);

  // Subscribe to illustrator-bus for AI code line highlights via dedicated DecorationsCollection
  // and emit debounced (1200ms) cursor/selection/context snapshots while a voice session is active.
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !monacoMounted) return;

    ensureAiMonacoStyles();

    if (!aiDecorationsRef.current) {
      aiDecorationsRef.current = editor.createDecorationsCollection([]);
    }

    const removeLabelWidget = () => {
      if (aiLabelWidgetRef.current) {
        editor.removeContentWidget(aiLabelWidgetRef.current);
        aiLabelWidgetRef.current = null;
      }
    };

    const emitEditorContextNow = () => {
      if (!getIllustratorBusSnapshot().active) return;
      const model = editor.getModel();
      if (!model) return;

      const position = editor.getPosition();
      const selection = editor.getSelection();
      const cursorLine = position?.lineNumber ?? 1;
      const totalLines = model.getLineCount();
      const startWindow = Math.max(1, cursorLine - 8);
      const endWindow = Math.min(totalLines, cursorLine + 8);

      const snippetLines: string[] = [];
      for (let ln = startWindow; ln <= endWindow; ln += 1) {
        const marker = ln === cursorLine ? '>' : ' ';
        snippetLines.push(`${marker}L${ln}: ${model.getLineContent(ln)}`);
      }

      const selectedText =
        selection && !selection.isEmpty()
          ? model.getValueInRange(selection).trim().slice(0, 240)
          : '';

      const header = `[Contexte Éditeur Monaco] filePath: ${pathRef.current} | Curseur: ligne ${cursorLine}/${totalLines}`;
      const selPart = selectedText ? `\nSélection élève: ${selectedText}` : '';
      const payload = `${header}${selPart}\nExtrait autour du curseur:\n${snippetLines.join('\n')}`;

      if (payload === lastEmittedContextRef.current) return;
      lastEmittedContextRef.current = payload;
      sendLiveRealtimeText(payload);
    };

    let wasVoiceActive = false;
    let rectRafId: number | null = null;
    let lastAppliedHighlightKey = '';

    const publishMonacoHighlightRect = () => {
      const { activeInSitu } = getIllustratorBusSnapshot();
      if (!activeInSitu || activeInSitu.kind !== 'highlight_code_lines') {
        setMonacoHighlightState(null);
        return;
      }

      const domNode = editor.getDomNode();
      if (!domNode) {
        setMonacoHighlightState(null);
        return;
      }
      const containerRect = domNode.getBoundingClientRect();
      if (containerRect.width <= 0 || containerRect.height <= 0) {
        setMonacoHighlightState(null);
        return;
      }

      if (!matchesCodeFilePath(activeInSitu.filePath, pathRef.current)) {
        setMonacoHighlightState({
          top: containerRect.top,
          left: containerRect.left,
          width: containerRect.width,
          height: 32,
          filePath: activeInSitu.filePath,
          fileMismatch: true,
        });
        return;
      }

      const model = editor.getModel();
      if (!model) {
        setMonacoHighlightState(null);
        return;
      }

      const lineCount = model.getLineCount();
      const startLine = Math.max(1, Math.min(lineCount, activeInSitu.startLine));
      const endLine = Math.max(startLine, Math.min(lineCount, activeInSitu.endLine));
      const startPos = editor.getScrolledVisiblePosition({
        lineNumber: startLine,
        column: 1,
      });
      if (!startPos) {
        setMonacoHighlightState(null);
        return;
      }
      const endPos = editor.getScrolledVisiblePosition({
        lineNumber: endLine,
        column: 1,
      });

      const rawTop = containerRect.top + startPos.top;
      const rawLeft = containerRect.left + startPos.left;
      const rawBottom = endPos
        ? containerRect.top + endPos.top + endPos.height
        : rawTop + startPos.height;
      const height = Math.max(startPos.height || 22, rawBottom - rawTop);
      const width = Math.max(40, containerRect.right - rawLeft);

      if (rawTop + height < containerRect.top || rawTop > containerRect.bottom) {
        setMonacoHighlightState(null);
        return;
      }

      setMonacoHighlightState({
        top: Math.max(containerRect.top, Math.min(containerRect.bottom - 16, rawTop)),
        left: Math.max(containerRect.left, rawLeft),
        width,
        height,
        filePath: pathRef.current,
        fileMismatch: false,
      });
    };

    const scheduleMonacoRectPublish = () => {
      if (rectRafId !== null) return;
      rectRafId = window.requestAnimationFrame(() => {
        rectRafId = null;
        publishMonacoHighlightRect();
      });
    };

    const applyAiHighlight = () => {
      const collection = aiDecorationsRef.current;
      const model = editor.getModel();
      if (!collection || !model) return;

      const busSnapshot = getIllustratorBusSnapshot();

      // Emit an immediate initial snapshot whenever voice session starts or file switches while active
      if (busSnapshot.active && !wasVoiceActive) {
        wasVoiceActive = true;
        emitEditorContextNow();
      } else if (!busSnapshot.active && wasVoiceActive) {
        wasVoiceActive = false;
        lastEmittedContextRef.current = '';
      }

      const { activeInSitu, activeInSituId } = busSnapshot;
      const highlightKey =
        activeInSitu && activeInSitu.kind === 'highlight_code_lines'
          ? `${activeInSituId ?? ''}|${activeInSitu.startLine}|${activeInSitu.endLine}|${activeInSitu.filePath ?? ''}|${activeInSitu.label ?? ''}|${activeInSitu.severity ?? ''}|${pathRef.current}`
          : '';

      if (highlightKey === lastAppliedHighlightKey) return;
      lastAppliedHighlightKey = highlightKey;

      if (!activeInSitu || activeInSitu.kind !== 'highlight_code_lines') {
        collection.clear();
        removeLabelWidget();
        setMonacoHighlightState(null);
        return;
      }

      if (!matchesCodeFilePath(activeInSitu.filePath, pathRef.current)) {
        collection.clear();
        removeLabelWidget();
        publishMonacoHighlightRect();
        return;
      }

      const lineCount = model.getLineCount();
      const startLine = Math.max(1, Math.min(lineCount, activeInSitu.startLine));
      const endLine = Math.max(startLine, Math.min(lineCount, activeInSitu.endLine));
      const { lineClass, gutterClass } = getSeverityClasses(activeInSitu.severity);

      collection.set([
        {
          range: {
            startLineNumber: startLine,
            startColumn: 1,
            endLineNumber: endLine,
            endColumn: model.getLineMaxColumn(endLine),
          },
          options: {
            isWholeLine: true,
            className: lineClass,
            linesDecorationsClassName: gutterClass,
          },
        },
      ]);

      removeLabelWidget();
      if (activeInSitu.label) {
        const domNode = document.createElement('div');
        domNode.className = 'ai-illustrator-code-badge';
        if (activeInSitu.severity) {
          domNode.setAttribute('data-severity', activeInSitu.severity);
        }
        domNode.textContent = activeInSitu.label;

        const widget: MonacoEditorNS.IContentWidget = {
          getId: () => 'learnity.ai.illustrator.label',
          getDomNode: () => domNode,
          getPosition: () => ({
            position: { lineNumber: startLine, column: 1 },
            preference: [1, 2], // ABOVE, then BELOW
          }),
        };
        aiLabelWidgetRef.current = widget;
        editor.addContentWidget(widget);
      }

      // Respect anti-hijack scroll: only reveal if user hasn't typed/scrolled in the last 4s
      if (Date.now() - lastUserActivityAtRef.current > 4000) {
        editor.revealLinesInCenterIfOutsideViewport(startLine, endLine);
      }

      scheduleMonacoRectPublish();
    };

    applyAiHighlight();
    const unsubscribeBus = subscribeIllustratorBus(applyAiHighlight);

    let debounceTimer: number | null = null;
    const scheduleContextEmit = () => {
      if (!getIllustratorBusSnapshot().active) return;
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        emitEditorContextNow();
      }, 1200);
    };

    const keyDisposable = editor.onKeyDown(() => {
      lastUserActivityAtRef.current = Date.now();
    });
    const scrollDisposable = editor.onDidScrollChange((e) => {
      if (e.scrollTopChanged || e.scrollLeftChanged) {
        lastUserActivityAtRef.current = Date.now();
        scheduleMonacoRectPublish();
      }
    });
    const layoutDisposable = editor.onDidLayoutChange(() => {
      scheduleMonacoRectPublish();
    });
    const cursorDisposable = editor.onDidChangeCursorSelection(() => {
      scheduleContextEmit();
    });
    const contentDisposable = editor.onDidChangeModelContent(() => {
      if (!isApplyingExternalRef.current) {
        scheduleContextEmit();
      }
    });

    return () => {
      unsubscribeBus();
      keyDisposable.dispose();
      scrollDisposable.dispose();
      layoutDisposable.dispose();
      cursorDisposable.dispose();
      contentDisposable.dispose();
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      if (rectRafId !== null) window.cancelAnimationFrame(rectRafId);
      removeLabelWidget();
      aiDecorationsRef.current?.clear();
      setMonacoHighlightState(null);
    };
  }, [monacoMounted, path]);

  const handleBeforeMount = useCallback((monaco: typeof import('monaco-editor')) => {
    registerTailwindIntelliSense(monaco);
    registerHtmlEmmetSnippets(monaco);
    // Support JSX/TSX syntax cleanly in Monaco for React courses
    type MonacoTsNamespace = {
      typescriptDefaults?: {
        getCompilerOptions: () => Record<string, unknown>;
        setCompilerOptions: (opts: Record<string, unknown>) => void;
      };
      javascriptDefaults?: {
        getCompilerOptions: () => Record<string, unknown>;
        setCompilerOptions: (opts: Record<string, unknown>) => void;
      };
      JsxEmit?: { ReactJSX?: number };
    };
    const tsNs =
      ((monaco as unknown as { typescript?: MonacoTsNamespace }).typescript ??
        (monaco.languages as unknown as { typescript?: MonacoTsNamespace }).typescript);
    const jsxEmit = tsNs?.JsxEmit?.ReactJSX ?? 4;
    if (tsNs?.typescriptDefaults) {
      tsNs.typescriptDefaults.setCompilerOptions({
        ...tsNs.typescriptDefaults.getCompilerOptions(),
        jsx: jsxEmit,
        allowNonTsExtensions: true,
        allowJs: true,
      });
    }
    if (tsNs?.javascriptDefaults) {
      tsNs.javascriptDefaults.setCompilerOptions({
        ...tsNs.javascriptDefaults.getCompilerOptions(),
        jsx: jsxEmit,
        allowNonTsExtensions: true,
        allowJs: true,
      });
    }
  }, []);

  const handleMount = useCallback(
    (
      editor: MonacoEditorNS.IStandaloneCodeEditor,
      monaco: typeof import('monaco-editor')
    ) => {
      editorRef.current = editor;
      const model = editor.getModel();
      if (model) {
        lastEmittedByPathRef.current.set(pathRef.current, model.getValue());
      }
      autoCloseDisposableRef.current?.dispose();
      autoCloseDisposableRef.current = attachHtmlAutoCloseTags(editor, monaco);
      setMonacoMounted(true);
    },
    []
  );

  useEffect(() => {
    if (formatSignal <= 0 || !monacoMounted) return;
    const editor = editorRef.current;
    if (!editor) return;
    void editor.getAction('editor.action.formatDocument')?.run();
  }, [formatSignal, monacoMounted]);

  useEffect(() => {
    return () => {
      autoCloseDisposableRef.current?.dispose();
      autoCloseDisposableRef.current = null;
      aiDecorationsRef.current?.clear();
      aiDecorationsRef.current = null;
    };
  }, []);

  const handleChange = useCallback((next: string | undefined) => {
    if (isApplyingExternalRef.current) return;
    const val = next ?? '';
    lastEmittedByPathRef.current.set(pathRef.current, val);
    onChangeRef.current(val);
  }, []);

  // Memoize options so @monaco-editor/react does NOT call editor.updateOptions() on every keystroke.
  const editorOptions = useMemo<MonacoEditorNS.IStandaloneEditorConstructionOptions>(
    () => ({
      readOnly,
      fontSize,
      lineHeight: 22,
      fontFamily: 'var(--font-mono), ui-monospace, SFMono-Regular, Menlo, monospace',
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      automaticLayout: true,
      tabSize: 2,
      wordWrap: 'on',
      padding: { top: 14, bottom: 14 },
      renderLineHighlight: 'line',
      smoothScrolling: true,
      overviewRulerBorder: false,
      linkedEditing: false,
      formatOnType: false,
      formatOnPaste: false,
      autoClosingBrackets: 'languageDefined',
      autoClosingQuotes: 'languageDefined',
      autoSurround: 'languageDefined',
      snippetSuggestions: 'top',
      tabCompletion: 'on',
      quickSuggestions: {
        other: true,
        comments: false,
        strings: true,
      },
      scrollbar: {
        verticalScrollbarSize: 8,
        horizontalScrollbarSize: 8,
      },
    }),
    [readOnly, fontSize]
  );

  if (useLightweightEditor) {
    return (
      <textarea
        value={value}
        readOnly={readOnly}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
        aria-label={`Éditeur ${path}`}
        className="w-full h-full bg-[#141413] text-[#FAF8F5] font-mono text-[13px] leading-6 p-4 resize-none focus:outline-none"
      />
    );
  }

  const monacoLanguage =
    language === 'jsx'
      ? 'javascript'
      : language === 'tsx'
        ? 'typescript'
        : language;

  return (
    <MonacoEditor
      height="100%"
      theme="vs-dark"
      path={path}
      language={monacoLanguage}
      defaultValue={value}
      beforeMount={handleBeforeMount}
      onMount={handleMount}
      onChange={handleChange}
      options={editorOptions}
    />
  );
}
