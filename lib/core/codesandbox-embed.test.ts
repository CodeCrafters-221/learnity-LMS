import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeExternalSandboxUrl } from './codesandbox-embed.ts';

test('normalizes CodeSandbox Devbox and Sandbox URLs', () => {
  const devbox = normalizeExternalSandboxUrl(
    'https://codesandbox.io/p/devbox/nextjs-learnity-starter-abc123'
  );
  assert.ok(devbox);
  assert.equal(devbox.provider, 'codesandbox');
  assert.equal(devbox.label, 'CodeSandbox Devbox');
  assert.equal(
    devbox.openUrl,
    'https://codesandbox.io/p/devbox/nextjs-learnity-starter-abc123'
  );
  assert.ok(devbox.embedUrl.includes('embed=1'));

  const legacy = normalizeExternalSandboxUrl('https://codesandbox.io/s/react-demo-xyz');
  assert.ok(legacy);
  assert.equal(legacy.openUrl, 'https://codesandbox.io/s/react-demo-xyz');
  assert.ok(legacy.embedUrl.startsWith('https://codesandbox.io/embed/react-demo-xyz'));
});

test('converts GitHub repository and branch URLs into CodeSandbox Cloud Devboxes', () => {
  const repo = normalizeExternalSandboxUrl(
    'https://github.com/learnity/nextjs-app-starter'
  );
  assert.ok(repo);
  assert.equal(repo.provider, 'codesandbox');
  assert.equal(repo.label, 'CodeSandbox · GitHub');
  assert.equal(
    repo.openUrl,
    'https://codesandbox.io/p/github/learnity/nextjs-app-starter'
  );
  assert.ok(repo.embedUrl.includes('embed=1'));

  const branch = normalizeExternalSandboxUrl(
    'https://github.com/learnity/nextjs-app-starter/tree/exo-01'
  );
  assert.ok(branch);
  assert.equal(
    branch.openUrl,
    'https://codesandbox.io/p/github/learnity/nextjs-app-starter/tree/exo-01'
  );
});

test('supports StackBlitz URLs and rejects unsafe or unknown hosts', () => {
  const sb = normalizeExternalSandboxUrl('https://stackblitz.com/edit/nextjs-demo');
  assert.ok(sb);
  assert.equal(sb.provider, 'stackblitz');
  assert.ok(sb.embedUrl.includes('embed=1'));

  assert.equal(normalizeExternalSandboxUrl('http://codesandbox.io/p/devbox/abc'), null);
  assert.equal(normalizeExternalSandboxUrl('https://evil.example.com/embed/123'), null);
  assert.equal(normalizeExternalSandboxUrl('javascript:alert(1)'), null);
  assert.equal(normalizeExternalSandboxUrl(''), null);
});
