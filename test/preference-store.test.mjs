import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { loadApp, repoRoot } from './load-app.mjs';

test('persistPreference stores objects as json', () => {
  const { window } = loadApp();
  window.UCS.persistPreference('ucs.test.scopes', { scopeTitles: false, exact: true });
  assert.equal(
    window.localStorage.getItem('ucs.test.scopes'),
    '{"scopeTitles":false,"exact":true}',
    'persistPreference must JSON.stringify objects. String(object) is [object Object], which is why the other preference writers call localStorage.setItem themselves.'
  );
});

test('localStorage.setItem lives only in persistPreference', () => {
  const source = fs.readFileSync(path.join(repoRoot(), 'index.html'), 'utf8');
  const writes = source.match(/localStorage\.setItem/g) || [];
  assert.equal(
    writes.length,
    1,
    `write localStorage only in persistPreference. localStorage.setItem appears ${writes.length} times.`
  );
  assert.equal(source.includes('fail silently'), false);
  assert.equal(source.includes('ignore storage'), false);
  assert.equal(source.includes('ignore malformed preference'), false);
});

test('a boolean preference still restores', () => {
  const { window } = loadApp();
  window.UCS.persistPreference('ucs.pref.darkMode', true);
  window.UCS.state.preferences.darkMode = false;
  window.UCS.restorePreferences();
  assert.equal(window.UCS.state.preferences.darkMode, true);
});

test('search scopes round-trip and a broken value does not throw', () => {
  const { window } = loadApp();
  window.UCS.state.search.scopeTitles = false;
  window.UCS.state.search.scopeMessages = true;
  window.UCS.state.search.exact = true;
  window.UCS.persistSearchScopes();
  window.UCS.state.search.scopeTitles = true;
  window.UCS.state.search.exact = false;
  window.UCS.restorePreferences();
  assert.equal(window.UCS.state.search.scopeTitles, false);
  assert.equal(window.UCS.state.search.exact, true);

  window.localStorage.setItem('ucs.state.searchScopes', '{');
  window.localStorage.setItem('ucs.pref.sidebarCollapse', '{');
  assert.doesNotThrow(() => window.UCS.restorePreferences());
});
