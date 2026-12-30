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
  const autoCloseDisposableRef = useRef<{ dispose: () => void } | null>(null);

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

  // Apply gentle changed-line decorations inside Monaco.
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
