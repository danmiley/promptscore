import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { MSG_TYPES, getSiteLabel, pickTargetTab } from '../extension/lib/bridge/protocol.js';
import { createTabBridge } from '../extension/lib/bridge/tab-bridge.js';

/**
 * Create a lightweight fake Chrome Event emitter (`addListener`/`removeListener`/`emit`).
 */
function createChromeEvent() {
  const listeners = new Set();
  return {
    addListener(fn) {
      listeners.add(fn);
    },
    removeListener(fn) {
      listeners.delete(fn);
    },
    emit(...args) {
      for (const fn of [...listeners]) {
        fn(...args);
      }
    },
    listenerCount() {
      return listeners.size;
    },
  };
}

/**
 * Create a lightweight fake window EventTarget for `focus` events.
 */
function createWindowTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    dispatch(type, event = { type }) {
      for (const fn of [...(listeners.get(type) || [])]) {
        fn(event);
      }
    },
    listenerCount(type) {
      return listeners.get(type)?.size ?? 0;
    },
  };
}

/**
 * Create a configurable mock Chrome MV3 API object.
 */
function createMockChrome({
  tabs = [],
  onSendMessage,
  onExecuteScript,
  includeScripting = true,
} = {}) {
  const onMessage = createChromeEvent();
  const onActivated = createChromeEvent();
  const calls = {
    query: [],
    sendMessage: [],
    executeScript: [],
  };

  const chromeApi = {
    runtime: {
      lastError: null,
      onMessage,
    },
    tabs: {
      onActivated,
      query(queryInfo, cb) {
        calls.query.push(queryInfo);
        cb(tabs);
      },
      sendMessage(tabId, message, cb) {
        calls.sendMessage.push({ tabId, message });
        const result = onSendMessage ? onSendMessage(tabId, message, calls.sendMessage.length) : {};
        chromeApi.runtime.lastError = result?.lastError ?? null;
        cb(result?.response);
        chromeApi.runtime.lastError = null;
      },
    },
  };

  if (includeScripting) {
    chromeApi.scripting = {
      executeScript(spec) {
        calls.executeScript.push(spec);
        if (onExecuteScript) {
          return onExecuteScript(spec);
        }
        return Promise.resolve([{ result: undefined }]);
      },
    };
  }

  return { chromeApi, calls, onMessage, onActivated };
}

describe('protocol.js', () => {
  it('exposes frozen MSG_TYPES constants', () => {
    assert.deepEqual(MSG_TYPES, {
      GET_PROMPT: 'GET_PROMPT',
      REPLACE_PROMPT: 'REPLACE_PROMPT',
      PROMPT_CHANGED: 'PROMPT_CHANGED',
    });
    assert.equal(Object.isFrozen(MSG_TYPES), true);
  });

  it('maps known and generic URLs in getSiteLabel', () => {
    assert.equal(getSiteLabel('https://claude.ai/chat/123'), 'Claude.ai');
    assert.equal(getSiteLabel('https://chatgpt.com/c/abc'), 'ChatGPT');
    assert.equal(getSiteLabel('https://chat.openai.com/'), 'ChatGPT');
    assert.equal(getSiteLabel('http://localhost:8080/chat'), 'Local Chat');
    assert.equal(getSiteLabel('http://127.0.0.1:4173/index.html'), 'Local Chat');
    assert.equal(getSiteLabel('https://gemini.google.com/app'), 'gemini.google.com');
    assert.equal(getSiteLabel('not a valid url'), 'Active Tab');
    assert.equal(getSiteLabel('about:blank'), 'Active Tab');
    assert.equal(getSiteLabel(''), 'Active Tab');
    assert.equal(getSiteLabel(null), 'Active Tab');
    assert.equal(getSiteLabel(undefined), 'Active Tab');
  });

  it('picks active non-extension tab, falls back to first non-extension tab, or returns null', () => {
    const extTab = { id: 1, active: true, url: 'chrome-extension://abc/sidepanel.html' };
    const claudeTab = { id: 2, active: false, url: 'https://claude.ai/new' };
    const chatgptTab = { id: 3, active: true, url: 'https://chatgpt.com/' };

    assert.equal(pickTargetTab([extTab, claudeTab, chatgptTab]), chatgptTab);
    assert.equal(pickTargetTab([extTab, claudeTab]), claudeTab);
    assert.equal(pickTargetTab([extTab]), null);
    assert.equal(pickTargetTab([{ id: 4, active: true }]), null);
    assert.equal(pickTargetTab([]), null);
    assert.equal(pickTargetTab(null), null);
  });
});

