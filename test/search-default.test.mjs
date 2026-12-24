import assert from 'node:assert/strict';
import test from 'node:test';
import { claudeChat, loadApp } from './load-app.mjs';

const SCOPES = 'ucs.state.searchScopes';

function appWithChats() {
  const app = loadApp();
  const { UCS } = app.window;
  // The fuzzy search takes "postures" for "postgres".
  const chats = [claudeChat('Yoga', 'three postures for the back'), claudeChat('Database', 'Tune Postgres indexes')];
  const { conversations, providerCounts } = UCS.parseFileContent(JSON.stringify(chats), 'export.json');
  UCS.addConversationsToState(conversations, 'file', 'export.json', providerCounts);
  const search = (query) => {
    UCS.state.search.query = query;
    UCS.applySearch();
    return Array.from(UCS.state.search.results, (chat) => chat.title).sort();
  };
  return { ...app, search };
}

test('a new visitor gets only chats that contain the search text', () => {
  const { window, search } = appWithChats();
  assert.equal(window.UCS.elements.scopeExact.checked, true, 'the box shows what the search does');
  assert.deepEqual(search('postgres'), ['Database']);
  assert.deepEqual(search('TUNE postgres'), ['Database'], 'upper and lower case do not matter');
  assert.deepEqual(search('indexes Tune'), [], 'the words must be in this order');
});

test('turning Exact match off brings close matches back and is remembered', () => {
  const { window, search } = appWithChats();
  const { UCS } = window;
  UCS.elements.scopeExact.click();
  assert.deepEqual(search('postgres'), ['Database', 'Yoga']);
  assert.equal(JSON.parse(window.localStorage.getItem(SCOPES)).exact, false);
});

test('a saved choice wins over the default', () => {
  const { window } = loadApp();
  const { UCS } = window;
  for (const [saved, exact] of [
    ['{"scopeTitles":true,"scopeMessages":true,"exact":false}', false],
    ['{"scopeTitles":true,"scopeMessages":true,"exact":true}', true],
    ['{"scopeTitles":true}', true],
    ['not json', true]
  ]) {
    UCS.state.search.exact = true;
    window.localStorage.setItem(SCOPES, saved);
    UCS.restorePreferences();
    assert.equal(UCS.state.search.exact, exact, saved);
  }
});
