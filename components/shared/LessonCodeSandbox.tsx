'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Code2,
  Eye,
  Play,
  RotateCcw,
  Sparkles,
  Terminal,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

type SandboxTab = 'html' | 'css' | 'js';

interface ConsoleEntry {
  level: 'log' | 'warn' | 'error';
  text: string;
}

interface LessonCodeSandboxProps {
  lessonId: string;
  technology?: string;
  codeLanguage?: string;
  starterHtml?: string;
  starterCss?: string;
  starterJs?: string;
}

function detectInitialTab(technology?: string, codeLanguage?: string): SandboxTab {
  const combined = `${technology ?? ''} ${codeLanguage ?? ''}`.toLowerCase();
  if (combined.includes('css') && !combined.includes('html') && !combined.includes('tailwind')) {
    return 'css';
  }
  if (
    combined.includes('javascript') ||
    combined.includes('js') ||
    combined.includes('typescript') ||
    combined.includes('react') ||
    combined.includes('node')
  ) {
    return 'js';
  }
  return 'html';
}

function detectTailwindDefault(technology?: string, codeLanguage?: string): boolean {
  const combined = `${technology ?? ''} ${codeLanguage ?? ''}`.toLowerCase();
  return combined.includes('tailwind');
}

function getDefaultStarter(tab: 'html' | 'css' | 'js', useTailwind: boolean) {
  if (tab === 'html') {
    return useTailwind
      ? `<div class="p-6 max-w-md mx-auto bg-white rounded-2xl border border-stone-200 space-y-2">\n  <h2 class="text-lg font-bold text-stone-900">Mon exercice Tailwind</h2>\n  <p class="text-sm text-stone-600">Modifie les classes utilitaires et clique sur Exécuter.</p>\n  <button id="btn" class="px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold">Tester</button>\n</div>`
      : `<div class="carte">\n  <h2>Mon exercice HTML</h2>\n  <p>Écris ton code ici puis clique sur Exécuter.</p>\n  <button id="btn">Tester</button>\n</div>`;
  }
  if (tab === 'css') {
    return useTailwind
      ? `/* Ajoute ici tes styles CSS personnalisés si besoin */`
      : `.carte {\n  padding: 20px;\n  border-radius: 12px;\n  background: #ffffff;\n  border: 1px solid #e8e5de;\n  font-family: system-ui, sans-serif;\n}\n\n#btn {\n  margin-top: 10px;\n  padding: 8px 14px;\n  border-radius: 8px;\n  background: #ff5218;\n  color: white;\n  border: none;\n  font-weight: 600;\n  cursor: pointer;\n}`;
  }
  return `// Écris ton code JavaScript ici\nconst btn = document.getElementById('btn');\nif (btn) {\n  btn.addEventListener('click', () => {\n    console.log('Bravo ! Bouton cliqué.');\n  });\n}`;
}

