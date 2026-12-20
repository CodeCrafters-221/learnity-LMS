'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { editor as MonacoEditorNS } from 'monaco-editor';
import type { CodeLanguage } from '@/lib/core/lab-types';
import { registerTailwindIntelliSense } from '@/lib/editor/monaco-tailwind';

const MonacoEditor = dynamic(
  () => import('@monaco-editor/react').then((mod) => mod.default),
  {
    ssr: false,
    loading: () => (
      <div className="flex-1 flex items-center justify-center bg-[#141413] text-xs font-mono text-[#8C877E]">
        Chargement de l’éditeur…
      </div>
    ),
  }
);

interface LabCodeEditorProps {
  path: string;
  language: CodeLanguage;
  value: string;
  changedLines?: number[];
  fontSize?: number;
  readOnly?: boolean;
  onChange: (value: string) => void;
}

export function LabCodeEditor({
  path,
  language,
  value,
  changedLines = [],
  fontSize = 14,
  readOnly = false,
  onChange,
}: LabCodeEditorProps) {
  const [monacoMounted, setMonacoMounted] = useState(false);
  const [useLightweightEditor, setUseLightweightEditor] = useState(false);
  const editorRef = useRef<MonacoEditorNS.IStandaloneCodeEditor | null>(null);
  const decorationsRef = useRef<string[]>([]);

  useEffect(() => {
    if (monacoMounted || useLightweightEditor) return;
    const timer = window.setTimeout(() => {
      if (!monacoMounted) setUseLightweightEditor(true);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [monacoMounted, useLightweightEditor]);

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

  return (
    <MonacoEditor
      height="100%"
      theme="vs-dark"
      path={path}
      language={language}
      value={value}
      beforeMount={(monaco) => {
        registerTailwindIntelliSense(monaco);
      }}
      onMount={(editor) => {
        editorRef.current = editor;
        setMonacoMounted(true);
      }}
      onChange={(next) => onChange(next ?? '')}
      options={{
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
      }}
    />
  );
}
