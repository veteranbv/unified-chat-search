import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from 'jszip';
import { chatGptChat, claudeChat, loadApp, openApp } from './load-app.mjs';

const say = (role, text, time) => ({ author: { role }, create_time: time, content: { content_type: 'text', parts: [text] } });

test('a chatgpt chat without a usable current_node ends at its last message', () => {
  // Newer exports name the parent of a message, but not its children.
  const chat = (title, edit) => {
    const result = chatGptChat(title, null, say('user', 'Where is the key?', 1), say('assistant', 'Under the mat.', 5), say('user', 'Thanks', 6));
    result.mapping.other = { parent: '1', message: say('assistant', 'No idea.', 3) };
    Object.values(result.mapping).forEach((node) => delete node.children);
    edit(result);
    return result;
  };
  const { open } = openApp([
    chat('missing', (item) => delete item.current_node),
    chat('unknown', (item) => { item.current_node = 'gone'; }),
    chat('cut off', (item) => { item.current_node = null; item.mapping[0].parent = 'gone'; item.mapping[1].parent = 'gone'; }),
    chat('without times', (item) => {
      delete item.current_node;
      item.mapping.empty = null;
      // the messages of a file can be in any order
      item.mapping.start = { parent: null, message: say('user', 'Hello') };
      item.mapping[0].parent = 'start';
      Object.values(item.mapping).forEach((node) => delete node?.message?.create_time);
    }),
    chat('time of the update', (item) => {
      delete item.current_node;
      item.mapping.other.message = { ...say('assistant', 'No idea.'), update_time: 9 };
    }),
    chat('older export', (item) => {
      delete item.current_node;
      item.mapping.other.message = say('assistant', 'No idea.');
      const children = { 0: ['1'], 1: ['2', 'other'], 2: ['3'], 3: [], other: [] };
      Object.entries(children).forEach(([id, list]) => { item.mapping[id].children = list; });
    }),
    chat('chosen', (item) => { item.current_node = 'other'; }),
    chat('loop', (item) => { item.mapping[0].parent = '3'; })
  ]);
  const texts = (title) => Array.from(open(title).conversation.messages, (message) => message.text);
  const latest = ['Where is the key?', 'Under the mat.', 'Thanks'];
  assert.deepEqual(texts('missing'), latest);
  assert.deepEqual(texts('unknown'), latest);
  assert.deepEqual(texts('cut off'), latest);
  assert.deepEqual(texts('without times'), ['Hello', 'Where is the key?', 'No idea.']);
  assert.deepEqual(texts('time of the update'), ['Where is the key?', 'No idea.']);
  assert.deepEqual(texts('older export'), ['Where is the key?', 'No idea.'], 'the last reply in the list, as before');
  assert.deepEqual(texts('chosen'), ['Where is the key?', 'No idea.']);
  assert.deepEqual(texts('loop'), latest);
});

test('the text of a chatgpt canvas document can be read and searched', () => {
  const call = (recipient, text, language = 'json') => ({ author: { role: 'assistant' }, recipient, content: { content_type: 'code', language, text } });
  const plain = '{"q": "opening hours", "n": [1, 2]}';
  const { window, open } = openApp([chatGptChat(
    'Canvas',
    call('canmore.create_textdoc', JSON.stringify({ name: 'packing', type: 'document', content: '# Trip\n\nBring the "blue" bag.' })),
    call('canmore.update_textdoc', JSON.stringify({ updates: [{ pattern: '.*', replacement: 'Bring\n  the red bag.' }] })),
    call('web.run', plain),
    call('python', 'x = {"a": 1}\nprint(x)', 'python')
  )]);
  const blocks = open('Canvas').messages.map((message) => [...message.querySelectorAll('.tool-block-section')].map((section) => [
    section.querySelector('header').textContent,
    section.querySelector('code').textContent
  ]));
  assert.deepEqual(blocks, [
    [['Code', '{\n  "name": "packing",\n  "type": "document"\n}'], ['content', '# Trip\n\nBring the "blue" bag.']],
    [['Code', '{\n  "updates": [\n    {\n      "pattern": ".*"\n    }\n  ]\n}'], ['updates.0.replacement', 'Bring\n  the red bag.']],
    [['Code', plain]],
    [['Code', 'x = {"a": 1}\nprint(x)']]
  ]);
  window.UCS.state.search.query = 'the "blue" bag';
  window.UCS.applySearch();
  assert.equal(window.UCS.state.search.results.length, 1);
});

