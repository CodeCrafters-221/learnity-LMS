import LZString from 'lz-string';
import type {
  CoursePracticeRuntime,
  CourseWorkspaceFile,
} from './lab-types';

export interface CodeSandboxFileEntry {
  content: string | Record<string, unknown>;
  isBinary?: boolean;
}

export type CodeSandboxFilesMap = Record<string, CodeSandboxFileEntry>;

const TAILWIND_CDN_SCRIPT = '<script src="https://cdn.tailwindcss.com"></script>';

/**
 * Compresses a CodeSandbox Define API payload using the official LZString URL-safe Base64 format.
 * Compatible with https://codesandbox.io/api/v1/sandboxes/define
 */
export function encodeCodeSandboxParameters(files: CodeSandboxFilesMap): string {
  const json = JSON.stringify({ files });
  return LZString.compressToBase64(json)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function injectTailwindIntoHtml(html: string): string {
  if (!html.trim()) return html;
  if (/cdn\.tailwindcss\.com/i.test(html)) return html;
  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, `  ${TAILWIND_CDN_SCRIPT}\n</head>`);
  }
  return `${TAILWIND_CDN_SCRIPT}\n${html}`;
}

function detectExtraReactDependencies(
  files: CourseWorkspaceFile[]
): Record<string, string> {
  const deps: Record<string, string> = {};
  const joined = files
    .filter((f) => f.language !== 'css' && f.language !== 'html')
    .map((f) => f.content)
    .join('\n');

  if (/from\s+['"]lucide-react['"]/.test(joined)) {
    deps['lucide-react'] = 'latest';
  }
  if (/from\s+['"]clsx['"]/.test(joined)) {
    deps.clsx = 'latest';
  }
  return deps;
}

function normalizeRelativePath(path: string): string {
  return path.replace(/^\/+/, '');
}

/**
 * Converts a Learnity course workspace into a CodeSandbox Define API `files` map.
 * Supports 'web-static' (HTML/CSS/JS/TS), 'react-sandpack' (React JSX/TSX),
 * and 'nextjs-sandbox' (Next.js App Router).
 */
export function buildCodeSandboxFiles(params: {
  files: CourseWorkspaceFile[];
  runtime: CoursePracticeRuntime;
  projectFolder: string;
  useTailwind: boolean;
}): CodeSandboxFilesMap {
  const safeName =
    params.projectFolder
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, '-')
      .replace(/^-+|-+$/g, '') || 'learnity-atelier';

  if (params.runtime === 'nextjs-sandbox') {
    const extraDeps = detectExtraReactDependencies(params.files);
    const out: CodeSandboxFilesMap = {};

    const hasPackageJson = params.files.some(
      (f) => normalizeRelativePath(f.path).toLowerCase() === 'package.json'
    );
    if (!hasPackageJson) {
      out['package.json'] = {
        content: {
          name: safeName,
          version: '1.0.0',
          private: true,
          scripts: {
            dev: 'next dev',
            build: 'next build',
            start: 'next start',
          },
          dependencies: {
            next: '^15.1.0',
            react: '^19.0.0',
            'react-dom': '^19.0.0',
            ...extraDeps,
          },
          devDependencies: {
            typescript: '^5.7.0',
            '@types/node': '^22.0.0',
            '@types/react': '^19.0.0',
            '@types/react-dom': '^19.0.0',
          },
        },
      };
    }

    out['next.config.mjs'] = {
      content: `/** @type {import('next').NextConfig} */\nconst nextConfig = {};\n\nexport default nextConfig;\n`,
    };

    out['tsconfig.json'] = {
      content: {
        compilerOptions: {
          target: 'ES2017',
          lib: ['dom', 'dom.iterable', 'esnext'],
          allowJs: true,
          skipLibCheck: true,
          strict: false,
          noEmit: true,
          esModuleInterop: true,
          module: 'esnext',
          moduleResolution: 'bundler',
          resolveJsonModule: true,
          isolatedModules: true,
          jsx: 'preserve',
          incremental: true,
          plugins: [{ name: 'next' }],
        },
        include: ['next-env.d.ts', '**/*.ts', '**/*.tsx'],
        exclude: ['node_modules'],
      },
    };

    const hasLayout = params.files.some((f) =>
      /^app\/layout\.(tsx|jsx|ts|js)$/i.test(normalizeRelativePath(f.path))
    );
    if (!hasLayout) {
      const tailwindHead = params.useTailwind
        ? `\n      <head>\n        <script src="https://cdn.tailwindcss.com" async />\n      </head>`
        : '';
      out['app/layout.tsx'] = {
        content: `import './globals.css';\n\nexport default function RootLayout({ children }: { children: React.ReactNode }) {\n  return (\n    <html lang="fr">${tailwindHead}\n      <body>{children}</body>\n    </html>\n  );\n}\n`,
      };
    }

    const hasGlobalsCss = params.files.some((f) =>
      /^app\/globals\.css$/i.test(normalizeRelativePath(f.path))
    );
    if (!hasGlobalsCss) {
      out['app/globals.css'] = {
        content: `body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }\n`,
      };
    }

    for (const file of params.files) {
      const rel = normalizeRelativePath(file.path);
      out[rel] = { content: file.content };
    }

    return out;
  }

  if (params.runtime === 'react-sandpack') {
    const useTs = params.files.some(
      (f) => f.language === 'tsx' || f.language === 'typescript'
    );
    const extraDeps = detectExtraReactDependencies(params.files);
    const out: CodeSandboxFilesMap = {};

    const hasPackageJson = params.files.some(
      (f) => normalizeRelativePath(f.path).toLowerCase() === 'package.json'
    );
    if (!hasPackageJson) {
      const dependencies: Record<string, string> = {
        react: '^18.3.1',
        'react-dom': '^18.3.1',
        'react-scripts': '^5.0.1',
        ...extraDeps,
      };
      const devDependencies: Record<string, string> = useTs
        ? {
            typescript: '^5.5.0',
            '@types/react': '^18.3.0',
            '@types/react-dom': '^18.3.0',
          }
        : {};

      out['package.json'] = {
        content: {
          name: safeName,
          version: '1.0.0',
          private: true,
          main: useTs ? 'src/index.tsx' : 'src/index.js',
          dependencies,
          ...(useTs ? { devDependencies } : {}),
          scripts: {
            start: 'react-scripts start',
            build: 'react-scripts build',
          },
        },
      };
    }

    if (useTs) {
      out['tsconfig.json'] = {
        content: {
          compilerOptions: {
            target: 'es2020',
            lib: ['dom', 'dom.iterable', 'esnext'],
            allowJs: true,
            skipLibCheck: true,
            esModuleInterop: true,
            strict: false,
            jsx: 'react-jsx',
          },
          include: ['src'],
        },
      };
    }

    const htmlFile = params.files.find(
      (f) =>
        normalizeRelativePath(f.path).toLowerCase() === 'index.html' ||
        normalizeRelativePath(f.path).toLowerCase() === 'public/index.html'
    );

    const baseHtml =
      htmlFile?.content ??
      `<!DOCTYPE html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${safeName} · Learnity</title>
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>`;

    out['public/index.html'] = {
      content: params.useTailwind ? injectTailwindIntoHtml(baseHtml) : baseHtml,
    };

    const hasIndexEntry = params.files.some((f) =>
      /^(src\/)?index\.(js|jsx|ts|tsx)$/i.test(normalizeRelativePath(f.path))
    );
    const appFile = params.files.find((f) =>
      /^(src\/)?app\.(js|jsx|ts|tsx)$/i.test(normalizeRelativePath(f.path))
    );
    const appImportBase = appFile
      ? normalizeRelativePath(appFile.path)
          .replace(/^src\//i, '')
          .replace(/\.(js|jsx|ts|tsx)$/i, '')
      : 'App';

    if (!hasIndexEntry) {
      const entryFileName = useTs ? 'src/index.tsx' : 'src/index.js';
      out[entryFileName] = {
        content: `import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './${appImportBase}';

const rootElement = document.getElementById('root')${useTs ? '!' : ''};
createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>
);
`,
      };
    }

    for (const file of params.files) {
      const rel = normalizeRelativePath(file.path);
      if (rel.toLowerCase() === 'index.html' || rel.toLowerCase() === 'public/index.html') {
        continue;
      }
      if (rel.toLowerCase() === 'package.json') {
        out['package.json'] = { content: file.content };
        continue;
      }
      const targetPath = rel.startsWith('src/') ? rel : `src/${rel}`;
      out[targetPath] = { content: file.content };
    }

    return out;
  }

  // Static HTML/CSS/JS/TS project
  const out: CodeSandboxFilesMap = {};
  for (const file of params.files) {
    const rel = normalizeRelativePath(file.path);
    const content =
      file.language === 'html' && params.useTailwind
        ? injectTailwindIntoHtml(file.content)
        : file.content;
    out[rel] = { content };
  }

  if (!out['sandbox.config.json']) {
    out['sandbox.config.json'] = {
      content: {
        template: 'static',
      },
    };
  }

  return out;
}

/**
 * Opens the current workspace directly in a new CodeSandbox tab via the Define API (POST).
 * Uses a hidden form POST so even large multi-file projects never hit URL length limits.
 */
export function openWorkspaceInCodeSandbox(params: {
  files: CourseWorkspaceFile[];
  runtime: CoursePracticeRuntime;
  projectFolder: string;
  useTailwind: boolean;
}): void {
  if (typeof document === 'undefined') return;

  const csbFiles = buildCodeSandboxFiles(params);
  const parameters = encodeCodeSandboxParameters(csbFiles);

  const form = document.createElement('form');
  form.method = 'POST';
  form.action = 'https://codesandbox.io/api/v1/sandboxes/define';
  form.target = '_blank';
  form.style.display = 'none';

  const input = document.createElement('input');
  input.type = 'hidden';
  input.name = 'parameters';
  input.value = parameters;
  form.appendChild(input);

  document.body.appendChild(form);
  form.submit();
  document.body.removeChild(form);
}
