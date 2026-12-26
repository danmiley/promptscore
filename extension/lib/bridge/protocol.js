/**
 * Shared MV3 messaging protocol constants and tab-selection helpers
 * for Side Panel <-> Content Script communication.
 *
 * Pure module: zero DOM rendering and zero domain dependencies.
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
 * Pick the active non-extension tab in a window, falling back to the
 * first non-extension tab, or `null` if none match.
 *
 * @param {readonly TabLike[] | null | undefined} tabs
 * @returns {TabLike | null}
 */
export function pickTargetTab(tabs) {
  if (!Array.isArray(tabs) || tabs.length === 0) {
    return null;
  }

  const isTargetable = (tab) =>
    Boolean(tab && typeof tab.url === 'string' && tab.url.length > 0 && !tab.url.startsWith('chrome-extension:'));

  const activeTab = tabs.find((tab) => Boolean(tab && tab.active) && isTargetable(tab));
  if (activeTab) {
    return activeTab;
  }

  return tabs.find(isTargetable) || null;
}
