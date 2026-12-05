import assert from 'node:assert/strict';
import test from 'node:test';
import { loadApp } from './load-app.mjs';

test('message html keeps https links and drops every other url', () => {
  const { window } = loadApp();
  const sanitize = (html) => String(window.UCS.sanitizeHtml(html));
  const urlAttributes = (html) => {
    const doc = new window.DOMParser().parseFromString(sanitize(html), 'text/html');
    const found = [];
    doc.querySelectorAll('*').forEach((node) => {
      for (const name of ['href', 'src', 'action', 'formaction']) {
        if (node.hasAttribute(name)) {
          found.push(`${name}=${node.getAttribute(name)}`);
        }
      }
    });
    return found;
  };

  assert.deepEqual(
    urlAttributes('<a href="https://example.com/a">ok</a>'),
    ['href=https://example.com/a']
  );

  const blocked = [
    '<a href="javascript:alert(1)">x</a>',
    '<a href=" javascript:alert(1)">x</a>',
    '<a href="java\nscript:alert(1)">x</a>',
    '<a href="data:text/html,hi">x</a>',
    '<img src="data:text/html,hi">',
    '<button formaction="javascript:alert(1)">x</button>'
  ];
  for (const html of blocked) {
    assert.deepEqual(urlAttributes(html), [], html);
  }

  const image = '<img src="https://example.com/x.png" onerror="alert(1)">';
  assert.equal(/onerror/i.test(sanitize(image)), false);
  assert.deepEqual(urlAttributes(image), ['src=https://example.com/x.png']);
});