describe('createTabBridge — queryActivePrompt', () => {
  it('degrades to local mode when chrome.tabs.query is unavailable', async () => {
    const bridge = createTabBridge({ chromeApi: null, windowTarget: null });
    const result = await bridge.queryActivePrompt();

    assert.deepEqual(result, {
      mode: 'local',
      statusLabel: 'Local Mode',
      siteLabel: null,
      text: null,
      source: 'local',
      connected: false,
      tabId: null,
      toastMessage: null,
    });
    assert.equal(bridge.getActiveTabId(), null);
  });

  it('returns empty No Active Tab when tabs query returns empty list', async () => {
    const { chromeApi } = createMockChrome({ tabs: [] });
    const bridge = createTabBridge({ chromeApi, windowTarget: null });
    const result = await bridge.queryActivePrompt();

    assert.equal(result.mode, 'empty');
    assert.equal(result.statusLabel, 'No Active Tab');
    assert.equal(result.connected, false);
    assert.equal(result.tabId, null);
    assert.equal(bridge.getActiveTabId(), null);
  });

  it('returns empty No Chat Tab when only chrome-extension tabs exist', async () => {
    const { chromeApi } = createMockChrome({
      tabs: [{ id: 10, active: true, url: 'chrome-extension://ext/sidepanel.html' }],
    });
    const bridge = createTabBridge({ chromeApi, windowTarget: null });
    const result = await bridge.queryActivePrompt();

    assert.equal(result.mode, 'empty');
    assert.equal(result.statusLabel, 'No Chat Tab');
    assert.equal(result.connected, false);
    assert.equal(bridge.getActiveTabId(), null);
  });

  it('reads prompt directly on first GET_PROMPT success', async () => {
    const { chromeApi, calls } = createMockChrome({
      tabs: [{ id: 42, active: true, url: 'https://claude.ai/chat/1' }],
      onSendMessage: () => ({
        response: { success: true, text: 'Refactor the parser module.', source: 'composer' },
      }),
    });
    const bridge = createTabBridge({ chromeApi, windowTarget: null });
    const result = await bridge.queryActivePrompt();

    assert.deepEqual(result, {
      mode: 'tab',
      statusLabel: 'Claude.ai (composer)',
      siteLabel: 'Claude.ai',
      text: 'Refactor the parser module.',
      source: 'composer',
      connected: true,
      tabId: 42,
      toastMessage: '✦ Read composer from Claude.ai',
    });
    assert.equal(bridge.getActiveTabId(), 42);
    assert.equal(calls.executeScript.length, 0);
    assert.deepEqual(calls.sendMessage, [{ tabId: 42, message: { type: MSG_TYPES.GET_PROMPT } }]);
  });

  it('returns Connected status when content script responds without prompt text', async () => {
    const { chromeApi, calls } = createMockChrome({
      tabs: [{ id: 7, active: true, url: 'https://chatgpt.com/' }],
      onSendMessage: () => ({
        response: { success: false, text: '', source: 'none' },
      }),
    });
    const bridge = createTabBridge({ chromeApi, windowTarget: null });
    const result = await bridge.queryActivePrompt();

    assert.deepEqual(result, {
      mode: 'tab',
      statusLabel: 'Connected: ChatGPT',
      siteLabel: 'ChatGPT',
      text: '',
      source: 'none',
      connected: true,
      tabId: 7,
      toastMessage: null,
    });
    assert.equal(calls.executeScript.length, 0);
  });

  it('dynamically injects content script and retries GET_PROMPT on initial lastError', async () => {
    const { chromeApi, calls } = createMockChrome({
      tabs: [{ id: 99, active: true, url: 'http://127.0.0.1:4173/chat' }],
      onSendMessage: (_tabId, _msg, attempt) => {
        if (attempt === 1) {
          return { lastError: { message: 'Could not establish connection.' }, response: undefined };
        }
        return {
          response: { success: true, text: 'Write unit tests for bridge.', source: 'selection' },
        };
      },
    });
    const bridge = createTabBridge({
      contentScriptFile: 'custom_content.js',
      chromeApi,
      windowTarget: null,
    });
    const result = await bridge.queryActivePrompt();

    assert.deepEqual(calls.executeScript, [
      { target: { tabId: 99 }, files: ['custom_content.js'] },
    ]);
    assert.equal(calls.sendMessage.length, 2);
    assert.deepEqual(result, {
      mode: 'tab',
      statusLabel: 'Local Chat (selection)',
      siteLabel: 'Local Chat',
      text: 'Write unit tests for bridge.',
      source: 'selection',
      connected: true,
      tabId: 99,
      toastMessage: '✦ Connected to Local Chat',
    });
    assert.equal(bridge.getActiveTabId(), 99);
  });

  it('returns Connected status when dynamic injection succeeds but composer is empty', async () => {
    const { chromeApi } = createMockChrome({
      tabs: [{ id: 12, active: true, url: 'https://claude.ai/new' }],
      onSendMessage: (_tabId, _msg, attempt) => {
        if (attempt === 1) {
          return { response: undefined };
        }
        return { response: { success: false, text: '', source: 'composer' } };
      },
    });
    const bridge = createTabBridge({ chromeApi, windowTarget: null });
    const result = await bridge.queryActivePrompt();

    assert.equal(result.mode, 'tab');
    assert.equal(result.statusLabel, 'Connected: Claude.ai');
    assert.equal(result.text, '');
    assert.equal(result.connected, true);
    assert.equal(result.toastMessage, null);
  });

  it('falls back to Ready status when dynamic injection fails or scripting API is missing', async () => {
    const { chromeApi: failingApi } = createMockChrome({
      tabs: [{ id: 55, active: true, url: 'https://example.org/app' }],
      onSendMessage: () => ({ lastError: { message: 'Receiving end does not exist' } }),
      onExecuteScript: () => Promise.reject(new Error('Cannot access chrome:// page')),
    });
    const failingBridge = createTabBridge({ chromeApi: failingApi, windowTarget: null });
    const failingResult = await failingBridge.queryActivePrompt();

    assert.deepEqual(failingResult, {
      mode: 'tab',
      statusLabel: 'Ready (example.org)',
      siteLabel: 'example.org',
      text: null,
      source: 'none',
      connected: false,
      tabId: 55,
      toastMessage: null,
    });

    const { chromeApi: noScriptingApi } = createMockChrome({
      tabs: [{ id: 56, active: true, url: 'https://claude.ai/' }],
      onSendMessage: () => ({ response: undefined }),
      includeScripting: false,
    });
    const noScriptingBridge = createTabBridge({ chromeApi: noScriptingApi, windowTarget: null });
    const noScriptingResult = await noScriptingBridge.queryActivePrompt();

    assert.equal(noScriptingResult.statusLabel, 'Ready (Claude.ai)');
    assert.equal(noScriptingResult.connected, false);
  });
});

