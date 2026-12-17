import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatResourceSize,
  inferResourceType,
  validateResourceUrl,
} from './resource';
import { detectResourceFormat } from '../server/resource-storage';

test('validateResourceUrl allows HTTP/HTTPS and internal resource routes while rejecting unsafe schemes', () => {
  assert.equal(
    validateResourceUrl('https://cdn.learnity.sn/fiche.pdf'),
    'https://cdn.learnity.sn/fiche.pdf'
  );
  assert.equal(
    validateResourceUrl('/api/resources/files/res_123_abcd.zip'),
    '/api/resources/files/res_123_abcd.zip'
  );
  assert.equal(validateResourceUrl('javascript:alert(1)'), null);
  assert.equal(validateResourceUrl('data:application/pdf;base64,AA=='), null);
  assert.equal(validateResourceUrl('/api/resources/files/../secret.pdf'), null);
});

test('inferResourceType and formatResourceSize handle PDF, ZIP, and source code files', () => {
  assert.equal(inferResourceType('fiche-react.pdf'), 'pdf');
  assert.equal(inferResourceType('https://github.com/org/repo/archive.zip'), 'zip');
  assert.equal(inferResourceType('App.tsx'), 'code');
  assert.equal(inferResourceType('schema.sql'), 'code');
  assert.equal(formatResourceSize(512), '512 o');
  assert.equal(formatResourceSize(420 * 1024), '420 Ko');
  assert.equal(formatResourceSize(2.5 * 1024 * 1024), '2,5 Mo');
});

test('detectResourceFormat validates PDF/ZIP magic bytes and rejects binary payloads disguised as source code', () => {
  const pdf = Buffer.from('%PDF-1.7\n...');
  assert.deepEqual(detectResourceFormat(pdf, 'guide.pdf', 'application/pdf'), {
    ext: '.pdf',
    contentType: 'application/pdf',
    type: 'pdf',
  });

  const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
  assert.deepEqual(detectResourceFormat(zip, 'starter.zip', 'application/zip'), {
    ext: '.zip',
    contentType: 'application/zip',
    type: 'zip',
  });

  const code = Buffer.from('export const x = 42;\n', 'utf8');
  assert.deepEqual(detectResourceFormat(code, 'index.ts', 'text/typescript'), {
    ext: '.ts',
    contentType: 'text/plain; charset=utf-8',
    type: 'code',
  });

  const fakeBinaryAsTs = Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x00, 0x01]);
  assert.equal(detectResourceFormat(fakeBinaryAsTs, 'evil.ts', 'text/plain'), null);

  const fakeHtmlAsPdf = Buffer.from('<html><script>alert(1)</script></html>');
  assert.equal(detectResourceFormat(fakeHtmlAsPdf, 'fake.pdf', 'application/pdf'), null);
});
