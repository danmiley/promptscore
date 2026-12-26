import { clear, el, setText } from './dom.js';

/**
 * @typedef {Object} TabItem
 * @property {string} id - Unique tab key.
 * @property {string|number} [badge] - Optional short badge (e.g., '1', '2', '3').
 * @property {string} label - Visible tab label.
 * @property {string} [buttonId] - Optional custom DOM id for the tab button.
 * @property {string} [paneId] - Optional custom DOM id for the paired tabpanel.
 *
 * @typedef {Object} TabBarProps
 * @property {TabItem[]} [tabs=[]] - Ordered tab descriptors.
 * @property {string} [activeTabId] - Initially active tab id (defaults to first tab).
 * @property {HTMLElement} [panesContainer] - Container in which paired role="tabpanel" sections are created and managed.
 * @property {(tabId: string) => void} [onTabChange] - Fired when active tab changes.
 * @property {string} [ariaLabel='Panel views'] - Accessible label for the tablist.
 * @property {string} [id] - Optional id for the tablist element.
 * @property {string} [testId] - Optional data-testid for the tablist element.
 */

let tabBarUid = 0;

/**
 * Create an accessible ARIA tab bar with keyboard navigation (Left/Right/Home/End)
 * and paired tabpanel management.
 *
 * @param {HTMLElement} container
 * @param {TabBarProps} [props]
 * @returns {{
 *   el: HTMLElement,
 *   panesRoot: HTMLElement|null,
 *   setActiveTab: (tabId: string, options?: { silent?: boolean, focusButton?: boolean, scrollToTop?: boolean }) => void,
 *   navigateTo: (tabId: string) => void,
 *   getActiveTab: () => string|null,
 *   getPane: (tabId: string) => HTMLElement|null,
 *   getPaneContainer: (tabId: string) => HTMLElement|null,
 *   update: (nextProps: Partial<TabBarProps>) => void,
 *   destroy: () => void
 * }}
 */
