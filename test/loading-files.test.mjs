import assert from 'node:assert/strict';
import test from 'node:test';
import { claudeChat, loadApp } from './load-app.mjs';

/** The app with helpers that load files, remove them and read what is on the page. */
function start(options) {
  const { window } = loadApp(options);
  const { UCS, document } = window;
  const timers = [];
  window.setTimeout = (callback, delay) => timers.push({ callback, delay, active: true });
  window.clearTimeout = (id) => {
    if (timers[id - 1]) {
      timers[id - 1].active = false;
    }
  };
  const file = (name, chats) => new window.File([typeof chats === 'string' ? chats : JSON.stringify(chats)], name);
  const texts = (selector) => [...document.querySelectorAll(selector)].map((node) => node.textContent.trim());
  const cards = () => texts('.conversation-card').length;
  return {
    document,
    file,
    timers,
    content: UCS.elements.conversationContent,
    state: UCS.state,
    load: (name, chats) => UCS.ingestFiles([file(name, chats)]),
    loadAll: (...files) => UCS.ingestFiles(files),
    remove: (name) => document.querySelector(`.remove-file[aria-label$="${name}"]`).click(),
    open: (uid) => UCS.renderConversation(uid),
    files: () => texts('.file-chip span'),
    cards,
    /** Sends a drag event to the chat list and tells whether the page took it. */
    send(type, dataTransfer) {
      const event = new window.Event(type, { bubbles: true, cancelable: true });
      event.dataTransfer = dataTransfer;
      document.getElementById('conversation-list').dispatchEvent(event);
      return event.defaultPrevented;
    },
    async untilCards(count) {
      for (let tries = 0; tries < 100 && cards() < count; tries += 1) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    },
    title: () => document.getElementById('conversation-title').textContent,
    shown: () => texts('.message-content'),
    notice: () => [UCS.elements.notificationBar.textContent, UCS.elements.notificationBar.classList.contains('error')]
  };
}

const version = (id, day, ...contents) => ({ ...claudeChat(id, ...contents), updated_at: `2026-02-${day}T00:00:00Z` });

test('the app works when the browser blocks storage', async () => {
  const app = start({ blockStorage: true });
  // dropped, because the page only listens when its start went well
  app.send('drop', { types: ['Files'], files: [app.file('a.json', [version('One', '01', 'hello')])] });
  await app.untilCards(1);
  assert.equal(app.cards(), 1);
  assert.deepEqual(app.shown(), ['hello']);
});

test('the version of a chat that was updated last is shown', async () => {
  const older = version('Trip', '01', 'first');
  const newer = version('Trip', '02', 'first', 'second');
  for (const order of [[older, newer], [newer, older]]) {
    const app = start();
    await app.load('a.json', [order[0]]);
    await app.load('b.json', [order[1]]);
    assert.equal(app.cards(), 1);
    assert.deepEqual(app.shown(), ['first', 'second']);
    assert.deepEqual(app.notice(), [order[1] === newer ? '1 conversations added' : 'No new conversations', false]);
  }
});

test('a chat stays as long as one loaded file has it', async () => {
  const app = start();
  await app.load('old.json', [version('Trip', '01', 'first'), version('Only old', '01', 'x')]);
  await app.load('new.json', [version('Trip', '02', 'first', 'second')]);
  app.open('claude-Trip');
  app.state.selectedIds.add('claude-Trip').add('claude-Only old');
  assert.deepEqual(app.files(), ['old.json · 2 chats · 2 Claude', 'new.json · 1 chats · 1 Claude']);
  app.remove('new.json');
  assert.equal(app.cards(), 2);
  assert.deepEqual(app.shown(), ['first']);
  assert.deepEqual([...app.state.selectedIds], ['claude-Trip', 'claude-Only old']);
  app.remove('old.json');
  assert.equal(app.cards(), 0);
  assert.equal(app.state.selectedIds.size, 0);
  assert.equal(app.state.scrollPositions.size, 0);
});

