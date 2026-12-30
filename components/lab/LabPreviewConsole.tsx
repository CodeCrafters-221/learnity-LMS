'use client';

import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Monitor,
  Smartphone,
  Terminal,
  XCircle,
} from 'lucide-react';
import type { ExecutionResult, WorkspaceFiles } from '@/lib/core/lab-types';

export function buildSandboxedSrcDoc(
  files: WorkspaceFiles,
  transpiledJs?: string
): string {
  const safeJs = (transpiledJs ?? files.js ?? '').replace(
    /<\/script>/gi,
    '<\\/script>'
  );
  const safeCss = (files.css ?? '').replace(/<\/style>/gi, '<\\/style>');
  const safeHtml = files.html ?? '';

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:;" />
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #141413; }
    ${safeCss}
  </style>
</head>
<body>
  ${safeHtml}
  <script>
    (function () {
      try {
        ${safeJs}
      } catch (err) {
        var box = document.createElement('pre');
        box.style.color = '#B91C1C';
        box.style.background = '#FEF2F2';
        box.style.padding = '8px 12px';
        box.style.borderRadius = '8px';
        box.style.fontSize = '12px';
        box.textContent = 'Erreur aperçu : ' + (err && err.message ? err.message : String(err));
        document.body.appendChild(box);
      }
    })();
  </script>
</body>
</html>`;
}

export type LabOutputTab = 'preview' | 'console' | 'tests';

interface LabPreviewConsoleProps {
  outputTab: LabOutputTab;
  onChangeTab: (tab: LabOutputTab) => void;
  previewDoc: string;
  previewViewport: 'desktop' | 'mobile';
  onChangeViewport: (viewport: 'desktop' | 'mobile') => void;
  execution: ExecutionResult | null;
  totalTestsCount: number;
}

export function LabPreviewConsole({
  outputTab,
  onChangeTab,
  previewDoc,
  previewViewport,
  onChangeViewport,
  execution,
  totalTestsCount,
}: LabPreviewConsoleProps) {
  const passedCount = execution?.passedCount ?? 0;
  const totalTests = execution?.totalTests ?? totalTestsCount;

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="shrink-0 h-10 bg-[#1B1A17] border-b border-[#262522] px-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onChangeTab('preview')}
            className={`px-2.5 h-7 rounded-md text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              outputTab === 'preview'
                ? 'bg-[#2C2A25] text-white'
                : 'text-[#9B968C] hover:text-white'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            Aperçu
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('console')}
            className={`px-2.5 h-7 rounded-md text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              outputTab === 'console'
                ? 'bg-[#2C2A25] text-white'
                : 'text-[#9B968C] hover:text-white'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            Console
            {execution?.errorMessage && (
              <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('tests')}
            className={`px-2.5 h-7 rounded-md text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              outputTab === 'tests'
                ? 'bg-[#2C2A25] text-white'
                : 'text-[#9B968C] hover:text-white'
            }`}
          >
            Tests
            {totalTests > 0 && (
              <span
                className={`text-[10px] font-mono px-1 rounded ${
                  execution
                    ? execution.allPassed
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-500/20 text-amber-300'
                    : 'bg-[#2A2824] text-[#9B968C]'
                }`}
              >
                {execution ? `${passedCount}/${totalTests}` : totalTests}
              </span>
            )}
          </button>
        </div>

        {outputTab === 'preview' && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onChangeViewport('desktop')}
              className={`w-7 h-7 rounded-md inline-flex items-center justify-center cursor-pointer ${
                previewViewport === 'desktop'
                  ? 'bg-[#2C2A25] text-white'
                  : 'text-[#8C877E] hover:text-white'
              }`}
              title="Vue bureau"
              aria-label="Vue bureau"
            >
              <Monitor className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChangeViewport('mobile')}
              className={`w-7 h-7 rounded-md inline-flex items-center justify-center cursor-pointer ${
                previewViewport === 'mobile'
                  ? 'bg-[#2C2A25] text-white'
                  : 'text-[#8C877E] hover:text-white'
              }`}
              title="Vue mobile"
              aria-label="Vue mobile"
            >
              <Smartphone className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-hidden bg-[#141413]">
        {outputTab === 'preview' && (
          <div className="w-full h-full bg-secondary flex items-start justify-center overflow-auto p-2">
            <iframe
              title="Aperçu sandbox"
              sandbox="allow-scripts"
              srcDoc={previewDoc}
              className={`bg-white border border-input rounded-lg shadow-xs h-full transition-all ${
                previewViewport === 'mobile' ? 'w-[375px] max-w-full' : 'w-full'
              }`}
            />
          </div>
        )}

        {outputTab === 'console' && (
          <div className="w-full h-full overflow-y-auto p-4 font-mono text-xs space-y-2">
            {!execution ? (
              <p className="text-[#8C877E]">
                Clique sur « Lancer » pour exécuter le code de l’étape active.
              </p>
            ) : (
              <>
                <div className="flex items-center justify-between text-[11px] text-[#8C877E] pb-2 border-b border-[#262522]">
                  <span>Exécution terminée</span>
                  <span>{execution.durationMs} ms</span>
                </div>
                {execution.timedOut && (
                  <div className="p-2.5 rounded-lg bg-red-500/15 border border-red-500/30 text-red-200 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    Temps d’exécution dépassé.
                  </div>
                )}
                {execution.errorMessage && (
                  <pre className="p-2.5 rounded-lg bg-red-500/15 border border-red-500/30 text-red-200 whitespace-pre-wrap break-words">
                    {execution.errorMessage}
                  </pre>
                )}
                {execution.consoleLines.length === 0 && !execution.errorMessage && (
                  <p className="text-[#8C877E]">(Aucune sortie console)</p>
                )}
                {execution.consoleLines.map((line, idx) => (
                  <div
                    key={idx}
                    className={`whitespace-pre-wrap break-words ${
                      line.level === 'error'
                        ? 'text-red-300'
                        : line.level === 'warn'
                          ? 'text-amber-300'
                          : line.level === 'info'
                            ? 'text-sky-300'
                            : 'text-[#FAF8F5]'
                    }`}
                  >
                    <span className="text-muted-foreground mr-2">›</span>
                    {line.text}
                  </div>
                ))}
              </>
            )}
          </div>
        )}

        {outputTab === 'tests' && (
          <div className="w-full h-full overflow-y-auto p-4 space-y-2.5">
            {!execution ? (
              <p className="text-xs text-[#8C877E]">
                Lance une vérification pour voir le résultat de chaque test.
              </p>
            ) : execution.testResults.length === 0 ? (
              <p className="text-xs text-[#8C877E]">Aucun test configuré.</p>
            ) : (
              execution.testResults.map((tr) => (
                <div
                  key={tr.id}
                  className={`p-3 rounded-xl border text-xs space-y-1 ${
                    tr.passed
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-100'
                      : 'bg-red-500/10 border-red-500/30 text-red-100'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {tr.passed ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <p className="font-semibold">{tr.label}</p>
                      {!tr.passed && tr.message && (
                        <p className="text-[11px] opacity-85 mt-0.5">{tr.message}</p>
                      )}
                      {!tr.passed && tr.hint && (
                        <p className="text-[11px] text-amber-300 mt-1">
                          Indice : {tr.hint}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
