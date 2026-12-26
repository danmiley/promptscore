/**
 * Reusable MV3 Chrome Side Panel <-> Active Tab communication bridge.
 *
 * Guarantees:
 * - Every read, live broadcast, and write is bound to an explicit target tab + generation.
 * - Foreign-tab and sender-less broadcasts are strictly rejected.
 * - Pending writes abort instead of retrying into a different tab if the target changes.
 * - Outcomes return structured machine-readable `BRIDGE_REASONS` with zero UI copy.
 * - Zero DOM rendering and zero domain imports; host APIs are injectable for Node tests.
 */

import { BRIDGE_REASONS, MSG_TYPES, getSiteLabel, resolveTargetTab } from './protocol.js';

/**
 * @typedef {Object} TargetBinding
 * @property {number | null} tabId
 * @property {number} generation
 */

/**
 * @typedef {Object} PromptQueryResult
 * @property {'tab' | 'local' | 'empty'} mode
 * @property {string} reason - One of BRIDGE_REASONS
 * @property {string | null} siteLabel
 * @property {string | null} text
 * @property {'composer' | 'selection' | 'local' | 'none'} source
 * @property {boolean} connected
 * @property {boolean} hasComposer
 * @property {boolean} injected
 * @property {number | null} tabId
 * @property {number} generation
 * @property {boolean} stale
 */

/**
 * @typedef {Object} PromptReplaceResult
 * @property {boolean} ok
 * @property {'tab' | 'local'} mode
 * @property {string} reason - One of BRIDGE_REASONS
 * @property {number | null} tabId
 */

/**
 * @typedef {Object} PromptChangedEvent
 * @property {string} text
 * @property {'composer' | 'selection'} source
 * @property {boolean} hasComposer
 * @property {number} tabId
 * @property {number} generation
 */

/**
 * @typedef {Object} TabBridgeOptions
 * @property {string} [contentScriptFile='content_script.js']
 * @property {number | null} [targetTabId=null] - Optional explicit tab ID binding (e.g., for test harnesses)
 * @property {typeof chrome | null} [chromeApi]
 * @property {Window | EventTarget | null} [windowTarget]
 * @property {(event: PromptChangedEvent) => void} [onPromptChanged]
 * @property {(activeInfo: unknown) => void} [onTabActivated]
 * @property {(event: unknown) => void} [onWindowFocus]
 */

