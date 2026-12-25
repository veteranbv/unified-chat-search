import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { marked } from 'marked';
import { chatGptChat, claudeChat, openApp } from './load-app.mjs';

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

test('text parts of one message share their link definitions', () => {
  const text = (value) => ({ type: 'text', text: value });
  const { open } = openApp([claudeChat('Parts', 'go', [
    text('See [docs][ref].'), text('[ref]: https://example.com/'), toolResult, text('**after**'), text('[docs][ref]')
  ])]);
  const [, answer] = open('Parts').messages;
  assert.deepEqual([...answer.children].map((node) => node.textContent.trim().slice(0, 11)), ['See docs.', 'Tool Result', 'after', '[docs][ref]']);
  assert.equal(answer.querySelector('a').href, 'https://example.com/');
});

test('text in the input of a tool call is shown and found as written', () => {
  const content = 'def greet(name):\n\tprint("Hello, " + name)\n\nopen(r"C:\\temp")';
  const call = (input) => ({ type: 'tool_use', name: 'tool', input });
  const { window, open } = openApp([claudeChat('Input', 'go', [
    call({ command: 'create', language: 'python', content }),
    call({ query: 'site:example.com "two words"' }),
    call({ pages: [{ title: 'One', body: 'a\nb' }, { body: 'say "c"' }], tags: ['x', '"y"'], language: 5 }),
    call({ limit: 3, note: 'plain – é' }),
    call('ls "a b"'),
    call(undefined)
  ])]);
  const { conversation, messages } = open('Input');
  const blocks = [...messages[1].querySelectorAll('.tool-block')].map((block) =>
    [...block.querySelectorAll('section')].map((section) => [section.querySelector('header').textContent, section.querySelector('code').textContent]));
  assert.deepEqual(blocks, [
    [['Input', '{\n  "command": "create",\n  "language": "python"\n}'], ['content', content]],
    [['query', 'site:example.com "two words"']],
    [
      ['Input', JSON.stringify({ pages: [{ title: 'One' }, {}], tags: ['x', '…'], language: 5 }, null, 2)],
      ['pages.0.body', 'a\nb'], ['pages.1.body', 'say "c"'], ['tags.1', '"y"']
    ],
    [['Input', '{\n  "limit": 3,\n  "note": "plain – é"\n}']],
    [['Input', 'ls "a b"']],
    [['Input', '{}']]
  ]);
  const languages = [...messages[1].querySelectorAll('code')].map((node) => node.className).filter((name) => name !== 'language-json');
  assert.deepEqual(languages, ['language-python', '', '', '', '']);
  assert.ok(conversation.textForSearch.includes(content));
  window.UCS.state.search.query = 'print("Hello';
  window.UCS.applySearch();
  assert.equal(window.UCS.state.search.results.length, 1);
});

test('text in other tool data is shown as written', () => {
  const show = (display) => ({ type: 'tool_result', name: 'tool', display_content: display });
  const { open } = openApp([claudeChat('Data', 'go', [
    show({ type: 'json_block', json_block: JSON.stringify({ language: 'js', code: 'a()', path: 'x', diff: '+ "a"\n- "b"' }) }),
    show({ type: 'chart', caption: 'the "best"\none' })
  ])]);
  const sections = [...open('Data').messages[1].querySelectorAll('section')].map((section) => section.textContent);
  assert.deepEqual(sections, ['Commanda()Copy', 'Details{\n  "path": "x"\n}Copy', 'diff+ "a"\n- "b"Copy', 'Details{\n  "type": "chart"\n}Copy', 'captionthe "best"\noneCopy']);
});

test('the first line keeps its indentation', () => {
  const table = '   city  count\n0  Rome      3';
  const code = '    if ready:\n        start()';
  const around = (text) => `\n  \n${text}\n \n`;
  const result = (fields) => ({ type: 'tool_result', name: 'tool', ...fields });
  const gpt = (role, content) => ({ author: { role }, content });
  const older = claudeChat('Older', []);
  older.chat_messages[0].text = around(code);
  const both = claudeChat('Both', 'once');
  both.chat_messages[0].text = 'once';
  const { window, open } = openApp([
    claudeChat('Claude', around(code), [
      result({ content: [{ type: 'text', text: around(table) }] }),
      result({ display_content: { type: 'json_block', json_block: JSON.stringify({ stdout: around(table) }) } }),
      ...[{ type: 'text', text: around(table) }, around(table), { type: 'other', text: around(table) }].map((item) => result({ display_content: item })),
      { type: 'note', display_content: around(table) }
    ]),
    chatGptChat('ChatGPT', gpt('user', { parts: [around(code)] }), gpt('tool', { content_type: 'execution_output', text: around(table) }), gpt('user', { parts: [{ text: around(code) }, { text: ' ' }, ' \n'] })),
    older,
    both
  ]);
  const blocks = (message) => [...message.querySelectorAll('section code, section p')].map((node) => node.textContent);
  assert.deepEqual(blocks(open('Claude').messages[1]), Array(6).fill(table));
  assert.deepEqual(blocks(open('ChatGPT').messages[1]), [table]);
  assert.ok(open('Claude').conversation.messages[1].text.endsWith(`\n\n${table}`));
  window.UCS.state.preferences.markdown = false;
  assert.equal(open('Claude').messages[0].textContent, code);
  assert.equal(open('Older').messages[0].textContent, code);
  assert.equal(open('Both').messages[0].textContent, 'once');
  const { messages } = open('ChatGPT');
  assert.deepEqual([messages[0].textContent, messages[2].textContent], [code, code]);
});