describe('createTabBridge — replaceActivePrompt', () => {
  it('applies locally when chrome.tabs is missing or no activeTabId is set', async () => {
    const localBridge = createTabBridge({ chromeApi: null, windowTarget: null });
    assert.deepEqual(await localBridge.replaceActivePrompt('Golden text'), {
      ok: true,
      mode: 'local',
      message: '⚡ Golden prompt applied locally',
    });

    const { chromeApi } = createMockChrome({ tabs: [] });
    const noTabBridge = createTabBridge({ chromeApi, windowTarget: null });
    assert.deepEqual(await noTabBridge.replaceActivePrompt('Golden text'), {
      ok: true,
      mode: 'local',
      message: '⚡ Golden prompt applied locally',
    });
  });

  it('replaces prompt directly in the active tab', async () => {
    const { chromeApi, calls } = createMockChrome({
      tabs: [{ id: 21, active: true, url: 'https://chatgpt.com/' }],
      onSendMessage: (_tabId, msg) => {
        if (msg.type === MSG_TYPES.GET_PROMPT) {
          return { response: { success: true, text: 'Draft', source: 'composer' } };
        }
        return { response: { success: true } };
      },
    });
    const bridge = createTabBridge({ chromeApi, windowTarget: null });
    await bridge.queryActivePrompt();

    const result = await bridge.replaceActivePrompt('Improved golden prompt');
    assert.deepEqual(result, {
      ok: true,
      mode: 'tab',
      message: '⚡ Replaced draft with Golden Prompt in chat!',
    });
    assert.equal(calls.executeScript.length, 0);
    assert.deepEqual(calls.sendMessage.at(-1), {
      tabId: 21,
      message: { type: MSG_TYPES.REPLACE_PROMPT, text: 'Improved golden prompt' },
    });
  });

  it('retries REPLACE_PROMPT once after dynamic executeScript injection', async () => {
    let replaceAttempts = 0;
    const { chromeApi, calls } = createMockChrome({
      tabs: [{ id: 33, active: true, url: 'https://claude.ai/chat/2' }],
      onSendMessage: (_tabId, msg) => {
        if (msg.type === MSG_TYPES.GET_PROMPT) {
          return { response: { success: true, text: 'Draft', source: 'composer' } };
        }
        replaceAttempts += 1;
        if (replaceAttempts === 1) {
          return { lastError: { message: 'Disconnected' } };
        }
        return { response: { success: true } };
      },
    });
    const bridge = createTabBridge({ chromeApi, windowTarget: null });
    await bridge.queryActivePrompt();

    const result = await bridge.replaceActivePrompt('Improved prompt');
    assert.deepEqual(result, {
      ok: true,
      mode: 'tab',
      message: '⚡ Replaced draft with Golden Prompt in chat!',
    });
    assert.deepEqual(calls.executeScript, [
      { target: { tabId: 33 }, files: ['content_script.js'] },
    ]);
    assert.equal(replaceAttempts, 2);
  });

  it('returns failure when replace fails even after injection retry or when injection rejects', async () => {
    const { chromeApi: retryFailApi } = createMockChrome({
      tabs: [{ id: 44, active: true, url: 'https://claude.ai/' }],
      onSendMessage: (_tabId, msg) => {
        if (msg.type === MSG_TYPES.GET_PROMPT) {
          return { response: { success: true, text: 'Draft', source: 'composer' } };
        }
        return { response: { success: false } };
      },
    });
    const retryFailBridge = createTabBridge({ chromeApi: retryFailApi, windowTarget: null });
    await retryFailBridge.queryActivePrompt();

    assert.deepEqual(await retryFailBridge.replaceActivePrompt('Golden'), {
      ok: false,
      mode: 'tab',
      message: '⚠️ Could not find chat input to replace',
    });

    const { chromeApi: injectFailApi } = createMockChrome({
      tabs: [{ id: 45, active: true, url: 'https://claude.ai/' }],
      onSendMessage: (_tabId, msg) => {
        if (msg.type === MSG_TYPES.GET_PROMPT) {
          return { response: { success: true, text: 'Draft', source: 'composer' } };
        }
        return { lastError: { message: 'No receiver' } };
      },
      onExecuteScript: () => Promise.reject(new Error('Inject blocked')),
    });
    const injectFailBridge = createTabBridge({ chromeApi: injectFailApi, windowTarget: null });
    await injectFailBridge.queryActivePrompt();

    assert.deepEqual(await injectFailBridge.replaceActivePrompt('Golden'), {
      ok: false,
      mode: 'tab',
      message: '⚠️ Could not find chat input to replace',
    });
  });
});

