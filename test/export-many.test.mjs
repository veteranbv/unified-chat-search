import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from 'jszip';
import { claudeChat, openApp } from './load-app.mjs';

const chat = (id, name) => ({ ...claudeChat(id, `text of ${id}`), name });

/** Exports these chats and returns the downloads. A ZIP is returned as its files. */
async function exported(chats, options) {
  const { window, downloads } = openApp(chats);
  const { UCS } = window;
  const all = chats.map((item) => UCS.state.conversationMap.get(`claude-${item.uuid}`));
  await UCS.exportConversations(all, options);
  const [{ fileName, blob }] = downloads;
  const bytes = await new Promise((resolve) => {
    const reader = new window.FileReader();
    reader.onload = () => resolve(Buffer.from(reader.result));
    reader.readAsArrayBuffer(blob);
  });
  const files = {};
  if (fileName.endsWith('.zip')) {
    const { files: entries } = await JSZip.loadAsync(bytes);
    for (const [name, entry] of Object.entries(entries)) {
      files[name] = await entry.async('string');
    }
  }
  return { count: downloads.length, fileName, files, text: bytes.toString('utf8'), notice: UCS.elements.notificationBar.textContent };
}

const separate = (prefix) => ({ mode: 'separate', prefix });
const stamp = '\\d{4}-\\d\\d-\\d\\d-\\d\\d-\\d\\d-\\d\\d';

test('separate files of many chats come as one zip with every chat', async () => {
  const chats = Array.from({ length: 25 }, (_, index) => chat(`c${index}`, `Chat ${index}`));
  const { count, fileName, files, notice } = await exported(chats, separate(''));
  assert.equal(count, 1);
  assert.match(fileName, new RegExp(`^conversations-${stamp}\\.zip$`));
  assert.equal(Object.keys(files).length, 25);
  assert.match(files['chat-24.md'], /^# Chat 24\n[^]*text of c24$/);
  assert.equal(notice, 'Chats exported');
});

test('chats with the same title keep their own file', async () => {
  const { files } = await exported([chat('a', 'Plan'), chat('b', 'plan!'), chat('c', 'Plan 2'), chat('d', 'Plan')], separate('Team-'));
  assert.deepEqual(Object.keys(files), ['Team-plan.md', 'Team-plan-2.md', 'Team-plan-2-2.md', 'Team-plan-3.md']);
  assert.match(files['Team-plan-3.md'], /text of d/);
});

test('one chat is saved as a markdown file', async () => {
  const { fileName, text } = await exported([chat('a', 'Plan')], separate('Team-'));
  assert.equal(fileName, 'Team-plan.md');
  assert.match(text, /^# Plan\n/);
});

test('file names keep letters of every language', async () => {
  const names = { 'Résumé für Zoë': 'résumé-für-zoë', '旅行の計画 2026': '旅行の計画-2026', 'हिन्दी में': 'हिन्दी-में', 'Cafe\u0301': 'café', '../a\\b:c?': 'a-b-c', '🎉': 'conversation' };
  for (const [title, name] of Object.entries(names)) {
    assert.equal((await exported([chat('a', title)], separate(''))).fileName, `${name}.md`);
  }
  assert.equal((await exported([chat('a', 'x')], separate('Büro_1- /'))).fileName, 'Büro_1-x.md');
  assert.equal((await exported([chat('a', '計'.repeat(200))], separate(''))).fileName, `${'計'.repeat(60)}.md`);
  assert.equal((await exported([chat('a', `${'x'.repeat(119)} yz`)], separate(''))).fileName, `${'x'.repeat(119)}.md`);
});

test('the name of a combined file has one dash after the prefix', async () => {
  const chats = [chat('a', 'A'), chat('b', 'B')];
  assert.match((await exported(chats, { mode: 'combined', prefix: 'Team-' })).fileName, new RegExp(`^Team-${stamp}\\.md$`));
  assert.match((await exported(chats, separate('Team-'))).fileName, new RegExp(`^Team-${stamp}\\.zip$`));
});

test('a zip that cannot be made is reported', async () => {
  const { window, downloads } = openApp([chat('a', 'A'), chat('b', 'B')]);
  window.JSZip.prototype.generateAsync = async () => {
    throw new Error('out of memory');
  };
  await window.UCS.exportConversations(window.UCS.state.conversations, separate(''));
  assert.equal(downloads.length, 0);
  assert.equal(window.UCS.elements.notificationBar.textContent, 'The chats could not be exported: out of memory');
  assert.equal(window.UCS.elements.notificationBar.classList.contains('error'), true);
});
