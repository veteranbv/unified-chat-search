import assert from 'node:assert/strict';
import test from 'node:test';
import { loadApp } from './load-app.mjs';

test('export chat names the file after the conversation title', () => {
  const { window, downloads } = loadApp();
  const payload = [{
    conversation_id: 'conv-1',
    title: 'Branch test',
    create_time: 1700000000,
    update_time: 1700000100,
    current_node: 'm1',
    mapping: {
      m1: {
        id: 'm1',
        parent: null,
        children: [],
        message: {
          id: 'm1',
          author: { role: 'user' },
          create_time: 1700000001,
          content: { content_type: 'text', parts: ['Hello'] }
        }
      }
    }
  }];
  const { conversations } = window.UCS.parseFileContent(JSON.stringify(payload), 'chatgpt.json');
  window.UCS.addConversationsToState(conversations, 'file-1', 'chatgpt.json', { ChatGPT: 1 });
  window.UCS.state.currentConversationId = String(conversations[0].uid);
  window.UCS.elements.exportCurrent.disabled = false;
  window.UCS.elements.exportCurrent.click();
  assert.equal(downloads.length, 1);
  assert.equal(
    String(downloads[0].fileName),
    'branch-test.md',
    "Export Chat must call exportConversations with mode 'separate'. mode 'individual' is not a mode and saves combined-<date>.md."
  );
});

test("mode 'individual' does not save a combined file", () => {
  const { window, downloads } = loadApp();
  const payload = [{
    uuid: 'claude-1',
    name: 'Order test',
    created_at: '2024-01-02T00:00:00.000Z',
    updated_at: '2024-01-02T00:00:00.000Z',
    chat_messages: [
      {
        uuid: 'm1',
        sender: 'human',
        created_at: '2024-01-02T00:00:01.000Z',
        content: [{ type: 'text', text: 'Hello' }]
      }
    ]
  }];
  const { conversations } = window.UCS.parseFileContent(JSON.stringify(payload), 'claude.json');
  assert.throws(
    () => window.UCS.exportConversations(conversations, { mode: 'individual' }),
    /'separate' or 'combined'/
  );
  assert.equal(downloads.length, 0);
});

test('combined export still uses a combined file name', () => {
  const { window, downloads } = loadApp();
  const payload = [{
    conversation_id: 'conv-9',
    title: 'Notes',
    create_time: 1700000000,
    update_time: 1700000100,
    current_node: 'm1',
    mapping: {
      m1: {
        id: 'm1',
        parent: null,
        children: [],
        message: {
          id: 'm1',
          author: { role: 'user' },
          create_time: 1700000001,
          content: { content_type: 'text', parts: ['Hello'] }
        }
      }
    }
  }];
  const { conversations } = window.UCS.parseFileContent(JSON.stringify(payload), 'chatgpt.json');
  window.UCS.exportConversations(conversations, { mode: 'combined', prefix: '' });
  assert.equal(downloads.length, 1);
  assert.match(String(downloads[0].fileName), /^combined-/);
});
