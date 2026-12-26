/**
 * Unit tests for extension/lib/bridge/protocol.js and tab-bridge.js
 * Covers target-tab binding, generation guards, fail-closed ambiguity,
 * delayed write retry protection, foreign sender rejection, structured reasons,
 * and listener lifecycle cleanup.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  BRIDGE_REASONS,
  MSG_TYPES,
  getSiteLabel,
  pickTargetTab,
  resolveTargetTab,
} from '../extension/lib/bridge/protocol.js';
import { createTabBridge } from '../extension/lib/bridge/tab-bridge.js';

function createMockChrome({ tabs = [], sendMessageImpl, executeScriptImpl } = {}) {
  const runtimeListeners = new Set();
  const tabActivatedListeners = new Set();
  const mock = {
    runtime: {
      lastError: null,
      onMessage: {
        addListener(fn) {
          runtimeListeners.add(fn);
        },
        removeListener(fn) {
          runtimeListeners.delete(fn);
        },
        emit(msg, sender) {
          for (const fn of runtimeListeners) fn(msg, sender);
        },
        size: () => runtimeListeners.size,
      },
    },
    tabs: {
      query(_queryInfo, cb) {
        cb(tabs);
      },
      sendMessage(tabId, msg, cb) {
        if (sendMessageImpl) {
          sendMessageImpl(tabId, msg, cb, mock);
        } else {
          cb(null);
        }
      },
      onActivated: {
        addListener(fn) {
          tabActivatedListeners.add(fn);
        },
        removeListener(fn) {
          tabActivatedListeners.delete(fn);
        },
        emit(info) {
          for (const fn of tabActivatedListeners) fn(info);
        },
        size: () => tabActivatedListeners.size,
      },
    },
    scripting: {
      executeScript(spec) {
        if (executeScriptImpl) {
          return executeScriptImpl(spec);
        }
        return Promise.resolve([]);
      },
    },
  };
  return mock;
}

function createMockWindow() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    dispatch(type, event) {
      for (const fn of listeners.get(type) || []) fn(event);
    },
    listenerCount(type) {
      return listeners.get(type)?.size || 0;
    },
  };
}

describe('protocol.js', () => {
  it('exposes frozen MSG_TYPES and BRIDGE_REASONS constants', () => {
    assert.equal(Object.isFrozen(MSG_TYPES), true);
    assert.equal(Object.isFrozen(BRIDGE_REASONS), true);
    assert.equal(MSG_TYPES.GET_PROMPT, 'GET_PROMPT');
    assert.equal(MSG_TYPES.REPLACE_PROMPT, 'REPLACE_PROMPT');
    assert.equal(MSG_TYPES.PROMPT_CHANGED, 'PROMPT_CHANGED');
    assert.equal(BRIDGE_REASONS.TARGET_CHANGED, 'target_changed');
    assert.equal(BRIDGE_REASONS.EMPTY_COMPOSER, 'empty_composer');
  });

  it('maps known and generic URLs in getSiteLabel', () => {
    assert.equal(getSiteLabel('https://claude.ai/chat/123'), 'Claude.ai');
    assert.equal(getSiteLabel('https://chatgpt.com/c/abc'), 'ChatGPT');
    assert.equal(getSiteLabel('https://chat.openai.com/'), 'ChatGPT');
    assert.equal(getSiteLabel('http://localhost:8765/index.html'), 'Local Chat');
    assert.equal(getSiteLabel('http://127.0.0.1:5173/'), 'Local Chat');
    assert.equal(getSiteLabel('https://example.org/app'), 'example.org');
    assert.equal(getSiteLabel('not a url'), 'Active Tab');
    assert.equal(getSiteLabel(null), 'Active Tab');
  });

  it('resolves active tab, single unambiguous tab, explicit preferredTabId, or fails closed on ambiguity', () => {
    const extTab = { id: 99, active: true, url: 'chrome-extension://abc/sidepanel.html' };
    const tabA = { id: 1, active: false, url: 'https://claude.ai/chat/a' };
    const tabB = { id: 2, active: false, url: 'https://chatgpt.com/c/b' };

    // Single non-extension tab with active extension tab -> unambiguous
    assert.equal(pickTargetTab([extTab, tabA])?.id, 1);

    // Active non-extension tab wins even with multiple tabs open
    assert.equal(pickTargetTab([tabA, { ...tabB, active: true }])?.id, 2);

    // Two non-active targetable tabs + active extension tab -> fails closed (ambiguous)
    const ambig = resolveTargetTab([extTab, tabA, tabB]);
    assert.equal(ambig.tab, null);
    assert.equal(ambig.ambiguous, true);

    // Explicit preferredTabId resolves cleanly even among multiple tabs
    const explicit = resolveTargetTab([extTab, tabA, tabB], { preferredTabId: 2 });
    assert.equal(explicit.tab?.id, 2);
    assert.equal(explicit.ambiguous, false);

    // Remembered fallbackTabId resolves when extension tab is in front
    const remembered = resolveTargetTab([extTab, tabA, tabB], { fallbackTabId: 1 });
    assert.equal(remembered.tab?.id, 1);

    // Only extension tabs -> null, not ambiguous
    const extOnly = resolveTargetTab([extTab]);
    assert.equal(extOnly.tab, null);
    assert.equal(extOnly.ambiguous, false);
  });
});

describe('createTabBridge — queryActivePrompt', () => {
  it('degrades to local_mode when chrome.tabs.query is unavailable', async () => {
    const bridge = createTabBridge({ chromeApi: null, windowTarget: null });
    const res = await bridge.queryActivePrompt();
    assert.equal(res.mode, 'local');
    assert.equal(res.reason, BRIDGE_REASONS.LOCAL_MODE);
    assert.equal(res.tabId, null);
    assert.equal(res.stale, false);
  });

  it('returns no_active_tab when tabs list is empty', async () => {
    const mockChrome = createMockChrome({ tabs: [] });
    const bridge = createTabBridge({ chromeApi: mockChrome, windowTarget: null });
    const res = await bridge.queryActivePrompt();
    assert.equal(res.mode, 'empty');
    assert.equal(res.reason, BRIDGE_REASONS.NO_ACTIVE_TAB);
  });

  it('fails closed with ambiguous_target when multiple non-active target tabs compete', async () => {
    const mockChrome = createMockChrome({
      tabs: [
        { id: 1, active: false, url: 'https://claude.ai/a' },
        { id: 2, active: false, url: 'https://claude.ai/b' },
        { id: 3, active: true, url: 'chrome-extension://xyz/sidepanel.html' },
      ],
    });
    const bridge = createTabBridge({ chromeApi: mockChrome, windowTarget: null });
    const res = await bridge.queryActivePrompt();
    assert.equal(res.mode, 'empty');
    assert.equal(res.reason, BRIDGE_REASONS.AMBIGUOUS_TARGET);
    assert.equal(bridge.getActiveTabId(), null);
  });

  it('reads prompt directly and distinguishes empty_composer vs no_composer', async () => {
    let response = { success: true, hasComposer: true, text: 'Draft text', source: 'composer' };
    const mockChrome = createMockChrome({
      tabs: [{ id: 10, active: true, url: 'https://claude.ai/chat/1' }],
      sendMessageImpl: (_id, _msg, cb) => cb(response),
    });
    const bridge = createTabBridge({ chromeApi: mockChrome, windowTarget: null });

    const r1 = await bridge.queryActivePrompt();
    assert.equal(r1.reason, BRIDGE_REASONS.READ_OK);
    assert.equal(r1.text, 'Draft text');
    assert.equal(r1.hasComposer, true);
    assert.equal(r1.tabId, 10);

    response = { success: true, hasComposer: true, text: '', source: 'composer' };
    const r2 = await bridge.queryActivePrompt();
    assert.equal(r2.reason, BRIDGE_REASONS.EMPTY_COMPOSER);
    assert.equal(r2.text, '');
    assert.equal(r2.hasComposer, true);

    response = { success: false, hasComposer: false, text: '', source: 'none' };
    const r3 = await bridge.queryActivePrompt();
    assert.equal(r3.reason, BRIDGE_REASONS.NO_COMPOSER);
    assert.equal(r3.text, null);
    assert.equal(r3.hasComposer, false);
  });

  it('dynamically injects content script and retries GET_PROMPT on initial lastError', async () => {
    let attempts = 0;
    const injectedSpecs = [];
    const mockChrome = createMockChrome({
      tabs: [{ id: 7, active: true, url: 'https://chatgpt.com/c/1' }],
      sendMessageImpl: (_id, _msg, cb, chrome) => {
        attempts += 1;
        if (attempts === 1) {
          chrome.runtime.lastError = { message: 'No receiving end' };
          cb(undefined);
          chrome.runtime.lastError = null;
        } else {
          cb({ success: true, hasComposer: true, text: 'Recovered draft', source: 'composer' });
        }
      },
      executeScriptImpl: (spec) => {
        injectedSpecs.push(spec);
        return Promise.resolve([]);
      },
    });
    const bridge = createTabBridge({ chromeApi: mockChrome, windowTarget: null });
    const res = await bridge.queryActivePrompt();
    assert.equal(res.reason, BRIDGE_REASONS.READ_OK);
    assert.equal(res.injected, true);
    assert.equal(res.text, 'Recovered draft');
    assert.deepEqual(injectedSpecs, [{ target: { tabId: 7 }, files: ['content_script.js'] }]);
  });

  it('marks reversed/superseded read completions as stale (AUD-001)', async () => {
    let activeTab = 1;
    const pendingCallbacks = [];
    const mockChrome = createMockChrome({
      sendMessageImpl: (tabId, _msg, cb) => {
        pendingCallbacks.push({ tabId, cb });
      },
    });
    mockChrome.tabs.query = (_q, cb) =>
      cb([{ id: activeTab, active: true, url: `https://claude.ai/chat/${activeTab}` }]);

    const bridge = createTabBridge({ chromeApi: mockChrome, windowTarget: null });
    const firstQuery = bridge.queryActivePrompt();
    await new Promise((r) => setImmediate(r));
    activeTab = 2;
    const secondQuery = bridge.queryActivePrompt();
    await new Promise((r) => setImmediate(r));

    // Complete tab 2 first, then stale tab 1 second
    pendingCallbacks[1].cb({ success: true, hasComposer: true, text: 'Tab 2 text', source: 'composer' });
    const res2 = await secondQuery;
    pendingCallbacks[0].cb({ success: true, hasComposer: true, text: 'Stale Tab 1 text', source: 'composer' });
    const res1 = await firstQuery;

    assert.equal(res2.stale, false);
    assert.equal(res2.text, 'Tab 2 text');
    assert.equal(res1.stale, true);
    assert.equal(res1.reason, BRIDGE_REASONS.TARGET_CHANGED);
    assert.equal(bridge.getActiveTabId(), 2);
  });
});

describe('createTabBridge — replaceActivePrompt (AUD-001)', () => {
  it('never redirects a delayed failed write retry into a newly bound tab', async () => {
    const trace = [];
    let currentTab = 1;
    let deferredWriteCb = null;

    const mockChrome = createMockChrome({
      sendMessageImpl: (tabId, msg, cb) => {
        trace.push(`${msg.type} ${tabId}`);
        if (msg.type === MSG_TYPES.GET_PROMPT) {
          cb({ success: true, hasComposer: true, text: `draft ${tabId}`, source: 'composer' });
          return;
        }
        if (msg.type === MSG_TYPES.REPLACE_PROMPT && tabId === 1 && !deferredWriteCb) {
          deferredWriteCb = cb;
          return;
        }
        cb({ success: true });
      },
      executeScriptImpl: ({ target }) => {
        trace.push(`inject ${target.tabId}`);
        return Promise.resolve([]);
      },
    });
    mockChrome.tabs.query = (_q, cb) =>
      cb([{ id: currentTab, active: true, url: `https://claude.ai/chat/${currentTab}` }]);

    const bridge = createTabBridge({ chromeApi: mockChrome, windowTarget: null });
    const firstRead = await bridge.queryActivePrompt();
    const writePromise = bridge.replaceActivePrompt('rewritten tab 1', {
      tabId: firstRead.tabId,
      generation: firstRead.generation,
    });

    // Switch to tab 2 while tab 1 write is still pending
    currentTab = 2;
    await bridge.queryActivePrompt();

    // Now release tab 1 write callback with failure
    mockChrome.runtime.lastError = { message: 'disconnected' };
    deferredWriteCb(undefined);
    mockChrome.runtime.lastError = null;

    const writeRes = await writePromise;
    assert.equal(writeRes.ok, false);
    assert.equal(writeRes.reason, BRIDGE_REASONS.TARGET_CHANGED);
    assert.deepEqual(trace, ['GET_PROMPT 1', 'REPLACE_PROMPT 1', 'GET_PROMPT 2']);
  });

  it('rejects replace when expectedTarget binding does not match current binding', async () => {
    let replaceCalls = 0;
    const mockChrome = createMockChrome({
      tabs: [{ id: 2, active: true, url: 'https://claude.ai/chat/2' }],
      sendMessageImpl: (_id, msg, cb) => {
        if (msg.type === MSG_TYPES.GET_PROMPT) {
          cb({ success: true, hasComposer: true, text: 'draft 2', source: 'composer' });
        } else {
          replaceCalls += 1;
          cb({ success: true });
        }
      },
    });
    const bridge = createTabBridge({ chromeApi: mockChrome, windowTarget: null });
    await bridge.queryActivePrompt();

    const res = await bridge.replaceActivePrompt('stale tab 1 text', { tabId: 1, generation: 1 });
    assert.equal(res.ok, false);
    assert.equal(res.reason, BRIDGE_REASONS.TARGET_CHANGED);
    assert.equal(replaceCalls, 0);
  });

  it('retries REPLACE_PROMPT once on the same bound tab after dynamic injection', async () => {
    let attempts = 0;
    const injected = [];
    const mockChrome = createMockChrome({
      tabs: [{ id: 5, active: true, url: 'https://claude.ai/chat/5' }],
      sendMessageImpl: (_id, msg, cb, chrome) => {
        if (msg.type === MSG_TYPES.GET_PROMPT) {
          cb({ success: true, hasComposer: true, text: 'draft', source: 'composer' });
          return;
        }
        attempts += 1;
        if (attempts === 1) {
          chrome.runtime.lastError = { message: 'No receiver' };
          cb(undefined);
          chrome.runtime.lastError = null;
        } else {
          cb({ success: true });
        }
      },
      executeScriptImpl: (spec) => {
        injected.push(spec.target.tabId);
        return Promise.resolve([]);
      },
    });
    const bridge = createTabBridge({ chromeApi: mockChrome, windowTarget: null });
    const readRes = await bridge.queryActivePrompt();
    const res = await bridge.replaceActivePrompt('golden', {
      tabId: readRes.tabId,
      generation: readRes.generation,
    });
    assert.equal(res.ok, true);
    assert.equal(res.reason, BRIDGE_REASONS.REPLACED);
    assert.deepEqual(injected, [5]);
  });

  it('returns target_missing when chrome.tabs exists but no tab is bound, and local_applied without chrome.tabs', async () => {
    const localBridge = createTabBridge({ chromeApi: null, windowTarget: null });
    const localRes = await localBridge.replaceActivePrompt('text');
    assert.equal(localRes.ok, true);
    assert.equal(localRes.reason, BRIDGE_REASONS.LOCAL_APPLIED);

    const unboundBridge = createTabBridge({
      chromeApi: createMockChrome({ tabs: [] }),
      windowTarget: null,
    });
    const unboundRes = await unboundBridge.replaceActivePrompt('text');
    assert.equal(unboundRes.ok, false);
    assert.equal(unboundRes.reason, BRIDGE_REASONS.TARGET_MISSING);
  });
});

describe('createTabBridge — subscribe, sender filtering, and destroy (AUD-001 & AUD-003)', () => {
  it('accepts broadcasts only from the bound sender tab (including empty clear) and ignores foreign/sender-less broadcasts', async () => {
    const received = [];
    const mockChrome = createMockChrome({
      tabs: [{ id: 10, active: true, url: 'https://claude.ai/chat/10' }],
      sendMessageImpl: (_id, _msg, cb) =>
        cb({ success: true, hasComposer: true, text: 'initial', source: 'composer' }),
    });
    const mockWindow = createMockWindow();
    let activatedCount = 0;
    let focusCount = 0;

    const bridge = createTabBridge({
      chromeApi: mockChrome,
      windowTarget: mockWindow,
      onPromptChanged: (ev) => received.push(ev),
      onTabActivated: () => {
        activatedCount += 1;
      },
      onWindowFocus: () => {
        focusCount += 1;
      },
    });

    await bridge.queryActivePrompt();
    bridge.subscribe();
    bridge.subscribe(); // idempotent
    assert.equal(mockChrome.runtime.onMessage.size(), 1);
    assert.equal(mockChrome.tabs.onActivated.size(), 1);
    assert.equal(mockWindow.listenerCount('focus'), 1);

    // Sender-less broadcast -> ignored
    mockChrome.runtime.onMessage.emit({ type: MSG_TYPES.PROMPT_CHANGED, text: 'spoofed', hasComposer: true }, {});
    // Foreign tab broadcast -> ignored
    mockChrome.runtime.onMessage.emit(
      { type: MSG_TYPES.PROMPT_CHANGED, text: 'from tab 20', hasComposer: true },
      { tab: { id: 20 } }
    );
    // Bound tab update -> accepted
    mockChrome.runtime.onMessage.emit(
      { type: MSG_TYPES.PROMPT_CHANGED, text: 'from tab 10', source: 'composer', hasComposer: true },
      { tab: { id: 10 } }
    );
    // Bound tab cleared composer -> accepted
    mockChrome.runtime.onMessage.emit(
      { type: MSG_TYPES.PROMPT_CHANGED, text: '', source: 'composer', hasComposer: true },
      { tab: { id: 10 } }
    );

    assert.equal(received.length, 2);
    assert.equal(received[0].text, 'from tab 10');
    assert.equal(received[0].tabId, 10);
    assert.equal(received[1].text, '');
    assert.equal(received[1].hasComposer, true);

    mockChrome.tabs.onActivated.emit({ tabId: 20 });
    mockWindow.dispatch('focus', {});
    assert.equal(activatedCount, 1);
    assert.equal(focusCount, 1);

    bridge.destroy();
    assert.equal(mockChrome.runtime.onMessage.size(), 0);
    assert.equal(mockChrome.tabs.onActivated.size(), 0);
    assert.equal(mockWindow.listenerCount('focus'), 0);
  });
});