test('nothing of a removed chat stays on the page', async () => {
  const app = start();
  await app.load('a.json', [version('One', '01', 'a')]);
  await app.load('b.json', [version('Two', '02', 'b')]);
  assert.equal(app.title(), 'One');
  app.remove('a.json');
  assert.equal(app.title(), 'Two');
  assert.deepEqual(app.shown(), ['b']);
  assert.equal(app.state.scrollPositions.has('claude-One'), false);
  app.remove('b.json');
  assert.equal(app.title(), 'Select a conversation');
  assert.equal(app.document.getElementById('conversation-meta').textContent, '');
  assert.equal(app.document.getElementById('export-current').disabled, true);
});

test('loading another file does not move the open chat', async () => {
  const app = start();
  await app.load('a.json', [version('One', '01', 'a')]);
  const message = app.content.querySelector('.message');
  await app.load('b.json', [version('Two', '02', 'b')]);
  assert.equal(app.cards(), 2);
  assert.equal(app.content.querySelector('.message'), message);
});

test('the notice says what was loaded and why the rest was not', async () => {
  const app = start();
  await app.loadAll(app.file('good.json', [version('One', '01', 'a'), { x: 1 }]), app.file('bad.json', '{'), app.file('empty.json', '[]'));
  const [text, isError] = app.notice();
  assert.match(text, /^1 conversations added\. Not loaded: good\.json: Unrecognized conversation format at index 1 · bad\.json: .*JSON.* · empty\.json: No conversations found$/);
  assert.equal(isError, true);
  assert.equal(app.files().length, 1);

  await app.load('many.json', [1, 2, 3, 4, 5]);
  assert.match(app.notice()[0], /^Not loaded: many\.json: .* at index 0 · .* at index 1 · .* at index 2 · \+2 more$/);
});

test('the page says so when its scripts did not load', async () => {
  for (const name of ['Fuse', 'marked']) {
    const app = start();
    const { defaultView } = app.document;
    const script = defaultView[name];
    defaultView[name] = undefined;
    await app.load('a.json', [version('One', '01', 'a')]);
    assert.match(app.notice()[0], /cdn\.jsdelivr\.net/);
    assert.equal(app.notice()[1], true);
    assert.equal(app.timers.length, 0, 'the notice stays');
    assert.equal(app.document.getElementById('upload-screen').hidden, false);
    assert.equal(app.document.querySelector('.active'), null, 'nothing is loading');
    assert.equal(app.files().length, 0);

    defaultView[name] = script;
    await app.load('a.json', [version('One', '01', 'a')]);
    assert.deepEqual(app.notice(), ['1 conversations added', false]);
  }
});

test('an older notice does not hide a newer one', async () => {
  const app = start();
  await app.load('bad.json', '{');
  await app.load('good.json', [version('One', '01', 'a')]);
  const active = app.timers.filter((timer) => timer.active && timer.delay >= 3000);
  assert.equal(active.length, 1);
  assert.deepEqual(app.notice(), ['1 conversations added', false]);
  active[0].callback();
  assert.equal(app.document.getElementById('notification-bar').hidden, true);
});

test('files can be dropped anywhere, other drags are left alone', async () => {
  const app = start();
  await app.load('a.json', [version('One', '01', 'a')]);
  const { send } = app;
  const upload = app.document.getElementById('upload-screen');
  assert.equal(send('dragover', { types: ['text/plain'], files: [] }), false);
  assert.equal(send('drop', { types: ['text/plain'], files: [] }), false);
  assert.equal(upload.classList.contains('dragging'), false);
  assert.equal(send('dragover', { types: ['Files'], files: [] }), true);
  assert.equal(upload.classList.contains('dragging'), true);
  send('dragleave', { types: ['Files'], files: [] });
  assert.equal(upload.classList.contains('dragging'), false);
  send('dragover', { types: ['Files'], files: [] });
  assert.equal(send('drop', { types: ['Files'], files: [app.file('b.json', [version('Two', '02', 'b')])] }), true);
  assert.equal(upload.classList.contains('dragging'), false);
  await app.untilCards(2);
  assert.equal(app.cards(), 2);
});