/** The exported file of these chats, as text. */
async function exportedFile(...chats) {
  const { window, downloads, open } = openApp(chats);
  window.UCS.exportConversations(chats.map((chat) => open(chat.name).conversation), { mode: 'combined' });
  return new Promise((resolve) => {
    const reader = new window.FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsText(downloads[0].blob);
  });
}

async function exported(...parts) {
  return (await exportedFile(claudeChat('Export', 'go', parts))).split('### Assistant\n\n')[1];
}

test('a code block that a message leaves open ends with it in an export', async () => {
  const open = ['```python\nprint(1)', 'a\n\n~~~~\nb\n~~~', '````\n```\nc\n```', '```'];
  const closed = ['```\na\n```', '~~~\n```\n~~~', '    ```', '- a\n  ```\n  b', '<pre>\n```\n</pre>', 'a ``` b', '> ```\n> a'];
  const ends = ['```', '~~~~', '````', '```'];
  for (const [index, text] of [...open, ...closed].entries()) {
    assert.equal(await exported({ type: 'text', text }), ends[index] ? `${text}\n${ends[index]}` : text);
  }
  assert.equal(await exported({ type: 'text', text: '```\na' }, { type: 'text', text: 'b\n```' }), '```\na\n\nb\n```');
  assert.match(await exported({ type: 'text', text: '```\na' }, toolResult), /^```\na\n```\n\n\*\*Tool Result/);

  const file = await exportedFile(claudeChat('First', '```\na', 'b'), claudeChat('Second', 'c'));
  const headings = marked.lexer(file).filter((token) => token.type === 'heading').map((token) => token.text);
  assert.deepEqual(headings, ['First', 'User', 'Assistant', 'Second', 'User']);
});

test('HTML that a message leaves open ends with it in an export', async () => {
  const open = [
    ['<?php\n$name = $_GET["name"];', '?>'],
    ['Look:\n\n<!-- header\n\nmore', '-->'],
    ['<script>\nlet a;\n\nlet b;', '</script>'],
    ['<PRE class="a">\na', '</PRE>'],
    ['<style>\na {', '</style>'],
    ['<textarea\nrows="2">', '</textarea>'],
    ['<![CDATA[\na', ']]>'],
    ['<!DOCTYPE html', '>']
  ];
  for (const [text, end] of open) {
    assert.equal(await exported({ type: 'text', text }), `${text}\n${end}`);
    const file = await exportedFile(claudeChat('First', text, 'b'), claudeChat('Second', 'c'));
    const headings = marked.lexer(file).filter((token) => token.type === 'heading').map((token) => token.text);
    assert.deepEqual(headings, ['First', 'User', 'Assistant', 'Second', 'User'], text);
  }
  for (const text of ['<?php echo 1 ?>', '<!-- a -->\nb', '<script>\na\n</script>', '<div>\na', '<preview>\na', 'a <!-- b', 'List<String>']) {
    assert.equal(await exported({ type: 'text', text }), text);
  }
});