export function LessonCodeSandbox({
  lessonId,
  technology,
  codeLanguage,
  starterHtml,
  starterCss,
  starterJs,
}: LessonCodeSandboxProps) {
  const initialTailwind = useMemo(
    () => detectTailwindDefault(technology, codeLanguage),
    [technology, codeLanguage]
  );
  const initialTab = useMemo(
    () => detectInitialTab(technology, codeLanguage),
    [technology, codeLanguage]
  );

  const [useTailwind, setUseTailwind] = useState(initialTailwind);
  const [activeTab, setActiveTab] = useState<SandboxTab>(initialTab);
  const [html, setHtml] = useState(
    starterHtml ?? getDefaultStarter('html', initialTailwind)
  );
  const [css, setCss] = useState(
    starterCss ?? getDefaultStarter('css', initialTailwind)
  );
  const [js, setJs] = useState(
    starterJs ?? getDefaultStarter('js', initialTailwind)
  );
  const [runNonce, setRunNonce] = useState(1);
  const [logs, setLogs] = useState<ConsoleEntry[]>([]);
  const [mobilePane, setMobilePane] = useState<'code' | 'preview'>('code');
  const channelIdRef = useRef(`learnity-sandbox-${lessonId}`);

  // Reset when switching lessons
  useEffect(() => {
    const nextTailwind = detectTailwindDefault(technology, codeLanguage);
    setUseTailwind(nextTailwind);
    setActiveTab(detectInitialTab(technology, codeLanguage));
    setHtml(starterHtml ?? getDefaultStarter('html', nextTailwind));
    setCss(starterCss ?? getDefaultStarter('css', nextTailwind));
    setJs(starterJs ?? getDefaultStarter('js', nextTailwind));
    setLogs([]);
    setRunNonce((n) => n + 1);
  }, [lessonId, technology, codeLanguage, starterHtml, starterCss, starterJs]);

  // Listen to console messages from the sandboxed iframe
  useEffect(() => {
    const channelId = channelIdRef.current;
    const handleMessage = (event: MessageEvent) => {
      const data = event.data as {
        channel?: string;
        type?: 'console';
        level?: 'log' | 'warn' | 'error';
        text?: string;
      } | null;
      if (!data || data.channel !== channelId || data.type !== 'console') return;
      setLogs((prev) => [
        ...prev.slice(-49),
        { level: data.level ?? 'log', text: String(data.text ?? '') },
      ]);
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  const srcDoc = useMemo(() => {
    const channelId = channelIdRef.current;
    const tailwindTag = useTailwind
      ? '<script src="https://cdn.tailwindcss.com"></script>'
      : '';
    const safeJs = js.replace(/<\/script>/gi, '<\\/script>');
    return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  ${tailwindTag}
  <style>
    body { margin: 16px; font-family: system-ui, -apple-system, sans-serif; background: #faf8f5; color: #141413; }
    ${css}
  </style>
</head>
<body>
  ${html}
  <script>
    (function() {
      var channel = ${JSON.stringify(channelId)};
      function formatArg(arg) {
        if (typeof arg === 'string') return arg;
        try { return JSON.stringify(arg); } catch (e) { return String(arg); }
      }
      function send(level, args) {
        var text = Array.prototype.slice.call(args).map(formatArg).join(' ');
        window.parent.postMessage({ channel: channel, type: 'console', level: level, text: text }, '*');
      }
      var origLog = console.log;
      var origWarn = console.warn;
      var origErr = console.error;
      console.log = function() { send('log', arguments); origLog.apply(console, arguments); };
      console.warn = function() { send('warn', arguments); origWarn.apply(console, arguments); };
      console.error = function() { send('error', arguments); origErr.apply(console, arguments); };
      window.addEventListener('error', function(ev) {
        send('error', [ev.message || 'Erreur JavaScript']);
      });
    })();
  </script>
  <script>
    try {
      ${safeJs}
    } catch (err) {
      console.error(err && err.message ? err.message : String(err));
    }
  </script>
</body>
</html>`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html, css, js, useTailwind, runNonce]);

  const handleRun = useCallback(() => {
    setLogs([]);
    setRunNonce((n) => n + 1);
    setMobilePane('preview');
  }, []);

  const handleReset = useCallback(() => {
    setHtml(starterHtml ?? getDefaultStarter('html', useTailwind));
    setCss(starterCss ?? getDefaultStarter('css', useTailwind));
    setJs(starterJs ?? getDefaultStarter('js', useTailwind));
    setLogs([]);
    setRunNonce((n) => n + 1);
  }, [starterHtml, starterCss, starterJs, useTailwind]);

  const currentCode = activeTab === 'html' ? html : activeTab === 'css' ? css : js;
  const setCurrentCode = (next: string) => {
    if (activeTab === 'html') setHtml(next);
    else if (activeTab === 'css') setCss(next);
    else setJs(next);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = currentCode.slice(0, start) + '  ' + currentCode.slice(end);
      setCurrentCode(next);
      requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 2;
      });
    } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      handleRun();
    }
  };

  return (
    <div className="rounded-2xl border border-[#E8E5DE] bg-[#FAF8F5] overflow-hidden">
      {/* Sandbox Header */}
      <div className="px-4 py-2.5 bg-[#141413] text-white flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Code2 className="w-4 h-4 text-[#FF5218]" />
          <span className="text-xs font-bold">Bac à sable interactif</span>
          <Badge className="bg-[#262522] text-[#D5D1C8] border border-[#35332F] text-[10px] font-mono">
            HTML · CSS · JS
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setUseTailwind((v) => !v);
              setRunNonce((n) => n + 1);
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer border transition-colors ${
              useTailwind
                ? 'bg-[#FF5218]/20 border-[#FF5218] text-[#FF8A65]'
                : 'bg-[#262522] border-[#35332F] text-[#A6A199] hover:text-white'
            }`}
            title="Activer ou désactiver Tailwind CSS CDN dans l'aperçu"
          >
            <Sparkles className="w-3 h-3" />
            <span>Tailwind {useTailwind ? 'ON' : 'OFF'}</span>
          </button>

          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={handleReset}
            className="h-7 px-2.5 rounded-lg text-[11px] font-semibold text-[#D5D1C8] hover:text-white hover:bg-[#262522] cursor-pointer gap-1"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Réinitialiser</span>
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={handleRun}
            className="h-7 px-3 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-[11px] font-bold cursor-pointer gap-1"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>Exécuter</span>
          </Button>
        </div>
      </div>

      {/* Mobile Pane Toggle */}
      <div className="flex md:hidden border-b border-[#E8E5DE] bg-white">
        <button
          type="button"
          onClick={() => setMobilePane('code')}
          className={`flex-1 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
            mobilePane === 'code'
              ? 'text-[#141413] border-b-2 border-[#FF5218]'
              : 'text-[#6E6B65]'
          }`}
        >
          <Code2 className="w-3.5 h-3.5" />
          <span>Code</span>
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('preview')}
          className={`flex-1 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
            mobilePane === 'preview'
              ? 'text-[#141413] border-b-2 border-[#FF5218]'
              : 'text-[#6E6B65]'
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Aperçu &amp; Console</span>
        </button>
      </div>

      {/* Split Workspace */}
      <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#E8E5DE]">
        {/* Left: Code Tabs + Editor */}
        <div className={`${mobilePane === 'preview' ? 'hidden md:flex' : 'flex'} flex-col bg-[#1A1917]`}>
          <div className="flex items-center justify-between px-3 py-1.5 bg-[#141413] border-b border-[#262522]">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'html', label: 'index.html' },
                  { id: 'css', label: 'style.css' },
                  { id: 'js', label: 'script.js' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold cursor-pointer transition-colors ${
                    activeTab === tab.id
                      ? 'bg-[#262522] text-white'
                      : 'text-[#8D8982] hover:text-[#D5D1C8]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <span className="text-[10px] text-[#6E6B65] hidden sm:inline">Ctrl + Entrée</span>
          </div>

          <textarea
            value={currentCode}
            onChange={(e) => setCurrentCode(e.target.value)}
            onKeyDown={handleKeyDown}
            spellCheck={false}
            aria-label={`Éditeur ${activeTab.toUpperCase()}`}
            className="w-full h-[240px] sm:h-[260px] p-3.5 bg-[#1A1917] text-[#F5F2EC] font-mono text-xs leading-relaxed resize-none focus:outline-none"
          />
        </div>

        {/* Right: Live Preview + Console */}
        <div className={`${mobilePane === 'code' ? 'hidden md:flex' : 'flex'} flex-col bg-white`}>
          <div className="px-3 py-1.5 bg-[#F1EFEA] border-b border-[#E8E5DE] flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#141413] inline-flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-[#FF5218]" />
              <span>Aperçu en direct</span>
            </span>
            {useTailwind && (
              <span className="text-[10px] font-semibold text-[#1D9A56]">Tailwind CSS actif</span>
            )}
          </div>

          <iframe
            key={runNonce}
            title="Aperçu exercice"
            sandbox="allow-scripts"
            srcDoc={srcDoc}
            className="w-full h-[170px] sm:h-[185px] bg-[#FAF8F5] border-0"
          />

          {/* JS Console */}
          <div className="border-t border-[#E8E5DE] bg-[#141413] text-white">
            <div className="px-3 py-1 flex items-center justify-between border-b border-[#262522]">
              <span className="text-[10px] font-mono font-bold text-[#A6A199] inline-flex items-center gap-1.5">
                <Terminal className="w-3 h-3 text-[#FF5218]" />
                <span>Console ({logs.length})</span>
              </span>
              {logs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setLogs([])}
                  className="text-[10px] text-[#8D8982] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-2.5 h-2.5" />
                  <span>Vider</span>
                </button>
              )}
            </div>
            <div className="h-[68px] overflow-y-auto px-3 py-1.5 font-mono text-[11px] space-y-1">
              {logs.length === 0 ? (
                <p className="text-[#6E6B65]">Aucune sortie console pour le moment.</p>
              ) : (
                logs.map((entry, idx) => (
                  <p
                    key={idx}
                    className={
                      entry.level === 'error'
                        ? 'text-red-400'
                        : entry.level === 'warn'
                          ? 'text-amber-300'
                          : 'text-[#4ADE80]'
                    }
                  >
                    &gt; {entry.text}
                  </p>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
