import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { loadApp, repoRoot } from './load-app.mjs';

function texts(conversation) {
  return Array.from(conversation.messages, (message) => String(message.text));
}

test('package.json is not ignored by the export gitignore', () => {
  let ignored = true;
  try {
    execFileSync('git', ['check-ignore', '--no-index', '-q', 'package.json'], {
      cwd: repoRoot(),
      stdio: 'ignore'
    });
  } catch (error) {
    ignored = error.status === 0;
  }
  assert.equal(
    ignored,
    false,
    'gitignore *.json hides package.json. Ignore conversation dumps, and keep package.json tracked.'
  );
});

test('chatgpt keeps the current_node path and drops discarded branches', () => {
  const { window } = loadApp();
  const payload = [{
    conversation_id: 'conv-1',
    title: 'Branch test',
    create_time: 1700000000,
    update_time: 1700000300,
    current_node: 'kept',
    mapping: {
      root: {
        id: 'root',
        parent: null,
        children: ['user'],
        message: {
          id: 'root',
          author: { role: 'system' },
          create_time: null,
          content: { content_type: 'text', parts: ['system note'] }
        }
      },
      user: {
        id: 'user',
        parent: 'root',
        children: ['discarded', 'kept'],
        message: {
          id: 'user',
          author: { role: 'user' },
          create_time: 1700000002,
          content: { content_type: 'text', parts: ['Hi'] }
        }
      },
      discarded: {
        id: 'discarded',
        parent: 'user',
        children: [],
        message: {
          id: 'discarded',
          author: { role: 'assistant' },
          create_time: 1700000001,
          content: { content_type: 'text', parts: ['Discarded reply'] }
        }
      },
      kept: {
        id: 'kept',
        parent: 'user',
        children: [],
        message: {
          id: 'kept',
          author: { role: 'assistant' },
          create_time: null,
          content: { content_type: 'text', parts: ['Kept reply'] }
        }
      }
    }
  }];
  const { conversations } = window.UCS.parseFileContent(JSON.stringify(payload), 'chatgpt.json');
  assert.equal(conversations.length, 1);
  const conversation = conversations[0];
  assert.equal(conversation.uid, 'chatgpt-conv-1');
  assert.equal(conversation.provider, 'chatgpt');
  assert.equal(typeof conversation.createdAt, 'number');
  assert.deepEqual(texts(conversation), ['system note', 'Hi', 'Kept reply']);
});

test('claude keeps export order when a message has no timestamp', () => {
  const { window } = loadApp();
  const payload = [{
    uuid: 'claude-1',
    name: 'Order test',
    created_at: '2024-01-02T00:00:00.000Z',
    updated_at: '2024-01-02T00:00:00.000Z',
    chat_messages: [
      {
        uuid: 'm1',
        sender: 'human',
        created_at: '2024-01-02T00:00:03.000Z',
        content: [{ type: 'text', text: 'third' }]
      },
      {
        uuid: 'm2',
        sender: 'assistant',
        created_at: null,
        content: [{ type: 'text', text: 'untimed' }]
      },
      {
        uuid: 'm3',
        sender: 'human',
        created_at: '2024-01-02T00:00:01.000Z',
        content: [{ type: 'text', text: 'first' }]
      }
    ]
  }];
  const { conversations } = window.UCS.parseFileContent(JSON.stringify(payload), 'claude.json');
  assert.equal(conversations.length, 1);
  const conversation = conversations[0];
  assert.equal(conversation.uid, 'claude-claude-1');
  assert.equal(conversation.provider, 'claude');
  assert.deepEqual(texts(conversation), ['third', 'untimed', 'first']);
});

test('chatgpt without current_node follows the last child instead of every branch', () => {
  const { window } = loadApp();
  const payload = [{
    conversation_id: 'conv-2',
    title: 'No current node',
    create_time: 1700000000,
    update_time: 1700000003,
    mapping: {
      root: {
        id: 'root',
        parent: null,
        children: ['user'],
        message: null
      },
      user: {
        id: 'user',
        parent: 'root',
        children: ['old', 'kept'],
        message: {
          id: 'user',
          author: { role: 'user' },
          create_time: 1700000001,
          content: { content_type: 'text', parts: ['Hi'] }
        }
      },
      old: {
        id: 'old',
        parent: 'user',
        children: [],
        message: {
          id: 'old',
          author: { role: 'assistant' },
          create_time: 1700000002,
          content: { content_type: 'text', parts: ['Old reply'] }
        }
      },
      kept: {
        id: 'kept',
        parent: 'user',
        children: [],
        message: {
          id: 'kept',
          author: { role: 'assistant' },
          create_time: 1700000003,
          content: { content_type: 'text', parts: ['Kept reply'] }
        }
      }
    }
  }];
  const { conversations } = window.UCS.parseFileContent(JSON.stringify(payload), 'chatgpt.json');
  assert.deepEqual(texts(conversations[0]), ['Hi', 'Kept reply']);
});

test('a linear chatgpt conversation still includes every message on the path', () => {
  const { window } = loadApp();
  const payload = [{
    conversation_id: 'linear-1',
    title: 'Linear',
    create_time: 1700000000,
    update_time: 1700000003,
    current_node: 'a2',
    mapping: {
      a0: {
        id: 'a0',
        parent: null,
        children: ['a1'],
        message: {
          id: 'a0',
          author: { role: 'user' },
          create_time: 1700000001,
          content: { content_type: 'text', parts: ['one'] }
        }
      },
      a1: {
        id: 'a1',
        parent: 'a0',
        children: ['a2'],
        message: {
          id: 'a1',
          author: { role: 'assistant' },
          create_time: 1700000002,
          content: { content_type: 'text', parts: ['two'] }
        }
      },
      a2: {
        id: 'a2',
        parent: 'a1',
        children: [],
        message: {
          id: 'a2',
          author: { role: 'user' },
          create_time: 1700000003,
          content: { content_type: 'text', parts: ['three'] }
        }
      }
    }
  }];
  const { conversations } = window.UCS.parseFileContent(JSON.stringify(payload), 'linear.json');
  assert.deepEqual(texts(conversations[0]), ['one', 'two', 'three']);
});
