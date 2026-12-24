import assert from 'node:assert/strict';
import test from 'node:test';
import { claudeChat, openApp } from './load-app.mjs';

const code = 'import os\n\ndef __init__(self):\n    x = a*b*c\n\n# not a heading\nprint("```", x)';
const toolCall = {
  type: 'tool_use',
  name: 'my_bash_tool',
  integration_name: 'Shell',
  input: {},
  display_content: { type: 'json_block', json_block: JSON.stringify({ language: 'python', code }) }
};
const toolResult = {
  type: 'tool_result',
  name: 'my_bash_tool',
  content: [{ type: 'text', text: 'one_a_\ntwo\n\n# three <b>' }]
};

test('text in angle brackets stays in the message', () => {
  const { open } = openApp([claudeChat(
    'Tags',
    'Why does List<String> fail?\nWhat does <section> do?\n\nMy <textarea> breaks. <!-- note -->',
    '<div>\n**bold**\n</div>\n\nUse vector<int>.',
    '<script>window.ran = 1</script> <img src=x onerror="window.ran = 1">'
  )]);
  const texts = open('Tags').messages.map((message) => message.textContent.trim());
  assert.equal(texts[0], 'Why does List<String> fail?What does <section> do?\nMy <textarea> breaks. <!-- note -->');
  assert.equal(texts[1], '<div>\nbold\n</div>\nUse vector<int>.');
  assert.equal(texts[2], '<script>window.ran = 1</script> <img src=x onerror="window.ran = 1">');
});

test('formatting still works', () => {
  const { open } = openApp([claudeChat(
    'Format',
    'one\ntwo',
    'one\ntwo **bold** H<sub>2</sub>O x<sup>2</sup> <kbd>Esc</kbd> [link](https://example.com/)\n\n| a |\n|---|\n| 1<br>2<br/>3 |'
  )]);
  const [question, answer] = open('Format').messages;
  assert.equal(question.innerHTML.trim(), '<p>one<br>two</p>', 'line breaks a person typed');
  assert.equal(answer.querySelectorAll('p br').length, 0);
  for (const [selector, texts] of [['strong', ['bold']], ['sub', ['2']], ['sup', ['2']], ['kbd', ['Esc']], ['a', ['link']], ['td', ['123']]]) {
    assert.deepEqual([...answer.querySelectorAll(selector)].map((node) => node.textContent), texts, selector);
  }
  assert.equal(answer.querySelectorAll('td br').length, 2);
});

test('tool blocks keep code and output as written', () => {
  const { open } = openApp([claudeChat('Tools', 'go', [{ type: 'text', text: 'Now **it** runs.' }, toolCall, toolResult])]);
  const [, answer] = open('Tools').messages;
  const blocks = [...answer.querySelectorAll('.tool-block')];
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].querySelector('code.language-python').textContent, code);
  assert.equal(blocks[1].querySelector('p').textContent, 'one_a_\ntwo\n\n# three <b>');
  assert.equal(answer.querySelector('strong').textContent, 'it');
});

test('links in messages and tool blocks open web pages only', () => {
  const link = (title, url) => ({ type: 'tool_result', name: 'web', display_content: { type: 'rich_link', link: { title, url } } });
  const { open } = openApp([claudeChat('Links', 'go', [
    { type: 'text', text: '[good](https://example.com/a) [bad](javascript:void(0))' },
    link('good tool', 'https://example.com/b'),
    link('bad tool', 'javascript:void(0)')
  ])]);
  const links = [...open('Links').messages[1].querySelectorAll('a')].map((node) => [node.textContent, node.getAttribute('href')]);
  assert.deepEqual(links, [
    ['good', 'https://example.com/a'],
    ['bad', null],
    ['good tool', 'https://example.com/b'],
    ['bad tool', null]
  ]);
});

test('the raw view shows the text without formatting', () => {
  const { window, open } = openApp([claudeChat('Raw', 'go', '**a**\n\n<b>')]);
  assert.equal(open('Raw').messages[1].classList.contains('plain-text'), false);
  window.UCS.state.preferences.markdown = false;
  const [, answer] = open('Raw').messages;
  assert.equal(answer.innerHTML, '**a**\n\n&lt;b&gt;');
  assert.equal(window.getComputedStyle(answer).whiteSpace, 'pre-wrap');
});

test('exported tool blocks are markdown, not html', async () => {
  const { window, downloads, open } = openApp([claudeChat('Export', 'go', [toolCall, toolResult])]);
  window.UCS.exportConversations([open('Export').conversation], { mode: 'separate' });
  const text = await new Promise((resolve) => {
    const reader = new window.FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsText(downloads[0].blob);
  });
  assert.equal(text.split('### Assistant\n\n')[1], [
    '**Tool Call: my_bash_tool**',
    'Integration: Shell',
    'Input:',
    '```json\n{}\n```',
    'Command:',
    `\`\`\`\`python\n${code}\n\`\`\`\``,
    '**Tool Result: my_bash_tool**',
    'Result:',
    '```\none_a_\ntwo\n\n# three <b>\n```'
  ].join('\n\n'));
});
