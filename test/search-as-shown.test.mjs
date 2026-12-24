import assert from 'node:assert/strict';
import test from 'node:test';
import { claudeChat, loadApp } from './load-app.mjs';

function appWithChats(...chats) {
  const { window } = loadApp();
  const { UCS } = window;
  const { conversations, providerCounts } = UCS.parseFileContent(JSON.stringify(chats), 'export.json');
  UCS.addConversationsToState(conversations, 'file', 'export.json', providerCounts);
  const search = (query, exact = true) => {
    UCS.state.search.exact = exact;
    UCS.state.fuse = null;
    UCS.state.search.query = query;
    UCS.applySearch();
    return Array.from(UCS.state.search.results, (chat) => chat.title).sort();
  };
  const marked = () => {
    UCS.renderConversation(UCS.state.search.results[0].uid);
    return Array.from(window.document.querySelectorAll('.message-content .highlight'), (mark) => mark.textContent);
  };
  return { UCS, search, marked };
}

test('a phrase is found the way it looks on the page', () => {
  for (const [written, typed, shown = written] of [
    ['one  two\u00a0three\u202ffour', 'one two three four'],
    ['one two', 'one   two'],
    ['a long\u2011term plan\u2010b', 'long-term plan-b', 'long\u2011term plan\u2010b'],
    ['a long-term plan', 'long\u2011term plan', 'long-term plan'],
    ['it\u2019s \u201cdone\u201d', 'it\'s "done"'],
    ['it\'s "done"', '\u201cdone\u201d', '"done"'],
    ['\u2018a\u2019', "'a'"],
    ['2*"done"', '"done"', '"done"'],
    ['Cafe\u0301 list', 'caf\u00e9 list'],
    ['Caf\u00e9 list', 'cafe\u0301 list'],
    ['\u0130stanbul trip', 'istanbul TRIP'],
    ['I\u0307stanbul trip', 'istanbul trip'],
    ['istanbul trip', '\u0130stanbul'.normalize('NFD'), 'istanbul'],
    ['f(x) = [a|b]? $5.00 ^ {2} \\n +1', 'f(x) = [a|b]? $5.00 ^ {2} \\n +1']
  ]) {
    const { search, marked } = appWithChats(claudeChat('One', written), claudeChat('Other', 'nothing'));
    assert.deepEqual(search(typed), ['One'], JSON.stringify([written, typed]));
    assert.deepEqual(marked(), [shown], JSON.stringify([written, typed]));
  }
});

test('line breaks and Markdown signs do not hide a phrase', () => {
  const { search } = appWithChats(claudeChat('One', '**Key point:** back up\nthe ***vault*** first, `now`, and ~~never~~ snake_case'));
  for (const typed of ['Key point: back up the', 'the vault first', 'first, now, and never snake', '**Key point:** back', 'point:** back', 'snake_case']) {
    assert.deepEqual(search(typed), ['One'], typed);
  }
});

test('text that looks different is not found', () => {
  const { search } = appWithChats(claudeChat('One', 'resume the back-up of a.b and c d , naive together snake_case'));
  for (const typed of ['r\u00e9sum\u00e9', 'back up', 'backup', 'a b', 'axb', 'cd', 'c d,', 'the of', 'to gether', 'snakecase', 'nai\u0308ve', '\u0301', '**']) {
    assert.deepEqual(search(typed), [], typed);
  }
});

test('a pasted text of any length is found and marked', () => {
  const words = Array.from({ length: 1500 }, (_, index) => `w${index}, "x"`).join(' ');
  const { search, marked } = appWithChats(claudeChat('One', `Start ${words} end`));
  assert.deepEqual(search(words), ['One']);
  assert.equal(marked().join(''), words);
  assert.deepEqual(search(words.replace('w1499,', 'other,')), [], 'the last words count too');
  assert.deepEqual(search(words.replace('w0,', 'other,')), [], 'the first words count too');
});

test('all parts of a long text must follow each other', () => {
  const [a, b] = ['a'.repeat(100), 'b'.repeat(100)];
  const women = '\u{1f469}'.repeat(130);
  const { search, marked } = appWithChats(
    claudeChat('Swapped', `${b}${a}`),
    claudeChat('Apart', `${a} ${b}`),
    claudeChat('Together', `${a}${a}${b}`),
    claudeChat('Emoji', `${women}!`),
    claudeChat('Signs', `x ${'*'.repeat(150)} y`)
  );
  assert.deepEqual(search(a + b), ['Together']);
  assert.deepEqual(marked(), [a + b]);
  assert.deepEqual(search(a + a), ['Together']);
  assert.deepEqual(search(`${a} ${b}`), ['Apart']);
  assert.deepEqual(search(`${women.slice(4)}!`), ['Emoji']);
  assert.deepEqual(search(`${women}?`), []);
  assert.deepEqual(search('*'.repeat(150)), ['Signs']);
});

test('marking the hits changes no text', () => {
  const { UCS, search, marked } = appWithChats(claudeChat('One', 'See two, two and twotwo here'));
  search('two');
  assert.deepEqual(marked(), ['two', 'two', 'two', 'two']);
  const message = UCS.elements.conversationContent.querySelector('.message-content');
  assert.equal(message.textContent.trim(), 'See two, two and twotwo here');
});

test('turning Exact match off never removes a chat', () => {
  const { UCS, search } = appWithChats(claudeChat('Plot in R', 'a'), claudeChat('Mirror', 'current'), claudeChat('Trip', '\u65c5 to Kyoto'));
  for (const typed of ['R', 'r', '\u65c5', 'current', 'a']) {
    const exact = search(typed);
    assert.ok(exact.length, typed);
    const similar = search(typed, false);
    assert.deepEqual(exact.filter((title) => !similar.includes(title)), [], typed);
  }
  assert.deepEqual(search('curent', false), ['Mirror'], 'similar spellings are found');
});

test('Exact match does not ask for similar chats', () => {
  const { UCS, search } = appWithChats(claudeChat('One', 'apple'), claudeChat('Two', 'maple'));
  search('apple');
  UCS.state.fuse = { search: () => UCS.state.conversations.map((item) => ({ item })) };
  UCS.applySearch();
  assert.deepEqual(Array.from(UCS.state.search.results, (chat) => chat.title), ['One']);
});

test('titles and messages are searched only when their box is on', () => {
  const { UCS, search } = appWithChats(claudeChat('Apple', 'pear'), claudeChat('Pear', 'apple'));
  for (const [scopeTitles, scopeMessages, expected] of [[true, true, ['Apple', 'Pear']], [true, false, ['Apple']], [false, true, ['Pear']], [false, false, []]]) {
    Object.assign(UCS.state.search, { scopeTitles, scopeMessages });
    for (const exact of [true, false]) {
      assert.deepEqual(search('apple', exact), expected, JSON.stringify([scopeTitles, scopeMessages, exact]));
    }
  }
});