describe('createTabBridge — subscribe and destroy', () => {
  it('forwards PROMPT_CHANGED, tab activation, and window focus events and is idempotent', () => {
    const { chromeApi, onMessage, onActivated } = createMockChrome();
    const windowTarget = createWindowTarget();

    const promptEvents = [];
    const tabEvents = [];
    const focusEvents = [];

    const bridge = createTabBridge({
      chromeApi,
      windowTarget,
      onPromptChanged: (evt) => promptEvents.push(evt),
      onTabActivated: (info) => tabEvents.push(info),
      onWindowFocus: (evt) => focusEvents.push(evt),
    });

    bridge.subscribe();
    bridge.subscribe(); // idempotent

    assert.equal(onMessage.listenerCount(), 1);
    assert.equal(onActivated.listenerCount(), 1);
    assert.equal(windowTarget.listenerCount('focus'), 1);

    // Ignored messages: wrong type or empty text
    onMessage.emit({ type: MSG_TYPES.GET_PROMPT, text: 'ignored' });
    onMessage.emit({ type: MSG_TYPES.PROMPT_CHANGED, text: '' });
    onMessage.emit(null);
    assert.equal(promptEvents.length, 0);

    // Forwarded PROMPT_CHANGED messages
    onMessage.emit({ type: MSG_TYPES.PROMPT_CHANGED, text: 'Live draft text', source: 'composer' });
    onMessage.emit({ type: MSG_TYPES.PROMPT_CHANGED, text: 'Selected text', source: 'selection' });

    assert.deepEqual(promptEvents, [
      { text: 'Live draft text', source: 'composer', statusLabel: 'Live Synced' },
      { text: 'Selected text', source: 'selection', statusLabel: 'Selection Detected' },
    ]);

    onActivated.emit({ tabId: 88, windowId: 1 });
    assert.deepEqual(tabEvents, [{ tabId: 88, windowId: 1 }]);

    windowTarget.dispatch('focus', { type: 'focus' });
    assert.equal(focusEvents.length, 1);

    // Cleanup via destroy()
    bridge.destroy();
    bridge.destroy(); // safe when called twice

    assert.equal(onMessage.listenerCount(), 0);
    assert.equal(onActivated.listenerCount(), 0);
    assert.equal(windowTarget.listenerCount('focus'), 0);

    // Emitting after destroy should not invoke callbacks
    onMessage.emit({ type: MSG_TYPES.PROMPT_CHANGED, text: 'After destroy', source: 'composer' });
    onActivated.emit({ tabId: 89 });
    windowTarget.dispatch('focus');

    assert.equal(promptEvents.length, 2);
    assert.equal(tabEvents.length, 1);
    assert.equal(focusEvents.length, 1);
  });
});
