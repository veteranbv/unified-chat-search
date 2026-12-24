import assert from 'node:assert/strict';
import test from 'node:test';
import { claudeChat, loadApp } from './load-app.mjs';

/** The CSS rules, for any window size, that hide an element or something around it in the sidebar. */
function rulesThatHide(document, element) {
  const rules = (list) => [...list].flatMap((rule) => (rule.cssRules ? rules(rule.cssRules) : [rule]));
  const around = [];
  for (let node = element; !node.matches('.sidebar'); node = node.parentElement) {
    around.push(node);
  }
  return [...document.styleSheets]
    .flatMap((sheet) => rules(sheet.cssRules))
    .filter((rule) => rule.style?.display === 'none' && around.some((node) => node.matches(rule.selectorText)))
    .map((rule) => rule.selectorText);
}

test('an open sidebar shows the search, the files and the export in a window of any size', () => {
  const { window } = loadApp();
  const { document, UCS } = window;
  const { conversations, providerCounts } = UCS.parseFileContent(JSON.stringify([claudeChat('One', 'text')]), 'export.json');
  UCS.addConversationsToState(conversations, 'file', 'export.json', providerCounts);
  const parts = [UCS.elements.searchInput, UCS.elements.exportSelected, document.querySelector('[data-section="files"] .section-body')];

  assert.equal(document.body.classList.contains('sidebar-collapsed'), false);
  for (const part of parts) {
    assert.deepEqual(rulesThatHide(document, part), [], part.id || part.className);
  }
  UCS.elements.brandToggle.click();
  assert.equal(document.body.classList.contains('sidebar-collapsed'), true);
  for (const part of parts) {
    assert.notDeepEqual(rulesThatHide(document, part), [], part.id || part.className);
  }
  UCS.elements.brandToggle.click();
  assert.deepEqual(rulesThatHide(document, parts[0]), []);
});
