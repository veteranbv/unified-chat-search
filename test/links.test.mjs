import assert from 'node:assert/strict';
import test from 'node:test';
import { claudeChat, loadApp, openApp } from './load-app.mjs';

const linksOf = (message) => [...message.querySelectorAll('a')].map((link) => [link.getAttribute('href'), link.target, link.rel]);
const safe = (address) => [address, '_blank', 'noopener noreferrer'];

test('every link in a message opens in a new tab and does not tell the site where it was', () => {
  const answer = openApp([claudeChat('Links', 'go', '[one](https://a.example/1 "t"), <https://a.example/2>, https://a.example/3\n\n- [four][4]\n\n[4]: https://a.example/4')])
    .open('Links').messages[1];
  assert.deepEqual(linksOf(answer), [1, 2, 3, 4].map((n) => safe(`https://a.example/${n}`)));
});

test('a linked image opens like any other link', () => {
  const answer = openApp([claudeChat('Links', 'go', '[![Build](https://ci.example/badge.svg)](https://ci.example/run) ![cat](https://pics.example/cat.png)')])
    .open('Links').messages[1];
  assert.deepEqual(linksOf(answer), [safe('https://ci.example/run'), safe('https://pics.example/cat.png')]);
});

test('a link cannot choose its own target', () => {
  const { window } = loadApp();
  for (const [given, want] of [
    ['<a href="https://a.example/" target="_self" rel="opener">x</a>', safe('https://a.example/')],
    ['<a href="https://a.example/" target="_blank" rel="noopener">x</a>', safe('https://a.example/')]
  ]) {
    const holder = window.document.createElement('div');
    holder.innerHTML = window.UCS.sanitizeHtml(given);
    assert.deepEqual(linksOf(holder), [want], given);
  }
});

test('a link without a usable address stays plain', () => {
  const answer = openApp([claudeChat('Links', 'go', '[x](javascript:void(0)) [y](#top)')]).open('Links').messages[1];
  assert.deepEqual(linksOf(answer), [[null, '', ''], [null, '', '']]);
});

test('a link in the result of a tool opens like any other link', () => {
  const found = { type: 'rich_content', content: [{ title: 'Docs', url: 'https://a.example/docs' }] };
  const answer = openApp([claudeChat('Links', 'go', [
    { type: 'tool_use', name: 'web_search', input: { query: 'docs' } },
    { type: 'tool_result', name: 'web_search', content: [], display_content: found }
  ])]).open('Links').messages[1];
  assert.deepEqual(linksOf(answer), [safe('https://a.example/docs')]);
});