export function createTabBar(container, props = {}) {
  tabBarUid += 1;
  const instancePrefix = `ext-tabs-${tabBarUid}`;

  const state = {
    tabs: [],
    activeTabId: null,
    panesContainer: null,
    onTabChange: null,
    ariaLabel: 'Panel views',
    ...props
  };

  /** @type {Map<string, HTMLButtonElement>} */
  const buttonMap = new Map();
  /** @type {Map<string, HTMLElement>} */
  const paneMap = new Map();
  /** @type {string[]} */
  let orderedIds = [];

  const navEl = el('nav', {
    className: 'ext-tabs',
    role: 'tablist',
    'aria-label': state.ariaLabel || 'Panel views',
    id: state.id || undefined,
    'data-testid': state.testId || undefined
  });

  function resolveButtonId(tab) {
    return tab.buttonId || `${instancePrefix}-btn-${tab.id}`;
  }

  function resolvePaneId(tab) {
    return tab.paneId || `${instancePrefix}-pane-${tab.id}`;
  }

  function applyActiveState(targetId) {
    state.activeTabId = targetId;

    for (const [id, btn] of buttonMap.entries()) {
      const isActive = id === targetId;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
      btn.setAttribute('tabindex', isActive ? '0' : '-1');
    }

    for (const [id, pane] of paneMap.entries()) {
      const isActive = id === targetId;
      pane.classList.toggle('is-active', isActive);
      pane.hidden = !isActive;
    }
  }

  function activateTab(tabId, { silent = false, focusButton = false, scrollToTop = false } = {}) {
    if (!buttonMap.has(tabId)) return;
    const prevTabId = state.activeTabId;
    const prevPane = prevTabId ? paneMap.get(prevTabId) : null;
    const activeEl = typeof document !== 'undefined' ? document.activeElement : null;
    const focusWasInsideHiddenPane =
      Boolean(prevPane && activeEl && prevTabId !== tabId && prevPane.contains(activeEl));

    const changed = prevTabId !== tabId;
    applyActiveState(tabId);

    if (scrollToTop && state.panesContainer) {
      state.panesContainer.scrollTop = 0;
    }

    if (focusButton || focusWasInsideHiddenPane) {
      const btn = buttonMap.get(tabId);
      if (btn) btn.focus();
    }
    if (changed && !silent && typeof state.onTabChange === 'function') {
      state.onTabChange(tabId);
    }
  }

  function handleClick(event) {
    const btn = event.target instanceof Element ? event.target.closest('[role="tab"]') : null;
    if (!btn || !navEl.contains(btn)) return;
    const tabId = btn.getAttribute('data-tab');
    if (tabId) {
      activateTab(tabId);
    }
  }

  function handleKeyDown(event) {
    if (!orderedIds.length) return;
    const currentIndex = orderedIds.indexOf(state.activeTabId);
    let nextIndex = -1;

    if (event.key === 'ArrowRight') {
      nextIndex = currentIndex >= 0 ? (currentIndex + 1) % orderedIds.length : 0;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = currentIndex >= 0 ? (currentIndex - 1 + orderedIds.length) % orderedIds.length : 0;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = orderedIds.length - 1;
    }

    if (nextIndex !== -1) {
      event.preventDefault();
      activateTab(orderedIds[nextIndex], { focusButton: true });
    }
  }

  navEl.addEventListener('click', handleClick);
  navEl.addEventListener('keydown', handleKeyDown);

  function buildTabs() {
    clear(navEl);
    buttonMap.clear();
    orderedIds = [];

    const incomingIds = new Set(state.tabs.map((t) => t.id));
    for (const [existingId, paneEl] of paneMap.entries()) {
      if (!incomingIds.has(existingId)) {
        paneEl.remove();
        paneMap.delete(existingId);
      }
    }

    for (const tab of state.tabs) {
      const buttonId = resolveButtonId(tab);
      const paneId = resolvePaneId(tab);
      const hasBadge = tab.badge !== undefined && tab.badge !== null && tab.badge !== '';

      const badgeEl = hasBadge
        ? el('span', { className: 'ext-tab-badge' }, String(tab.badge))
        : null;
      const labelEl = el('span', { className: 'ext-tab-label' }, tab.label || '');

      const btn = el(
        'button',
        {
          type: 'button',
          className: 'ext-tab',
          id: buttonId,
          role: 'tab',
          'data-tab': tab.id,
          'aria-selected': 'false',
          'aria-controls': paneId,
          tabindex: '-1'
        },
        badgeEl,
        labelEl
      );

      navEl.appendChild(btn);
      buttonMap.set(tab.id, btn);
      orderedIds.push(tab.id);

      if (state.panesContainer) {
        let paneEl = paneMap.get(tab.id);
        if (!paneEl) {
          paneEl = el('section', {
            className: 'ext-pane',
            id: paneId,
            role: 'tabpanel',
            'data-pane': tab.id,
            'aria-labelledby': buttonId
          });
          state.panesContainer.appendChild(paneEl);
          paneMap.set(tab.id, paneEl);
        } else {
          paneEl.id = paneId;
          paneEl.setAttribute('aria-labelledby', buttonId);
        }
      }
    }

    const fallbackId = orderedIds[0] || null;
    const initialId = state.activeTabId && buttonMap.has(state.activeTabId)
      ? state.activeTabId
      : fallbackId;
    applyActiveState(initialId);
  }

  buildTabs();
  if (container) {
    container.appendChild(navEl);
  }

  function getPane(tabId) {
    return paneMap.get(tabId) || null;
  }

  return {
    el: navEl,
    panesRoot: state.panesContainer || null,
    setActiveTab(tabId, options = {}) {
      activateTab(tabId, options);
    },
    navigateTo(tabId) {
      activateTab(tabId, { focusButton: true, scrollToTop: true });
    },
    getActiveTab() {
      return state.activeTabId;
    },
    getPane,
    getPaneContainer: getPane,
    update(nextProps = {}) {
      const rebuild = Array.isArray(nextProps.tabs);
      if (nextProps.ariaLabel) {
        navEl.setAttribute('aria-label', nextProps.ariaLabel);
      }
      Object.assign(state, nextProps);
      if (rebuild) {
        buildTabs();
      } else if (nextProps.activeTabId && buttonMap.has(nextProps.activeTabId)) {
        applyActiveState(nextProps.activeTabId);
      }
      // Update button text if only labels/badges changed via direct lookup
      if (!rebuild && Array.isArray(state.tabs)) {
        for (const tab of state.tabs) {
          const btn = buttonMap.get(tab.id);
          if (!btn) continue;
          const labelNode = btn.querySelector('.ext-tab-label');
          if (labelNode) setText(labelNode, tab.label || '');
        }
      }
    },
    destroy() {
      navEl.removeEventListener('click', handleClick);
      navEl.removeEventListener('keydown', handleKeyDown);
      navEl.remove();
      for (const paneEl of paneMap.values()) {
        paneEl.remove();
      }
      paneMap.clear();
      buttonMap.clear();
      orderedIds = [];
    }
  };
}