test('claude voice notes, search results and files made by claude are kept', () => {
  const result = (content, display) => ({ type: 'tool_result', name: 'WebSearch', content, display_content: display });
  const page = { type: 'knowledge', title: 'Opera "hours"', url: 'https://opera.example/hours', text: 'Open at nine.' };
  const { open } = openApp([claudeChat(
    'Kinds',
    [{ type: 'voice_note', title: 'Memo', text: 'Buy oat milk.' }, { type: 'voice_note', text: 'And bread.' }, { type: 'voice_note', audio: 'x' }],
    [result([page, null, { type: 'text', text: 'Two pages' }, { type: 'image', file_uuid: '1' }])],
    [result([page], { type: 'rich_content', content: [{ title: page.title, url: page.url }] })],
    [result([{ type: 'local_resource', file_path: '/out/plan.docx', name: 'plan.docx' }])]
  )]);
  assert.deepEqual(Array.from(open('Kinds').conversation.messages, (message) => message.text), [
    'Memo\n\nBuy oat milk.\n\nAnd bread.\n\n[Voice note attachment]',
    'Tool Result: WebSearch\nOpera "hours"\nhttps://opera.example/hours\nOpen at nine.\nTwo pages',
    'Tool Result: WebSearch\nOpen at nine.\nOpera "hours" — https://opera.example/hours',
    'Tool Result: WebSearch\nplan.docx'
  ]);
});

test('a zip with the chats in a second zip loads', async () => {
  const pack = async (entries) => {
    const archive = new JSZip();
    Object.entries(entries).forEach(([name, content]) => archive.file(name, content));
    return archive.generateAsync({ type: 'uint8array' });
  };
  const load = async (entries) => {
    const { window } = loadApp();
    await window.UCS.ingestFiles([new window.File([await pack(entries)], 'export.zip')]);
    return [Array.from(window.UCS.state.conversations, ({ title }) => title).sort(), window.UCS.elements.notificationBar.textContent];
  };
  const chats = (...names) => JSON.stringify(names.map((name) => claudeChat(name, 'text')));
  const first = await pack({ 'conversations-000.json': chats('One'), 'conversations-001.json': chats('Two') });
  const second = await pack({ 'conversations.json': chats('Three') });
  const none = 'Not loaded: export.zip: No conversations.json found';
  assert.deepEqual(await load({ 'Conversations__1.zip': first, 'a\\conversations-001.zip': second, 'Files__1.zip': 'not read' }), [['One', 'Three', 'Two'], '3 conversations added']);
  // a ZIP that somebody sent in a chat is not opened
  assert.deepEqual(await load({ 'conversations.json': chats('Main'), 'conversations-old.zip': second }), [['Main'], '1 conversations added']);
  assert.deepEqual(await load({ 'a/conversations.zip': second }), [['Three'], '1 conversations added']);
  assert.deepEqual(await load({ 'Conversations__1.zip': 'damaged', 'Conversations__2.zip': second }), [['Three'], '1 conversations added. Not loaded: export.zip: Conversations__1.zip: Unable to read ZIP contents']);
  assert.deepEqual(await load({ 'Conversations__1.zip': 'damaged' }), [[], 'Not loaded: export.zip: Conversations__1.zip: Unable to read ZIP contents']);
  assert.deepEqual(await load({ 'photos.zip': second }), [[], none]);
  assert.deepEqual(await load({ 'conversations.zip': await pack({ 'conversations.zip': second }) }), [[], none]);
});
