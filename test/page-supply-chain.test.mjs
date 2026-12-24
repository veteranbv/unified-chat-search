import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { cdnScripts, repoRoot } from './load-app.mjs';

const { document } = new JSDOM(fs.readFileSync(path.join(repoRoot(), 'index.html'), 'utf8')).window;
const scripts = [...document.scripts];
const external = scripts.filter((script) => script.hasAttribute('src'));
const inline = scripts.filter((script) => !script.hasAttribute('src'));

test('every CDN script names an exact version and carries an integrity hash', () => {
  assert.equal(external.length, 3);
  for (const script of external) {
    const src = script.getAttribute('src');
    assert.match(src, /^https:\/\/cdn\.jsdelivr\.net\/npm\/[a-z.]+@\d+\.\d+\.\d+\/.+\.js$/);
    assert.match(script.getAttribute('integrity') || '', /^sha384-[A-Za-z0-9+/]{64}$/, src);
    assert.equal(script.getAttribute('crossorigin'), 'anonymous', src);
  }
});

test('the tests run the same library files as the page', () => {
  const scriptsOnDisk = cdnScripts();
  assert.equal(scriptsOnDisk.length, 3);
  for (const { source, integrity } of scriptsOnDisk) {
    assert.equal(`sha384-${createHash('sha384').update(source).digest('base64')}`, integrity);
  }
});

test('the content security policy allows only the scripts this page ships', () => {
  const meta = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
  assert.ok(meta, 'no Content-Security-Policy meta tag');
  const firstLoad = document.querySelector('link, script, style');
  assert.ok(meta.compareDocumentPosition(firstLoad) & 4, 'the policy must come before anything it governs');
  const policy = new Map(meta.content.split(';').map((part) => {
    const [name, ...sources] = part.trim().split(/\s+/);
    return [name, sources];
  }));
  assert.deepEqual(policy.get('default-src'), ["'none'"]);
  assert.deepEqual(policy.get('base-uri'), ["'none'"]);
  assert.deepEqual(policy.get('form-action'), ["'none'"]);
  // After an edit to the inline script, copy the new hash from this failure into index.html.
  const hashes = inline.map((script) => `'sha256-${createHash('sha256').update(script.textContent).digest('base64')}'`);
  assert.deepEqual(policy.get('script-src'), [...hashes, ...external.map((script) => script.src)]);
});
