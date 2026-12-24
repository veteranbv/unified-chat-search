import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from 'jszip';
import { chatGptChat, claudeChat, loadApp, openApp } from './load-app.mjs';

const user = (text) => ({ author: { role: 'user' }, content: { content_type: 'text', parts: [text] } });
const tool = (name, content) => ({ author: { role: 'tool', name }, content });
const code = 'import os\n\nprint(__name__)';
const shown = (messages) => messages.map((message) => (message.querySelector('.tool-block') || message).textContent.trim());

test('chatgpt code runs, their results and quoted pages are kept', () => {
  const { open } = openApp([chatGptChat(
    'Run',
    user('go'),
    { author: { role: 'assistant' }, recipient: 'python', content: { content_type: 'code', language: 'python', text: code } },
    tool('python', { content_type: 'execution_output', text: '__main__\n\n# 4' }),
    { author: { role: 'assistant' }, recipient: 'all', content: { content_type: 'code', language: 'unknown', text: 'search("x")' } },
    tool('browser', { content_type: 'tether_quote', url: 'https://example.com/a', title: 'A page', text: 'A quote' }),
    tool('python', { content_type: 'system_error', name: 'timeout', text: 'Too slow' }),
    tool('browser', { content_type: 'execution_output', text: ' ' }),
    { author: { role: 'assistant' }, content: { content_type: 'reasoning_recap', content: 'Thought for 3 seconds' } }
  )]);
  const { conversation, messages } = open('Run');
  assert.deepEqual(shown(messages), [
    'go',
    `Tool CallpythonCode${code}Copy`,
    'Tool ResultpythonOutput__main__\n\n# 4Copy',
    'Tool CallCodesearch("x")Copy',
    'Tool ResultbrowserLinkA pageOutputA quoteCopy',
    'Tool ResultpythonOutputToo slowCopy'
  ]);
  assert.equal(messages[1].querySelector('code').className, 'language-python');
  assert.equal(messages[2].querySelector('code').className, '');
  assert.equal(messages[3].querySelector('code').className, '');
  assert.equal(messages[4].querySelector('a').href, 'https://example.com/a');
  assert.deepEqual(messages.map((message) => Boolean(message.querySelector('.tool-block-error'))), [false, false, false, false, false, true]);
  assert.ok(conversation.textForSearch.includes(code) && conversation.textForSearch.includes('A quote'));
});

test('thinking is shown as a quote', () => {
  const chatGpt = { author: { role: 'assistant' }, content: { content_type: 'thoughts', thoughts: [{ summary: 'Plan', content: 'First\nline' }, { summary: 'Only a summary' }, null] } };
  const { open } = openApp([
    chatGptChat('Thoughts', user('go'), chatGpt),
    claudeChat('Thinking', 'go', [{ type: 'thinking', thinking: 'One\n\nTwo' }, { type: 'thinking', thinking: '' }, { type: 'text', text: 'Hi' }]),
    claudeChat('Older', 'go', [{ type: 'thinking', text: 'Old field' }])
  ]);
  const quote = (title) => open(title).messages[1].querySelector('blockquote').textContent.trim();
  assert.equal(quote('Thoughts'), 'First\nline\nOnly a summary');
  assert.equal(quote('Thinking'), 'One\nTwo');
  assert.equal(quote('Older'), 'Old field');
  assert.equal(open('Thinking').messages[1].querySelectorAll('blockquote').length, 1);
  assert.equal(open('Thinking').conversation.messages[1].text, '[Thinking] One\n\nTwo\n\nHi');
});

test('files in claude messages are kept, also when there is no other text', () => {
  const chat = claudeChat('Files', [], 'I read it.');
  Object.assign(chat.chat_messages[0], {
    text: '',
    attachments: [{ file_name: 'paste.txt', extracted_content: '12 pineapples\n\n# total' }, null],
    files: [{ file_name: 'paste.txt' }, { file_name: 'photo.png' }]
  });
  const { conversation, messages } = openApp([chat]).open('Files');
  const blocks = [...messages[0].querySelectorAll('.tool-block')].map((node) => node.textContent);
  assert.deepEqual(blocks, ['Filepaste.txtContent12 pineapples\n\n# totalCopy', 'Filephoto.png']);
  assert.equal(messages.length, 2);
  assert.ok(conversation.textForSearch.includes('12 pineapples'));
});

test('files in chatgpt messages are listed by name, also when there is no text', () => {
  const upload = (parts, attachments) => ({ author: { role: 'user' }, content: { parts }, metadata: { attachments } });
  const image = { content_type: 'image_asset_pointer', asset_pointer: 'sediment://file_1' };
  const { window, open } = openApp([chatGptChat(
    'Uploads',
    upload([''], [{ id: 'file_0', name: 'budget-2025.xlsx', mime_type: 'text/csv', size: 9 }]),
    upload([image, 'What is this?'], [{ id: 'file_1', name: 'photo.png' }, null, { id: 'file_2' }]),
    upload(['go'], { name: 'no list' }),
    { ...user('end'), metadata: null }
  )]);
  const { messages } = open('Uploads');
  assert.deepEqual(messages.map((message) => [...message.querySelectorAll('.tool-block')].map((node) => node.textContent)), [['Filebudget-2025.xlsx'], ['Filephoto.png'], [], []]);
  assert.match(messages[1].textContent, /What is this\?/);
  window.UCS.state.search.query = 'budget-2025';
  window.UCS.applySearch();
  assert.equal(window.UCS.state.search.results.length, 1);
});

async function ingest(name, bytes) {
  const { window } = loadApp();
  await window.UCS.ingestFiles([new window.File([bytes], name)]);
  const { state } = window.UCS;
  return {
    titles: Array.from(state.conversations, (conversation) => conversation.title).sort(),
    files: Array.from(state.files.values(), (file) => [file.name, file.conversations.length, { ...file.providerCounts }])
  };
}

test('a zip export loads from one file or from numbered parts', async () => {
  const zip = async (entries) => {
    const archive = new JSZip();
    Object.entries(entries).forEach(([name, chats]) => archive.file(name, JSON.stringify(chats)));
    return ingest('export.zip', await archive.generateAsync({ type: 'uint8array' }));
  };
  const one = chatGptChat('One', user('1'));
  const two = chatGptChat('Two', user('2'));
  const three = claudeChat('Three', '3');
  assert.deepEqual(await zip({ 'conversations.json': [one, two] }), { titles: ['One', 'Two'], files: [['export.zip', 2, { ChatGPT: 2 }]] });
  assert.deepEqual(
    await zip({ 'a/conversations-000.json': [one], 'a/conversations-001.json': [two], 'b/conversations-2.json': [three], 'a/shared_conversations.json': [three], 'conversations-old.json': [three] }),
    { titles: ['One', 'Three', 'Two'], files: [['export.zip', 3, { ChatGPT: 2, Claude: 1 }]] }
  );
  assert.deepEqual(await zip({ 'conversations-000.json': [], 'users.json': [one] }), { titles: [], files: [] });
});

test('one damaged chat does not keep the others from loading', async () => {
  const damaged = claudeChat('Damaged', [{ type: 'text', text: 5 }]);
  const numbered = claudeChat('n', 'text');
  numbered.name = 7;
  const { titles } = await ingest('export.json', JSON.stringify([claudeChat('Good', 'a'), null, damaged, 'text', numbered, chatGptChat('Also good', user('b'))]));
  assert.deepEqual(titles, ['7', 'Also good', 'Good']);
});
