import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function repoRoot() {
  return root;
}

/** The CDN scripts of the page: the file in node_modules and the hash the page expects. */
export function cdnScripts() {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const tags = html.matchAll(/src="https:\/\/cdn\.jsdelivr\.net\/npm\/([a-z.]+)@[^/]+\/([^"]+)"\s+integrity="([^"]+)"/g);
  return [...tags].map(([, name, file, integrity]) => ({
    integrity,
    source: fs.readFileSync(path.join(root, 'node_modules', name, file), 'utf8')
  }));
}

export function loadApp({ blockStorage = false } = {}) {
  const htmlPath = path.join(root, 'index.html');
  const html = fs.readFileSync(htmlPath, 'utf8')
    .replace(/<script\s+src=[^>]+>\s*<\/script>/g, '')
    .replace(
      'init();',
      `globalThis.UCS = {
        parseFileContent,
        ingestFiles,
        sanitizeHtml,
        exportConversations,
        addConversationsToState,
        persistPreference,
        persistSearchScopes,
        restorePreferences,
        renderConversation,
        applySearch,
        state,
        elements
      };
      init();`
    );
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    url: 'https://localhost/',
    beforeParse(window) {
      if (blockStorage) {
        // what a browser does when the person blocks site data
        Object.defineProperty(window, 'localStorage', { get() { throw new window.DOMException('denied', 'SecurityError'); } });
      }
    }
  });
  const { window } = dom;
  if (!window.UCS) {
    throw new Error('page script did not expose UCS');
  }
  // JSZip yields through postMessage in a browser. jsdom does not deliver that, so give it the Node timer.
  window.setImmediate = setImmediate;
  cdnScripts().forEach(({ source }) => window.eval(source));
  const downloads = [];
  let blob = null;
  window.URL.createObjectURL = (value) => {
    blob = value;
    return 'blob:test';
  };
  window.URL.revokeObjectURL = () => {};
  window.HTMLAnchorElement.prototype.click = function onDownloadClick() {
    downloads.push({ fileName: this.download, blob });
  };
  return { window, downloads, dom };
}

/** Loads one export and returns a function that opens a chat by title. */
export function openApp(payload) {
  const app = loadApp();
  const { UCS } = app.window;
  const { conversations, providerCounts } = UCS.parseFileContent(JSON.stringify(payload), 'export.json');
  UCS.addConversationsToState(conversations, 'file', 'export.json', providerCounts);
  const open = (title) => {
    const conversation = conversations.find((item) => item.title === title);
    UCS.renderConversation(conversation.uid);
    return {
      conversation,
      messages: [...UCS.elements.conversationContent.querySelectorAll('.message-content')]
    };
  };
  return { ...app, open };
}

/** A ChatGPT chat. Each message is its author, content and other fields, in order. */
export function chatGptChat(title, ...messages) {
  const mapping = {};
  messages.forEach((message, index) => {
    mapping[index] = { id: String(index), parent: index ? String(index - 1) : null, children: [], message };
  });
  return { conversation_id: title, title, create_time: 1750000000, mapping, current_node: String(messages.length - 1) };
}

export function claudeChat(name, ...contents) {
  return {
    uuid: name,
    name,
    created_at: '2026-01-02T03:04:05Z',
    chat_messages: contents.map((content, index) => ({
      uuid: `${name}-${index}`,
      sender: index % 2 ? 'assistant' : 'human',
      content: typeof content === 'string' ? [{ type: 'text', text: content }] : content
    }))
  };
}