/**
 * @typedef {Object} TabBridge
 * @property {(options?: { targetTabId?: number | null }) => Promise<PromptQueryResult>} queryActivePrompt
 * @property {(text: string, expectedTarget?: TargetBinding | null) => Promise<PromptReplaceResult>} replaceActivePrompt
 * @property {() => number | null} getActiveTabId
 * @property {() => TargetBinding} getBinding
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
    targetTabId: initialExplicitTargetTabId = null,
    chromeApi = globalThis.chrome,
    windowTarget = globalThis.window,
    onPromptChanged,
    onTabActivated,
    onWindowFocus,
  } = options;

  /** @type {number | null} */
  let boundTabId = null;
  /** @type {number | null} */
  let rememberedTabId = null;
  let generation = 0;
  let querySeq = 0;
  let subscribed = false;

  /**
   * Bind to a target tab, advancing `generation` whenever the bound tab changes.
   * @param {number | null} nextTabId
   */
  function setBoundTab(nextTabId) {
    if (nextTabId !== boundTabId) {
      boundTabId = nextTabId;
      generation += 1;
    }
    if (nextTabId != null) {
      rememberedTabId = nextTabId;
    }
  }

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
   * Build a standardized stale-read response when a newer query or tab switch
   * superseded an in-flight read.
   *
   * @param {string | null} siteLabel
   * @param {number | null} tabId
   * @returns {PromptQueryResult}
   */
  function buildStaleResult(siteLabel, tabId) {
    return {
      mode: 'tab',
      reason: BRIDGE_REASONS.TARGET_CHANGED,
      siteLabel,
      text: null,
      source: 'none',
      connected: false,
      hasComposer: false,
      injected: false,
      tabId,
      generation,
      stale: true,
    };
  }

  /**
   * Interpret a content-script GET_PROMPT response into a structured result.
   *
   * @param {any} res
   * @param {string} siteLabel
   * @param {number} tabId
   * @param {number} capturedGeneration
   * @param {boolean} injected
   * @returns {PromptQueryResult}
   */
  function interpretPromptResponse(res, siteLabel, tabId, capturedGeneration, injected) {
    const hasComposer =
      typeof res.hasComposer === 'boolean'
        ? res.hasComposer
        : res.source === 'composer' || Boolean(res.success);

    if (res.success && typeof res.text === 'string' && res.text.length > 0) {
      const source = res.source === 'selection' ? 'selection' : 'composer';
      return {
        mode: 'tab',
        reason: BRIDGE_REASONS.READ_OK,
        siteLabel,
        text: res.text,
        source,
        connected: true,
        hasComposer,
        injected,
        tabId,
        generation: capturedGeneration,
        stale: false,
      };
    }

    if (hasComposer) {
      return {
        mode: 'tab',
        reason: BRIDGE_REASONS.EMPTY_COMPOSER,
        siteLabel,
        text: '',
        source: 'composer',
        connected: true,
        hasComposer: true,
        injected,
        tabId,
        generation: capturedGeneration,
        stale: false,
      };
    }

    return {
      mode: 'tab',
      reason: BRIDGE_REASONS.NO_COMPOSER,
      siteLabel,
      text: null,
      source: 'none',
      connected: true,
      hasComposer: false,
      injected,
      tabId,
      generation: capturedGeneration,
      stale: false,
    };
  }

  /**
   * Query the bound target tab for selected or composer prompt text,
   * dynamically injecting the content script if it is not yet running there.
   *
   * @param {{ targetTabId?: number | null }} [queryOptions]
   * @returns {Promise<PromptQueryResult>}
   */
  async function queryActivePrompt(queryOptions = {}) {
    const reqSeq = ++querySeq;

    if (!chromeApi || !chromeApi.tabs || typeof chromeApi.tabs.query !== 'function') {
      setBoundTab(null);
      return {
        mode: 'local',
        reason: BRIDGE_REASONS.LOCAL_MODE,
        siteLabel: null,
        text: null,
        source: 'local',
        connected: false,
        hasComposer: false,
        injected: false,
        tabId: null,
        generation,
        stale: false,
      };
    }

    const tabs = await queryTabs({ currentWindow: true });
    if (reqSeq !== querySeq) {
      return buildStaleResult(null, null);
    }

    if (!tabs || tabs.length === 0) {
      setBoundTab(null);
      return {
        mode: 'empty',
        reason: BRIDGE_REASONS.NO_ACTIVE_TAB,
        siteLabel: null,
        text: null,
        source: 'none',
        connected: false,
        hasComposer: false,
        injected: false,
        tabId: null,
        generation,
        stale: false,
      };
    }

    const explicitId =
      queryOptions.targetTabId !== undefined ? queryOptions.targetTabId : initialExplicitTargetTabId;
    const { tab, ambiguous } = resolveTargetTab(tabs, {
      preferredTabId: explicitId,
      fallbackTabId: rememberedTabId,
    });

    if (!tab || tab.id == null) {
      setBoundTab(null);
      return {
        mode: 'empty',
        reason: ambiguous ? BRIDGE_REASONS.AMBIGUOUS_TARGET : BRIDGE_REASONS.NO_TARGET_TAB,
        siteLabel: null,
        text: null,
        source: 'none',
        connected: false,
        hasComposer: false,
        injected: false,
        tabId: null,
        generation,
        stale: false,
      };
    }

    setBoundTab(tab.id);
    const capturedTabId = tab.id;
    const capturedGen = generation;
    const siteLabel = getSiteLabel(tab.url);

    if (typeof chromeApi.tabs.sendMessage !== 'function') {
      return {
        mode: 'tab',
        reason: BRIDGE_REASONS.NOT_CONNECTED,
        siteLabel,
        text: null,
        source: 'none',
        connected: false,
        hasComposer: false,
        injected: false,
        tabId: capturedTabId,
        generation: capturedGen,
        stale: false,
      };
    }

    const initial = await sendTabMessage(capturedTabId, { type: MSG_TYPES.GET_PROMPT });
    if (reqSeq !== querySeq || boundTabId !== capturedTabId || generation !== capturedGen) {
      return buildStaleResult(siteLabel, capturedTabId);
    }

    if (!initial.error && initial.response) {
      return interpretPromptResponse(initial.response, siteLabel, capturedTabId, capturedGen, false);
    }

    const injected = await injectContentScript(capturedTabId);
    if (reqSeq !== querySeq || boundTabId !== capturedTabId || generation !== capturedGen) {
      return buildStaleResult(siteLabel, capturedTabId);
    }

    if (!injected) {
      return {
        mode: 'tab',
        reason: BRIDGE_REASONS.NOT_CONNECTED,
        siteLabel,
        text: null,
        source: 'none',
        connected: false,
        hasComposer: false,
        injected: false,
        tabId: capturedTabId,
        generation: capturedGen,
        stale: false,
      };
    }

    const retry = await sendTabMessage(capturedTabId, { type: MSG_TYPES.GET_PROMPT });
    if (reqSeq !== querySeq || boundTabId !== capturedTabId || generation !== capturedGen) {
      return buildStaleResult(siteLabel, capturedTabId);
    }

    if (!retry.error && retry.response) {
      return interpretPromptResponse(retry.response, siteLabel, capturedTabId, capturedGen, true);
    }

    return {
      mode: 'tab',
      reason: BRIDGE_REASONS.NOT_CONNECTED,
      siteLabel,
      text: null,
      source: 'none',
      connected: false,
      hasComposer: false,
      injected: true,
      tabId: capturedTabId,
      generation: capturedGen,
      stale: false,
    };
  }

  /**
   * Replace the composer text in the bound chat tab.
   * Fails closed if the bound target or generation changed before or during execution.
   *
   * @param {string} text
   * @param {TargetBinding | null} [expectedTarget=null]
   * @returns {Promise<PromptReplaceResult>}
   */
  async function replaceActivePrompt(text, expectedTarget = null) {
    if (!chromeApi || !chromeApi.tabs || typeof chromeApi.tabs.sendMessage !== 'function') {
      return {
        ok: true,
        mode: 'local',
        reason: BRIDGE_REASONS.LOCAL_APPLIED,
        tabId: null,
      };
    }

    if (boundTabId == null) {
      return {
        ok: false,
        mode: 'tab',
        reason: BRIDGE_REASONS.TARGET_MISSING,
        tabId: null,
      };
    }

    if (expectedTarget) {
      if (
        (expectedTarget.tabId != null && expectedTarget.tabId !== boundTabId) ||
        (expectedTarget.generation != null && expectedTarget.generation !== generation)
      ) {
        return {
          ok: false,
          mode: 'tab',
          reason: BRIDGE_REASONS.TARGET_CHANGED,
          tabId: boundTabId,
        };
      }
    }

    const capturedTabId = boundTabId;
    const capturedGen = generation;
    const payload = { type: MSG_TYPES.REPLACE_PROMPT, text };

    const initial = await sendTabMessage(capturedTabId, payload);
    if (!initial.error && initial.response && initial.response.success) {
      return {
        ok: true,
        mode: 'tab',
        reason: BRIDGE_REASONS.REPLACED,
        tabId: capturedTabId,
      };
    }

    // Never redirect a failed write to a different tab or stale generation.
    if (boundTabId !== capturedTabId || generation !== capturedGen) {
      return {
        ok: false,
        mode: 'tab',
        reason: BRIDGE_REASONS.TARGET_CHANGED,
        tabId: capturedTabId,
      };
    }

    const injected = await injectContentScript(capturedTabId);
    if (boundTabId !== capturedTabId || generation !== capturedGen) {
      return {
        ok: false,
        mode: 'tab',
        reason: BRIDGE_REASONS.TARGET_CHANGED,
        tabId: capturedTabId,
      };
    }

    if (injected) {
      const retry = await sendTabMessage(capturedTabId, payload);
      if (boundTabId !== capturedTabId || generation !== capturedGen) {
        return {
          ok: false,
          mode: 'tab',
          reason: BRIDGE_REASONS.TARGET_CHANGED,
          tabId: capturedTabId,
        };
      }
      if (!retry.error && retry.response && retry.response.success) {
        return {
          ok: true,
          mode: 'tab',
          reason: BRIDGE_REASONS.REPLACED,
          tabId: capturedTabId,
        };
      }
    }

    return {
      ok: false,
      mode: 'tab',
      reason: BRIDGE_REASONS.REPLACE_FAILED,
      tabId: capturedTabId,
    };
  }

  /**
   * Return the currently bound target tab ID, if any.
   * @returns {number | null}
   */
  function getActiveTabId() {
    return boundTabId;
  }

  /**
   * Return the current target binding token (`tabId` + `generation`).
   * @returns {TargetBinding}
   */
  function getBinding() {
    return { tabId: boundTabId, generation };
  }

  /**
   * Handle runtime broadcasts from content scripts.
   * Strictly ignores sender-less messages and foreign tabs.
   *
   * @param {any} message
   * @param {any} sender
   */
  function handleRuntimeMessage(message, sender) {
    if (!message || message.type !== MSG_TYPES.PROMPT_CHANGED) {
      return;
    }

    const senderTabId = sender && sender.tab && typeof sender.tab.id === 'number' ? sender.tab.id : null;
    if (senderTabId == null || boundTabId == null || senderTabId !== boundTabId) {
      return;
    }

    if (typeof message.text !== 'string') {
      return;
    }

    const hasComposer = Boolean(message.hasComposer);
    if (message.text.length === 0 && !hasComposer) {
      return;
    }

    if (typeof onPromptChanged === 'function') {
      const source = message.source === 'selection' ? 'selection' : 'composer';
      onPromptChanged({
        text: message.text,
        source,
        hasComposer,
        tabId: senderTabId,
        generation,
      });
    }
  }

  /** @param {any} activeInfo */
  function handleTabActivated(activeInfo) {
    if (activeInfo && typeof activeInfo.tabId === 'number' && activeInfo.tabId !== boundTabId) {
      // Invalidate any in-flight write targeting the previous tab immediately.
      generation += 1;
    }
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

    if (
      chromeApi &&
      chromeApi.runtime &&
      chromeApi.runtime.onMessage &&
      typeof chromeApi.runtime.onMessage.addListener === 'function'
    ) {
      chromeApi.runtime.onMessage.addListener(handleRuntimeMessage);
    }
    if (
      chromeApi &&
      chromeApi.tabs &&
      chromeApi.tabs.onActivated &&
      typeof chromeApi.tabs.onActivated.addListener === 'function'
    ) {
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

    if (
      chromeApi &&
      chromeApi.runtime &&
      chromeApi.runtime.onMessage &&
      typeof chromeApi.runtime.onMessage.removeListener === 'function'
    ) {
      chromeApi.runtime.onMessage.removeListener(handleRuntimeMessage);
    }
    if (
      chromeApi &&
      chromeApi.tabs &&
      chromeApi.tabs.onActivated &&
      typeof chromeApi.tabs.onActivated.removeListener === 'function'
    ) {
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
    getBinding,
    subscribe,
    destroy,
  };
}
