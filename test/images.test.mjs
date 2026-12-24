import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { chatGptChat, claudeChat, openApp, repoRoot } from './load-app.mjs';

const answerWith = (markdown) => openApp([claudeChat('Pictures', 'go', markdown)]).open('Pictures').messages[1];

test('an image in a message becomes a link and is not loaded', () => {
  const answer = answerWith('Look: ![A <b>cat</b>](https://pics.example/cat.png?user=1 "My cat") done');
  assert.equal(answer.querySelectorAll('img').length, 0);
  assert.equal(answer.textContent.trim(), 'Look: Image not loaded: A <b>cat</b> done');
  const link = answer.querySelector('a');
  assert.equal(link.href, 'https://pics.example/cat.png?user=1');
  assert.equal(link.target, '_blank');
  assert.equal(link.rel, 'noopener noreferrer');
});

test('every image in a message becomes a link', () => {
  const answer = answerWith('![one](https://pics.example/1.png) ![two](https://pics.example/2.png)\n\n- ![three](https://pics.example/3.png)');
  assert.equal(answer.querySelectorAll('img').length, 0);
  assert.deepEqual([...answer.querySelectorAll('a')].map((link) => link.href), [1, 2, 3].map((n) => `https://pics.example/${n}.png`));
});

test('an image without a usable address is named but not linked', () => {
  for (const address of ['javascript:void(0)', 'data:image/png;base64,AAAA', '/local.png']) {
    const answer = answerWith(`![chart](${address})`);
    assert.equal(answer.querySelectorAll('img, a').length, 0, address);
    assert.equal(answer.textContent.trim(), 'Image not loaded: chart', address);
  }
  assert.equal(answerWith('![](https://pics.example/a.png)').textContent.trim(), 'Image not loaded');
});

test('an image inside a link keeps the link around it', () => {
  const answer = answerWith('[![Build](https://ci.example/badge.svg)](https://ci.example/run) after');
  const links = [...answer.querySelectorAll('a')];
  assert.deepEqual(links.map((link) => [link.href, link.textContent]), [['https://ci.example/run', 'Image not loaded: Build']]);
  assert.equal(answer.textContent.trim(), 'Image not loaded: Build after');
});

test('an uploaded ChatGPT image is named', () => {
  const content = { content_type: 'multimodal_text', parts: [{ content_type: 'image_asset_pointer', asset_pointer: 'file-service://file-1' }, 'what is this?'] };
  const { open } = openApp([chatGptChat('Upload', { author: { role: 'user' }, content })]);
  const [message] = open('Upload').messages;
  assert.equal(message.querySelectorAll('img, a').length, 0);
  assert.equal(message.textContent.trim().replace(/\s+/g, ' '), 'Image not loaded what is this?');
});

test('the browser is told not to load images from other sites', () => {
  const { document } = new JSDOM(fs.readFileSync(path.join(repoRoot(), 'index.html'), 'utf8')).window;
  const policy = document.querySelector('meta[http-equiv="Content-Security-Policy"]').content;
  assert.equal(policy.match(/img-src([^;]*)/)[1].trim(), 'data:');
});
