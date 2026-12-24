import test from 'node:test';
import assert from 'node:assert/strict';
import LZString from 'lz-string';
import {
  buildCodeSandboxFiles,
  encodeCodeSandboxParameters,
} from './codesandbox-export.ts';

test('buildCodeSandboxFiles produces a valid React CodeSandbox project with Tailwind', () => {
  const files = buildCodeSandboxFiles({
    runtime: 'react-sandpack',
    projectFolder: 'react-zero-app',
    useTailwind: true,
    files: [
      {
        path: 'App.jsx',
        language: 'jsx',
        content: `import { Sparkles } from 'lucide-react';\nexport default function App() { return <h1><Sparkles /> Bonjour</h1>; }`,
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        path: 'styles.css',
        language: 'css',
        content: 'body { color: #141413; }',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
  });

  assert.ok(files['package.json']);
  const pkg = files['package.json'].content as {
    dependencies: Record<string, string>;
  };
  assert.ok(pkg.dependencies.react);
  assert.ok(pkg.dependencies['react-dom']);
  assert.equal(pkg.dependencies['lucide-react'], 'latest');
  assert.ok(files['public/index.html']);
  assert.ok(String(files['public/index.html'].content).includes('cdn.tailwindcss.com'));
  assert.ok(files['src/index.js']);
  assert.ok(files['src/App.jsx']);
  assert.ok(files['src/styles.css']);

  const encoded = encodeCodeSandboxParameters(files);
  assert.ok(encoded.length > 20);
  assert.equal(/[+/=]/.test(encoded), false, 'URL-safe base64 encoding');

  // Round-trip decompression verifies payload integrity
  const restoredBase64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const decoded = JSON.parse(
    LZString.decompressFromBase64(restoredBase64) ?? '{}'
  ) as { files?: Record<string, unknown> };
  assert.ok(decoded.files?.['src/App.jsx']);
});

test('buildCodeSandboxFiles produces a valid static HTML/CSS/JS CodeSandbox project', () => {
  const files = buildCodeSandboxFiles({
    runtime: 'web-static',
    projectFolder: 'projet-cora',
    useTailwind: false,
    files: [
      {
        path: 'index.html',
        language: 'html',
        content: '<!DOCTYPE html><html><body><h1>Cora</h1></body></html>',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        path: 'style.css',
        language: 'css',
        content: 'h1 { color: orange; }',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
  });

  assert.ok(files['index.html']);
  assert.ok(files['style.css']);
  assert.ok(files['sandbox.config.json']);
  assert.equal(
    String(files['index.html'].content).includes('cdn.tailwindcss.com'),
    false
  );
});

test('buildCodeSandboxFiles produces a complete Next.js App Router project', () => {
  const files = buildCodeSandboxFiles({
    runtime: 'nextjs-sandbox',
    projectFolder: 'nextjs-app-router',
    useTailwind: true,
    files: [
      {
        path: 'app/page.tsx',
        language: 'tsx',
        content: 'export default function Page() { return <h1>Next.js</h1>; }',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
  });

  assert.ok(files['package.json']);
  const pkg = files['package.json'].content as {
    dependencies: Record<string, string>;
    scripts: Record<string, string>;
  };
  assert.ok(pkg.dependencies.next);
  assert.equal(pkg.scripts.dev, 'next dev');
  assert.ok(files['next.config.mjs']);
  assert.ok(files['tsconfig.json']);
  assert.ok(files['app/layout.tsx']);
  assert.ok(files['app/globals.css']);
  assert.ok(files['app/page.tsx']);
});