test('a link in an export opens the page that it opens in the chat', async () => {
  const links = (markdown) => [...new JSDOM(marked.parse(markdown)).window.document.querySelectorAll('a')].map((link) => `${link.textContent} ${link.href}`);
  const first = 'See [docs][1] and [Notes].\n\n[1]: https://one.example/\n[notes]: https://one.example/notes';
  const second = [
    'See [docs][1], [1], [1][], ![][1] and [1][Two  Words][].',
    '    d[1]\n\nh\n[1]: i',
    'Not a link: \\[1], `a[1][]`, ``b`[1]``. Its own address: [1](https://two.example/a_(b_(c))), [1](<https://two.example/c d> "e"), [f](https://two.example/[1]).',
    '- in a list: [1] (page 3), [1](page 4 there)\n\n  ```\n  c[1]\n\n  e[1]\n  ```\n\n      g[1]\n\n  after [1]',
    '~~~\n[1]: e\n~~~',
    '> [1]: https://two.example/ "Two"\n\n[two words]: https://two.example/words\n[only]: https://two.example/only'
  ].join('\n\n');
  const third = 'Smith [1] and a[1]';
  const chats = [claudeChat('First', first), claudeChat('Second', second, 'As [two words] say'), claudeChat('Third', third)];

  const file = await exportedFile(...chats);
  const [one, two, says, three] = file.split(/^### .*\n\n/m).slice(1).map((part) => part.split('\n\n---\n\n')[0].trimEnd());
  const own = links(second);
  assert.deepEqual(own.filter((link) => link.endsWith(' https://two.example/')).length, 7);
  assert.deepEqual(links(file).filter((link) => !link.includes('claude.ai')), [...links(first), ...own]);
  assert.equal(one, first.replaceAll('[1]', '[1-2]'));
  assert.equal(two, [
    'See [docs][1-3], [1][1-3], [1][1-3], ![][1-3] and [1][two words-2][].',
    '    d[1]\n\nh\n[1][1-3]: i',
    'Not a link: \\[1], `a[1][]`, ``b`[1]``. Its own address: [1](https://two.example/a_(b_(c))), [1](<https://two.example/c d> "e"), [f](https://two.example/[1]).',
    '- in a list: [1][1-3] (page 3), [1][1-3](page 4 there)\n\n  ```\n  c[1]\n\n  e[1]\n  ```\n\n      g[1]\n\n  after [1][1-3]',
    '~~~\n[1]: e\n~~~',
    '> [1-3]: https://two.example/ "Two"\n\n[two words-2]: https://two.example/words\n[only]: https://two.example/only'
  ].join('\n\n'));
  assert.equal(says, 'As [two words] say');
  assert.equal(three, third);
  assert.equal(await exported({ type: 'text', text: second }), second, 'the only message with a label keeps it');

  const others = await exportedFile(
    claudeChat('Taken', first, 'see [1-2] and [1]', 'line\r\n\r\n    a\r\n    b[1]\r\n\r\n[1]\r\n\r\n[1]: https://three.example/'),
    claudeChat('Bracket', '[a\\]b]\n\n[a\\]b]: https://four.example/', '[a\\]b]\n\n[a\\]b]: https://five.example/')
  );
  assert.match(others, /\[docs\]\[1-3\]/, 'a name that is in the file is not used again');
  assert.match(others, /\r\n {4}b\[1\]\r\n\r\n\[1\]\[1-4\]\r\n\r\n\[1-4\]: https:\/\/three/);
  assert.deepEqual(links(others).slice(-2), ['a]b https://four.example/', 'a]b https://five.example/']);
});

test('the title of an exported chat reads as it was written', async () => {
  for (const title of ['When to use <section> in HTML', 'What does __init__ do', 'List<String> & `x` #2', 'Plan 1.5, step (a)']) {
    const [heading] = marked.lexer(await exportedFile(claudeChat(title, 'go')));
    const node = new JSDOM(marked.parser([heading])).window.document.querySelector('h1');
    assert.equal(node.textContent, title);
  }
  assert.match(await exportedFile(claudeChat('Plan 1.5, step (a)', 'go')), /^# Plan 1\.5, step \(a\)\n/);
});

test('names in exported tool blocks read as they were written', async () => {
  const names = ['__init__.py', '*draft*', 'List<String>.java', 'a`b`.txt', '~~old~~.doc', 'R&amp;D.pdf', 'C:\\dir\\', 'my_bash_tool', "Zoë's plan [1], v2 & more.pdf"];
  for (const name of names) {
    const chat = claudeChat('Names', [{ type: 'tool_use', name, integration_name: name, input: { [name]: 'a\nb' } }]);
    chat.chat_messages[0].files = [{ file_name: name }];
    const text = await exportedFile(chat);
    const { document } = new JSDOM(marked.parse(text.split(/^### .*\n\n/m)[1])).window;
    const [call, integration, input, file] = [...document.querySelectorAll('p')].map((node) => node.textContent);
    assert.deepEqual([call, integration, input, file], [`Tool Call: ${name}`, `Integration: ${name}`, `${name}:`, `File: ${name}`]);
  }
  assert.match(await exported(toolCall), /^\*\*Tool Call: my_bash_tool\*\*\n/, 'a name that needs no change stays as it is');
});

test('exported tool blocks are markdown, not html', async () => {
  assert.equal(await exported(toolCall, toolResult), [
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

test('tables and links in tool blocks are exported as markdown', async () => {
  const result = (display) => ({ type: 'tool_result', name: 'web', display_content: display });
  const text = await exported(
    result({ type: 'table', table: [['Name', 'a|b'], ['first_one_', '1\n2'], ['<b>', 3, null, 'extra']] }),
    result({ type: 'rich_link', link: { title: 'My [page]', url: 'https://example.com/a b', source: 'Web' } }),
    result({ type: 'rich_content', content: [{ title: 'One', url: 'https://example.com/1' }, { title: 'No *link*' }] })
  );
  const [, table, link, list] = text.split('**Tool Result: web**\n\n').map((part) => part.trim());
  assert.equal(table, 'Table:\n\n| Name | a\\|b |  |  |\n| --- | --- | --- | --- |\n| first\\_one\\_ | 1<br>2 |  |  |\n| \\<b\\> | 3 |  | extra |');
  assert.equal(link, 'Link:\n\n[My \\[page\\]](<https://example.com/a%20b>) — Web');
  assert.equal(list, 'Items:\n\n- [One](<https://example.com/1>)\n- No \\*link\\*');
});
