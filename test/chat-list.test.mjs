import assert from 'node:assert/strict';
import test from 'node:test';
import { claudeChat, openApp } from './load-app.mjs';

function start() {
  const { window } = openApp([claudeChat('One', 'apple'), claudeChat('Two', 'pear')]);
  const { UCS, document } = window;
  UCS.elements.toggleOrder.click();
  const buttons = () => [...document.querySelectorAll('.conversation-card button.title')];
  return {
    window,
    document,
    UCS,
    content: UCS.elements.conversationContent,
    button: (title) => buttons().find((node) => node.textContent === title),
    current: () => buttons().filter((node) => node.getAttribute('aria-current') === 'true').map((node) => node.textContent),
    open: () => [...document.querySelectorAll('.conversation-card.open .title')].map((node) => node.textContent)
  };
}

test('every chat in the list is a button that opens it', () => {
  const app = start();
  assert.deepEqual(app.current(), []);
  app.button('Two').click();
  assert.equal(app.document.getElementById('conversation-title').textContent, 'Two');
  assert.deepEqual([app.current(), app.open()], [['Two'], ['Two']]);
  app.button('One').click();
  assert.deepEqual([app.current(), app.open()], [['One'], ['One']]);
  app.UCS.elements.toggleOrder.click();
  assert.deepEqual([app.current(), app.open()], [['One'], ['One']]);
});

test('the checkbox of a chat has a name and does not open the chat', () => {
  const app = start();
  const box = app.document.querySelector('.conversation-card input[aria-label="Select Two"]');
  box.click();
  assert.deepEqual([...app.UCS.state.selectedIds], ['claude-Two']);
  assert.deepEqual(app.current(), []);
});

test('the messages can be scrolled with the keyboard', () => {
  const { content } = start();
  assert.equal(content.tabIndex, 0);
  assert.equal(content.getAttribute('aria-labelledby'), 'conversation-title');
});

test('switching markdown keeps the place, another chat starts where it was left', () => {
  const app = start();
  // jsdom has no layout: like a browser, go to the top when the content is replaced
  let top = 0;
  Object.defineProperty(app.content, 'scrollTop', {
    get: () => top,
    set: (value) => { top = value; }
  });
  const clear = Object.getOwnPropertyDescriptor(app.window.Element.prototype, 'innerHTML');
  Object.defineProperty(app.content, 'innerHTML', {
    get() { return clear.get.call(this); },
    set(value) { top = 0; clear.set.call(this, value); }
  });
  for (const remember of [true, false]) {
    if (app.UCS.elements.rememberScrollToggle.checked !== remember) {
      app.UCS.elements.rememberScrollToggle.click();
    }
    app.button('One').click();
    top = 300;
    app.UCS.elements.markdownToggle.click();
    assert.equal(top, 300);
    app.button('Two').click();
    assert.equal(top, 0);
    app.button('One').click();
    assert.equal(top, remember ? 300 : 0);
  }
});

test('select all selects nothing when there is nothing to search in', () => {
  const app = start();
  const { elements, state } = app.UCS;
  elements.scopeExact.click();
  state.search.query = 'apple';
  elements.scopeTitles.click();
  assert.equal(app.document.querySelectorAll('.conversation-card').length, 1);
  elements.scopeMessages.click();
  assert.equal(app.document.querySelectorAll('.conversation-card').length, 0);
  assert.equal(elements.selectAll.disabled, true);
  elements.selectAll.disabled = false;
  elements.selectAll.click();
  assert.equal(state.selectedIds.size, 0);
});
