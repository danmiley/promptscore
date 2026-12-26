/**
 * Reusable MV3 Chrome Side Panel <-> Active Tab communication bridge.
 *
 * Encapsulates tab discovery, dynamic `chrome.scripting.executeScript` fallback,
 * prompt replacement, live broadcast subscription, and local-mode degradation.
 * Zero DOM rendering and zero domain imports; host APIs are injectable for Node tests.
 */

import { MSG_TYPES, getSiteLabel, pickTargetTab } from './protocol.js';

/**
 * @typedef {Object} PromptQueryResult
 * @property {'tab' | 'local' | 'empty'} mode
 * @property {string} statusLabel
 * @property {string | null} siteLabel
 * @property {string | null} text
 * @property {string} source
 * @property {boolean} connected
 * @property {number | null} tabId
 * @property {string | null} toastMessage
 */

/**
 * @typedef {Object} PromptReplaceResult
 * @property {boolean} ok
 * @property {'tab' | 'local'} mode
 * @property {string} message
 */

/**
 * @typedef {Object} PromptChangedEvent
 * @property {string} text
 * @property {string} source
 * @property {string} statusLabel
 */

/**
 * @typedef {Object} TabBridgeOptions
 * @property {string} [contentScriptFile='content_script.js']
 * @property {typeof chrome | null} [chromeApi]
 * @property {Window | EventTarget | null} [windowTarget]
 * @property {(event: PromptChangedEvent) => void} [onPromptChanged]
 * @property {(activeInfo: unknown) => void} [onTabActivated]
 * @property {(event: unknown) => void} [onWindowFocus]
 */

/**
 * @typedef {Object} TabBridge
 * @property {() => Promise<PromptQueryResult>} queryActivePrompt
 * @property {(text: string) => Promise<PromptReplaceResult>} replaceActivePrompt
 * @property {() => number | null} getActiveTabId
 * @property {() => void} subscribe
 * @property {() => void} destroy
 */

/**
 * Create a Chrome MV3 active-tab bridge.
 *
 * @param {TabBridgeOptions} [options={}]
 * @returns {TabBridge}
 */
