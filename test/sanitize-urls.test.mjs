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
    '<button formaction="javascript:alert(1)">x</button>',
    '<form action="javascript:void(0)"></form>',
    '<a href="JaVaScRiPt:void(0)">x</a>',
    '<a href="&#9;javascript:void(0)">x</a>',
    '<a href="&#1;javascript:void(0)">x</a>',
    '<a href="java&#9;script:void(0)">x</a>',
    '<a href="javascript&#58;void(0)">x</a>',
    '<a href="javascript&colon;void(0)">x</a>',
    '<a href="vbscript:x">x</a>'
  ];
  for (const html of blocked) {
    assert.deepEqual(urlAttributes(html), [], html);
  }

  const image = '<img src="https://example.com/x.png" onerror="alert(1)">';
  assert.equal(/onerror/i.test(sanitize(image)), false);
  assert.deepEqual(urlAttributes(image), ['href=https://example.com/x.png'], 'a link, not an image');
});

test('message html drops svg elements that can write a link href later', () => {
  const { window } = loadApp();
  const sanitize = (html) => String(window.UCS.sanitizeHtml(html));
  const link = (inner) => `<svg><a>${inner}<rect width="9" height="9"></rect></a></svg>`;
  for (const inner of [
    '<animate attributeName="href" values="javascript:void(0)" fill="freeze"/>',
    '<set attributeName="href" to="javascript:void(0)"/>',
    '<SET attributeName="xlink:href" to="java&#10;script:void(0)"/>'
  ]) {
    assert.equal(sanitize(link(inner)), link(''), inner);
  }
  assert.doesNotMatch(sanitize('<svg><a xlink:href="javascript:void(0)">x</a></svg>'), /href/);
});
