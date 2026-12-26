import { el, setText } from './dom.js';

/**
 * @typedef {'active'|'idle'|'warning'} StatusTone
 *
 * @typedef {Object} PanelHeaderProps
 * @property {string} [iconText='✦'] - Short glyph or monogram displayed in the brand badge.
 * @property {string} [title=''] - Primary panel heading.
 * @property {string} [subtitle=''] - Secondary muted subtitle.
 * @property {string} [statusText=''] - Live status pill text.
 * @property {StatusTone} [statusTone='active'] - Visual tone for the status pill.
 * @property {string} [id] - Optional id for the header element.
 * @property {string} [testId] - Optional data-testid for the header element.
 * @property {string} [statusPillId] - Optional id for the status pill element.
 * @property {string} [statusLabelId] - Optional id for the status label span.
 */

const STATUS_TONES = ['active', 'idle', 'warning'];

/**
 * Create a side-panel header with brand identity and a live status pill.
 *
 * @param {HTMLElement} container
 * @param {PanelHeaderProps} [props]
 * @returns {{ el: HTMLElement, update: (nextProps: Partial<PanelHeaderProps>) => void, destroy: () => void }}
 */
export function createPanelHeader(container, props = {}) {
  const state = {
    iconText: '✦',
    title: '',
    subtitle: '',
    statusText: '',
    statusTone: 'active',
    ...props
  };

  const iconEl = el('div', { className: 'ext-header-icon', 'aria-hidden': 'true' });
  const titleEl = el('div', { className: 'ext-header-title' });
  const subtitleEl = el('div', { className: 'ext-header-subtitle' });
  const brandEl = el(
    'div',
    { className: 'ext-header-brand' },
    iconEl,
    el('div', { className: 'ext-header-titles' }, titleEl, subtitleEl)
  );

  const dotEl = el('span', { className: 'ext-status-dot', 'aria-hidden': 'true' });
  const statusLabelEl = el('span', {
    className: 'ext-status-label',
    id: state.statusLabelId || undefined
  });

  const statusPillEl = el(
    'div',
    {
      className: 'ext-status-pill',
      id: state.statusPillId || undefined,
      'data-testid': 'sync-status-pill'
    },
    dotEl,
    statusLabelEl
  );

  const root = el(
    'header',
    {
      className: 'ext-header',
      id: state.id || undefined,
      'data-testid': state.testId || undefined
    },
    brandEl,
    statusPillEl
  );

  function render() {
    setText(iconEl, state.iconText);
    setText(titleEl, state.title);
    setText(subtitleEl, state.subtitle);
    subtitleEl.hidden = !state.subtitle;

    setText(statusLabelEl, state.statusText);
    statusPillEl.hidden = !state.statusText;

    const tone = STATUS_TONES.includes(state.statusTone) ? state.statusTone : 'active';
    for (const candidate of STATUS_TONES) {
      statusPillEl.classList.toggle(`is-${candidate}`, candidate === tone);
    }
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
