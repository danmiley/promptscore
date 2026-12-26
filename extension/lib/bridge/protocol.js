/**
 * Shared MV3 messaging protocol constants, structured bridge reasons,
 * and fail-closed target-tab resolution helpers.
 *
 * Pure module: zero DOM rendering, zero UI copy, and zero domain dependencies.
 */

/**
 * Canonical runtime/tab message types exchanged between the side panel
 * and the injected content script.
 *
 * @type {Readonly<{
 *   GET_PROMPT: 'GET_PROMPT',
 *   REPLACE_PROMPT: 'REPLACE_PROMPT',
 *   PROMPT_CHANGED: 'PROMPT_CHANGED'
 * }>}
 */
export const MSG_TYPES = Object.freeze({
  GET_PROMPT: 'GET_PROMPT',
  REPLACE_PROMPT: 'REPLACE_PROMPT',
  PROMPT_CHANGED: 'PROMPT_CHANGED',
});

/**
 * Structured machine-readable outcome reasons returned by `createTabBridge`.
 * Host apps map these reasons to localized / branded presentation labels.
 */
export const BRIDGE_REASONS = Object.freeze({
  LOCAL_MODE: 'local_mode',
  NO_ACTIVE_TAB: 'no_active_tab',
  NO_TARGET_TAB: 'no_target_tab',
  AMBIGUOUS_TARGET: 'ambiguous_target',
  READ_OK: 'read_ok',
  EMPTY_COMPOSER: 'empty_composer',
  NO_COMPOSER: 'no_composer',
  NOT_CONNECTED: 'not_connected',
  REPLACED: 'replaced',
  REPLACE_FAILED: 'replace_failed',
  TARGET_CHANGED: 'target_changed',
  TARGET_MISSING: 'target_missing',
  LOCAL_APPLIED: 'local_applied',
});

/**
 * Derive a concise human-readable label for a tab URL.
 *
 * @param {string | null | undefined} url
 * @returns {string}
 */
export function getSiteLabel(url) {
  if (!url || typeof url !== 'string') {
    return 'Active Tab';
  }
  if (url.includes('claude.ai')) {
    return 'Claude.ai';
  }
  if (url.includes('chatgpt.com') || url.includes('openai.com')) {
    return 'ChatGPT';
  }
  if (url.includes('localhost') || url.includes('127.0.0.1')) {
    return 'Local Chat';
  }
  try {
    return new URL(url).hostname || 'Active Tab';
  } catch {
    return 'Active Tab';
  }
}

/**
 * @typedef {Object} TabLike
 * @property {number} [id]
 * @property {boolean} [active]
 * @property {string} [url]
 */

/**
 * @param {TabLike | null | undefined} tab
 * @returns {boolean}
 */
export function isTargetableTab(tab) {
  return Boolean(
    tab &&
      typeof tab.url === 'string' &&
      tab.url.length > 0 &&
      !tab.url.startsWith('chrome-extension:') &&
      !tab.url.startsWith('chrome:') &&
      !tab.url.startsWith('about:')
  );
}

/**
 * Resolve the target tab cleanly and fail closed when ambiguous.
 *
 * Resolution rules:
 * 1. If `preferredTabId` is explicitly supplied, match that exact targetable tab (fail closed if absent).
 * 2. Otherwise, pick the currently `active` targetable non-extension tab.
 * 3. If the active tab is a `chrome-extension:` tab (e.g., side panel opened as a tab in tests):
 *    - If `fallbackTabId` (last focused targetable tab) exists in `tabs`, pick it.
 *    - Else if there is **exactly one** targetable non-extension tab, pick it.
 *    - Else if multiple targetable tabs exist, fail closed (`ambiguous: true`).
 *
 * @param {readonly TabLike[] | null | undefined} tabs
 * @param {{ preferredTabId?: number | null, fallbackTabId?: number | null }} [options]
 * @returns {{ tab: TabLike | null, ambiguous: boolean }}
 */
export function resolveTargetTab(tabs, options = {}) {
  if (!Array.isArray(tabs) || tabs.length === 0) {
    return { tab: null, ambiguous: false };
  }

  const { preferredTabId = null, fallbackTabId = null } = options;
  const targetable = tabs.filter(isTargetableTab);

  if (preferredTabId != null) {
    const exact = targetable.find((tab) => tab.id === preferredTabId) || null;
    return { tab: exact, ambiguous: false };
  }

  const activeTarget = targetable.find((tab) => Boolean(tab.active));
  if (activeTarget) {
    return { tab: activeTarget, ambiguous: false };
  }

  if (targetable.length === 0) {
    return { tab: null, ambiguous: false };
  }

  if (fallbackTabId != null) {
    const remembered = targetable.find((tab) => tab.id === fallbackTabId);
    if (remembered) {
      return { tab: remembered, ambiguous: false };
    }
  }

  if (targetable.length === 1) {
    return { tab: targetable[0], ambiguous: false };
  }

  // Multiple non-active targetable tabs and no explicit/remembered target: fail closed.
  return { tab: null, ambiguous: true };
}

/**
 * Convenience wrapper returning the resolved target tab or `null`.
 *
 * @param {readonly TabLike[] | null | undefined} tabs
 * @param {{ preferredTabId?: number | null, fallbackTabId?: number | null }} [options]
 * @returns {TabLike | null}
 */
export function pickTargetTab(tabs, options = {}) {
  return resolveTargetTab(tabs, options).tab;
}
