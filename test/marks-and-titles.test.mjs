import assert from 'node:assert/strict';
import test from 'node:test';
import { chatGptChat, claudeChat, openApp } from './load-app.mjs';

const mark = (...fields) => `\uE200${fields.join('\uE202')}\uE201`;
const say = (role, ...parts) => ({ author: { role }, content: { content_type: 'text', parts } });

test('the marks for sources in a chatgpt answer are not shown', () => {
  const answer = [
    `The opera opens at nine. ${mark('cite', 'turn0search3', 'turn1news0')} It is closed on Monday.${mark('cite', 'turn0search1')}`,
    `See the plan ${mark('filecite', 'turn0file2', 'L10-L20')}.`,
    `\uE203New:\uE204 ${mark('entity', '["place","Oslo Opera House","concert hall"]')} and ${mark('url', 'the [new] page', 'https://opera.example/a b')}, ${mark('url', '', 'https://opera.example/')}`
  ].join('\n');
  const { window, open } = openApp([chatGptChat('Marks', say('user', 'When?'), say('assistant', answer), say('assistant', { content_type: 'text', text: `Yes${mark('cite', 'turn0search3')}.` }), {
    author: { role: 'assistant' },
    content: { content_type: 'thoughts', thoughts: [{ content: `Look it up ${mark('cite', 'turn0search3')}` }] }
  })]);
  const { conversation, messages } = open('Marks');
  assert.equal(conversation.messages[1].text, [
    'The opera opens at nine. It is closed on Monday.',
    'See the plan.',
    'New: Oslo Opera House and [the \\[new\\] page](<https://opera.example/a%20b>), [https://opera.example/](<https://opera.example/>)'
  ].join('\n'));
  assert.equal(conversation.messages[2].text, 'Yes.');
  assert.equal(conversation.messages[3].text, '[Thinking] Look it up');
  assert.deepEqual([...messages[1].querySelectorAll('a')].map((link) => [link.textContent, link.href]), [
    ['the [new] page', 'https://opera.example/a%20b'],
    ['https://opera.example/', 'https://opera.example/']
  ]);
  const { state, applySearch } = window.UCS;
  const found = (query) => {
    state.search.query = query;
    applySearch();
    return state.search.results.length;
  };
  assert.equal(found('at nine. It is closed'), 1);
  assert.equal(found('turn0search3'), 0);
});

test('the marks for sources in an older chatgpt answer are not shown', () => {
  const answer = [
    'The opera opens at nine 【4†source】. It is closed on Monday.【11:0†source】【12†L10-L20】【3†L7】',
    'Kept: 【4】, 【4†plan.pdf】, 【重要†source】 and `【4†source】`.',
    '``【5†source】 ` ``',
    'Between【8†source】',
    '```text',
    'Yes 【6†source】',
    '```',
    'Press ` first.【7†source】',
    '',
    'Then `【9†source】` and ``` too【10†source】',
    '',
    '> ~~~',
    '> `',
    '>',
    '> 【13†source】',
    '> ~~~~',
    'Next【14†source】',
    '',
    '- ```【17†source】',
    '  Yes【18†source】',
    '  ```',
    '- Item【19†source】',
    '',
    '<details>',
    'Try `【20†source】`【21†source】',
    '</details>',
    '',
    '```',
    '【15†source】',
    '```js',
    '',
    '【16†source】'
  ].join('\n');
  const tool = { author: { role: 'tool', name: 'browser' }, content: { content_type: 'text', parts: ['Result 【0†source】'] } };
  const { open } = openApp([chatGptChat('Older', say('user', 'What is 【4†source】?'), tool, say('assistant', answer))]);
  const [question, result, reply] = open('Older').conversation.messages.map(({ text }) => text);
  assert.equal(question, 'What is 【4†source】?');
  assert.match(result, /Result 【0†source】/);
  assert.equal(reply, [
    'The opera opens at nine. It is closed on Monday.',
    'Kept: 【4】, 【4†plan.pdf】, 【重要†source】 and `【4†source】`.',
    '``【5†source】 ` ``',
    'Between',
    '```text',
    'Yes 【6†source】',
    '```',
    'Press ` first.',
    '',
    'Then `【9†source】` and ``` too',
    '',
    '> ~~~',
    '> `',
    '>',
    '> 【13†source】',
    '> ~~~~',
    'Next',
    '',
    '- ```【17†source】',
    '  Yes【18†source】',
    '  ```',
    '- Item',
    '',
    '<details>',
    'Try `【20†source】`',
    '</details>',
    '',
    '```',
    '【15†source】',
    '```js',
    '',
    '【16†source】'
  ].join('\n'));
});

test('marks that cannot be read, and marks in a question, stay as they are', () => {
  const texts = [mark('entity', '["place"]'), mark('entity', '{'), mark('entity', 'null'), mark('image_group', '{"query":["opera"]}'), mark('url', 'only a title'), '\uE200cite', 'cite turn0search3'];
  const question = `What is ${mark('cite', 'turn0search3')}?`;
  const { open } = openApp([chatGptChat('Others', say('user', question), say('assistant', ...texts), { content: { parts: [question] } })]);
  const [first, second, third] = open('Others').conversation.messages;
  assert.equal(first.text, question);
  assert.equal(second.text, texts.join('\n\n'));
  assert.equal(third.text, question, 'the author is not known');
});

test('a claude chat without a name is called after its first question', () => {
  const long = `${'word '.repeat(11)}🎻🎻🎻🎻🎻🎻`;
  const file = claudeChat('', [], 'I read it.');
  file.chat_messages[0].attachments = [{ file_name: 'plan.pdf', extracted_content: 'text' }];
  const answerFirst = claudeChat('', 'Hello!', 'Plan a trip');
  answerFirst.chat_messages[0].sender = 'assistant';
  answerFirst.chat_messages[1].sender = 'human';
  const onlyAnswer = claudeChat('', 'Welcome back');
  onlyAnswer.chat_messages[0].sender = 'assistant';
  const chats = [
    claudeChat('Named', 'question'),
    claudeChat('', '\n  How do I prune a fig tree?  \nIt is old.', 'In winter.'),
    claudeChat('', long),
    claudeChat('', `${'word '.repeat(11)}🎻🎻🎻🎻🎻`),
    file,
    answerFirst,
    onlyAnswer,
    claudeChat('', [])
  ].map((chat, index) => ({ ...chat, uuid: String(index) }));
  const { window } = openApp(chats);
  const titles = chats.map(({ uuid }) => window.UCS.state.conversationMap.get(`claude-${uuid}`).title);
  assert.deepEqual(titles, [
    'Named',
    'How do I prune a fig tree?',
    `${'word '.repeat(11)}🎻🎻🎻🎻…`,
    `${'word '.repeat(11)}🎻🎻🎻🎻🎻`,
    'File: plan.pdf',
    'Plan a trip',
    'Welcome back',
    'Untitled Chat'
  ]);
});
