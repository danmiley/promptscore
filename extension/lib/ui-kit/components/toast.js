import { el, setText } from './dom.js';

/**
 * @typedef {Object} ToastOptions
 * @property {string} [id] - Optional DOM id for the toast element.
 * @property {string} [testId] - Optional data-testid for the toast element.
 */

/**
 * Create a live-region toast notification controller.
 * Automatically clears any pending hide timer before scheduling a new one.
 *
 * @param {HTMLElement} container
 * @param {ToastOptions} [options]
 * @returns {{
 *   el: HTMLElement,
 *   show: (message: string, durationMs?: number) => void,
 *   hide: () => void,
 *   destroy: () => void
 * }}
 */
export function createToast(container, options = {}) {
  const root = el('div', {
    className: 'ext-toast',
    role: 'status',
    'aria-live': 'polite',
    id: options.id || undefined,
    'data-testid': options.testId || undefined
  });

  /** @type {ReturnType<typeof setTimeout>|null} */
  let hideTimerId = null;

  function clearPendingTimer() {
    if (hideTimerId !== null) {
      clearTimeout(hideTimerId);
      hideTimerId = null;
    }
  }

  function hide() {
    clearPendingTimer();
    root.classList.remove('is-visible');
  }

  function show(message, durationMs = 2600) {
    clearPendingTimer();
    setText(root, message);
    root.classList.add('is-visible');

    if (durationMs > 0) {
      hideTimerId = setTimeout(() => {
        hideTimerId = null;
        root.classList.remove('is-visible');
      }, durationMs);
    }
  }

  if (container) {
    container.appendChild(root);
  }

  return {
    el: root,
    show,
    hide,
    destroy() {
      clearPendingTimer();
      root.remove();
    }
  };
}
