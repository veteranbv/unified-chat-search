import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function repoRoot() {
  return root;
}

export function loadApp() {
  const htmlPath = path.join(root, 'index.html');
  const html = fs.readFileSync(htmlPath, 'utf8')
    .replace(/<script\s+src=[^>]+>\s*<\/script>/g, '')
    .replace(
      'init();',
      `globalThis.UCS = {
        parseFileContent,
        sanitizeHtml,
        exportConversations,
        addConversationsToState,
        persistPreference,
        persistSearchScopes,
        restorePreferences,
        state,
        elements
      };
      init();`
    );
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    url: 'https://localhost/'
  });
  const { window } = dom;
  if (!window.UCS) {
    throw new Error('page script did not expose UCS');
  }
  const downloads = [];
  window.URL.createObjectURL = () => 'blob:test';
  window.URL.revokeObjectURL = () => {};
  window.HTMLAnchorElement.prototype.click = function onDownloadClick() {
    downloads.push({ fileName: this.download });
  };
  return { window, downloads, dom };
}
