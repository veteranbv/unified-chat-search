import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { loadApp, repoRoot } from './load-app.mjs';

test('interface strings are read through getStrings', () => {
  const source = fs.readFileSync(path.join(repoRoot(), 'index.html'), 'utf8');
  const matches = source.match(/TRANSLATIONS\[/g) || [];
  assert.equal(
    matches.length,
    1,
    `use getStrings() for interface strings. TRANSLATIONS[ appears ${matches.length} times. Only getStrings() may index that table.`
  );
});

test('the upload screen still shows the English title', () => {
  const { window } = loadApp();
  assert.equal(
    window.document.getElementById('upload-title').textContent,
    'Search All Your AI Conversations'
  );
});
