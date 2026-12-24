import assert from 'node:assert/strict';
import test from 'node:test';
import { loadApp } from './load-app.mjs';

const message = (id, parent, createTime) => ({
  id,
  parent,
  children: [],
  message: { id, author: { role: 'user' }, create_time: createTime, content: { parts: [`text ${id}`] } }
});

// Import through the real file input, so the render path runs too.
async function importConversation(createTime) {
  const { window } = loadApp();
  window.marked = { parse: (text) => text };
  window.Fuse = class {};
  const payload = [{
    conversation_id: 'c1',
    title: 'Range test',
    create_time: 1735700000,
    current_node: 'b',
    mapping: { a: message('a', null, 1735700000), b: message('b', 'a', createTime) }
  }];
  const input = window.document.getElementById('file-input');
  const file = new window.File([JSON.stringify(payload)], 'conversations.json');
  Object.defineProperty(input, 'files', { value: [file] });
  input.dispatchEvent(new window.Event('change'));
  const pane = window.document.getElementById('conversation-content');
  for (let i = 0; i < 100 && !pane.querySelector('.message'); i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return {
    rendered: pane.querySelectorAll('.message').length,
    times: Array.from(pane.querySelectorAll('time'), (node) => node.dateTime)
  };
}

const FIRST = '2025-01-01T02:53:20.000Z';

test('a numeric timestamp outside the Date range leaves the message readable without a time', async () => {
  for (const createTime of [1735700001000000000, 1e21, -1e13]) {
    assert.deepEqual(await importConversation(createTime), { rendered: 2, times: [FIRST] }, String(createTime));
  }
});

test('timestamps in seconds, in milliseconds and at the Date limit are kept', async () => {
  for (const [createTime, iso] of [
    [1735700001, '2025-01-01T02:53:21.000Z'],
    [1735700001000, '2025-01-01T02:53:21.000Z'],
    [8.64e15, '+275760-09-13T00:00:00.000Z']
  ]) {
    assert.deepEqual(await importConversation(createTime), { rendered: 2, times: [FIRST, iso] }, String(createTime));
  }
});