export function createTabBridge(options = {}) {
  const {
    contentScriptFile = 'content_script.js',
    chromeApi = globalThis.chrome,
    windowTarget = globalThis.window,
    onPromptChanged,
    onTabActivated,
    onWindowFocus,
  } = options;

  /** @type {number | null} */
  let activeTabId = null;
  let subscribed = false;

  /**
   * Read and consume `chrome.runtime.lastError` if present.
   * @returns {unknown}
   */
  function getLastError() {
    return chromeApi && chromeApi.runtime ? chromeApi.runtime.lastError || null : null;
  }

  /**
   * Promise wrapper over callback-style `chrome.tabs.query`.
   * @param {Record<string, unknown>} queryInfo
   * @returns {Promise<Array<import('./protocol.js').TabLike>>}
   */
  function queryTabs(queryInfo) {
    return new Promise((resolve) => {
      try {
        chromeApi.tabs.query(queryInfo, (tabs) => {
          getLastError();
          resolve(Array.isArray(tabs) ? tabs : []);
        });
      } catch {
        resolve([]);
      }
    });
  }

  /**
   * Promise wrapper over callback-style `chrome.tabs.sendMessage`.
   * @param {number} tabId
   * @param {Record<string, unknown>} message
   * @returns {Promise<{ response: any, error: unknown }>}
   */
  function sendTabMessage(tabId, message) {
    return new Promise((resolve) => {
      try {
        chromeApi.tabs.sendMessage(tabId, message, (response) => {
          const error = getLastError();
          resolve({ response, error });
        });
      } catch (error) {
        resolve({ response: null, error });
      }
    });
  }

  /**
   * Attempt dynamic content-script injection into `tabId`.
   * @param {number} tabId
   * @returns {Promise<boolean>}
   */
  async function injectContentScript(tabId) {
    if (
      !chromeApi ||
      !chromeApi.scripting ||
      typeof chromeApi.scripting.executeScript !== 'function' ||
      tabId == null
    ) {
      return false;
    }

    try {
      await chromeApi.scripting.executeScript({
        target: { tabId },
        files: [contentScriptFile],
      });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Query the active non-extension tab for selected or composer prompt text,
   * dynamically injecting the content script if it is not yet running there.
   *
   * @returns {Promise<PromptQueryResult>}
   */
  async function queryActivePrompt() {
    if (!chromeApi || !chromeApi.tabs || typeof chromeApi.tabs.query !== 'function') {
      activeTabId = null;
      return {
        mode: 'local',
        statusLabel: 'Local Mode',
        siteLabel: null,
        text: null,
        source: 'local',
        connected: false,
        tabId: null,
        toastMessage: null,
      };
    }

    const tabs = await queryTabs({ currentWindow: true });
    if (!tabs || tabs.length === 0) {
      activeTabId = null;
      return {
        mode: 'empty',
        statusLabel: 'No Active Tab',
        siteLabel: null,
        text: null,
        source: 'none',
        connected: false,
        tabId: null,
        toastMessage: null,
      };
    }

    const tab = pickTargetTab(tabs);
    if (!tab) {
      activeTabId = null;
      return {
        mode: 'empty',
        statusLabel: 'No Chat Tab',
        siteLabel: null,
        text: null,
        source: 'none',
        connected: false,
        tabId: null,
        toastMessage: null,
      };
    }

    activeTabId = tab.id ?? null;
    const siteLabel = getSiteLabel(tab.url);

    if (activeTabId == null || typeof chromeApi.tabs.sendMessage !== 'function') {
      return {
        mode: 'tab',
        statusLabel: `Ready (${siteLabel})`,
        siteLabel,
        text: null,
        source: 'none',
        connected: false,
        tabId: activeTabId,
        toastMessage: null,
      };
    }

    const initial = await sendTabMessage(activeTabId, { type: MSG_TYPES.GET_PROMPT });
    if (!initial.error && initial.response) {
      const res = initial.response;
      if (res.success && res.text) {
        const source = res.source || 'composer';
        return {
          mode: 'tab',
          statusLabel: `${siteLabel} (${source})`,
          siteLabel,
          text: res.text,
          source,
          connected: true,
          tabId: activeTabId,
          toastMessage: `✦ Read ${source} from ${siteLabel}`,
        };
      }
      return {
        mode: 'tab',
        statusLabel: `Connected: ${siteLabel}`,
        siteLabel,
        text: '',
        source: res.source || 'none',
        connected: true,
        tabId: activeTabId,
        toastMessage: null,
      };
    }

    const injected = await injectContentScript(activeTabId);
    if (!injected) {
      return {
        mode: 'tab',
        statusLabel: `Ready (${siteLabel})`,
        siteLabel,
        text: null,
        source: 'none',
        connected: false,
        tabId: activeTabId,
        toastMessage: null,
      };
    }

    const retry = await sendTabMessage(activeTabId, { type: MSG_TYPES.GET_PROMPT });
    if (!retry.error && retry.response && retry.response.success && retry.response.text) {
      const source = retry.response.source || 'composer';
      return {
        mode: 'tab',
        statusLabel: `${siteLabel} (${source})`,
        siteLabel,
        text: retry.response.text,
        source,
        connected: true,
        tabId: activeTabId,
        toastMessage: `✦ Connected to ${siteLabel}`,
      };
    }

    if (!retry.error && retry.response) {
      return {
        mode: 'tab',
        statusLabel: `Connected: ${siteLabel}`,
        siteLabel,
        text: '',
        source: retry.response.source || 'none',
        connected: true,
        tabId: activeTabId,
        toastMessage: null,
      };
    }

    return {
      mode: 'tab',
      statusLabel: `Ready (${siteLabel})`,
      siteLabel,
      text: null,
      source: 'none',
      connected: false,
      tabId: activeTabId,
      toastMessage: null,
    };
  }

  /**
   * Replace the composer text in the active chat tab (with one dynamic
   * injection retry), or report local application when no tab is connected.
   *
   * @param {string} text
   * @returns {Promise<PromptReplaceResult>}
   */
  async function replaceActivePrompt(text) {
    if (!chromeApi || !chromeApi.tabs || typeof chromeApi.tabs.sendMessage !== 'function' || activeTabId == null) {
      return {
        ok: true,
        mode: 'local',
        message: '⚡ Golden prompt applied locally',
      };
    }

    const payload = { type: MSG_TYPES.REPLACE_PROMPT, text };
    const initial = await sendTabMessage(activeTabId, payload);
    if (!initial.error && initial.response && initial.response.success) {
      return {
        ok: true,
        mode: 'tab',
        message: '⚡ Replaced draft with Golden Prompt in chat!',
      };
    }

    const injected = await injectContentScript(activeTabId);
    if (injected) {
      const retry = await sendTabMessage(activeTabId, payload);
      if (!retry.error && retry.response && retry.response.success) {
        return {
          ok: true,
          mode: 'tab',
          message: '⚡ Replaced draft with Golden Prompt in chat!',
        };
      }
    }

    return {
      ok: false,
      mode: 'tab',
      message: '⚠️ Could not find chat input to replace',
    };
  }

  /**
   * Return the currently tracked target tab ID, if any.
   * @returns {number | null}
   */
  function getActiveTabId() {
    return activeTabId;
  }

  /** @param {any} message */
  function handleRuntimeMessage(message) {
    if (!message || message.type !== MSG_TYPES.PROMPT_CHANGED || !message.text) {
      return;
    }
    if (typeof onPromptChanged === 'function') {
      const source = message.source || 'composer';
      onPromptChanged({
        text: message.text,
        source,
        statusLabel: source === 'selection' ? 'Selection Detected' : 'Live Synced',
      });
    }
  }

  /** @param {unknown} activeInfo */
  function handleTabActivated(activeInfo) {
    if (typeof onTabActivated === 'function') {
      onTabActivated(activeInfo);
    }
  }

  /** @param {unknown} event */
  function handleWindowFocus(event) {
    if (typeof onWindowFocus === 'function') {
      onWindowFocus(event);
    }
  }

  /**
   * Register runtime, tab-activation, and window-focus listeners.
   * Idempotent if called multiple times.
   */
  function subscribe() {
    if (subscribed) {
      return;
    }
    subscribed = true;

    if (chromeApi && chromeApi.runtime && chromeApi.runtime.onMessage && typeof chromeApi.runtime.onMessage.addListener === 'function') {
      chromeApi.runtime.onMessage.addListener(handleRuntimeMessage);
    }
    if (chromeApi && chromeApi.tabs && chromeApi.tabs.onActivated && typeof chromeApi.tabs.onActivated.addListener === 'function') {
      chromeApi.tabs.onActivated.addListener(handleTabActivated);
    }
    if (windowTarget && typeof windowTarget.addEventListener === 'function') {
      windowTarget.addEventListener('focus', handleWindowFocus);
    }
  }

  /**
   * Remove all listeners registered by `subscribe()`.
   */
  function destroy() {
    if (!subscribed) {
      return;
    }
    subscribed = false;

    if (chromeApi && chromeApi.runtime && chromeApi.runtime.onMessage && typeof chromeApi.runtime.onMessage.removeListener === 'function') {
      chromeApi.runtime.onMessage.removeListener(handleRuntimeMessage);
    }
    if (chromeApi && chromeApi.tabs && chromeApi.tabs.onActivated && typeof chromeApi.tabs.onActivated.removeListener === 'function') {
      chromeApi.tabs.onActivated.removeListener(handleTabActivated);
    }
    if (windowTarget && typeof windowTarget.removeEventListener === 'function') {
      windowTarget.removeEventListener('focus', handleWindowFocus);
    }
  }

  return {
    queryActivePrompt,
    replaceActivePrompt,
    getActiveTabId,
    subscribe,
    destroy,
  };
}
