import { el, setText } from './dom.js';

/**
 * @typedef {'active'|'idle'} FooterStatusTone
 *
 * @typedef {Object} PanelFooterProps
 * @property {string} [text=''] - Status text rendered in the footer bar.
 * @property {FooterStatusTone} [statusTone='active'] - Visual tone for the status dot.
 * @property {string} [id] - Optional id for the footer element.
 * @property {string} [testId] - Optional data-testid for the footer element.
 */

/**
 * Create a slim bottom status footer bar for a side panel.
 *
 * @param {HTMLElement} container
 * @param {PanelFooterProps} [props]
 * @returns {{ el: HTMLElement, update: (nextProps: Partial<PanelFooterProps>) => void, destroy: () => void }}
 */
export function createPanelFooter(container, props = {}) {
  const state = {
    text: '',
    statusTone: 'active',
    ...props
  };

  const dotEl = el('div', { className: 'ext-footer-dot', 'aria-hidden': 'true' });
  const textEl = el('span', { className: 'ext-footer-text' });

  const root = el(
    'footer',
    {
      className: 'ext-footer',
      id: state.id || undefined,
      'data-testid': state.testId || undefined
    },
    dotEl,
    textEl
  );

  function render() {
    setText(textEl, state.text);
    const isIdle = state.statusTone === 'idle';
    dotEl.classList.toggle('is-idle', isIdle);
    dotEl.classList.toggle('is-active', !isIdle);
  }

  render();
  if (container) {
    container.appendChild(root);
  }

  return {
    el: root,
    update(nextProps = {}) {
      Object.assign(state, nextProps);
      render();
    },
    destroy() {
      root.remove();
    }
  };
}
