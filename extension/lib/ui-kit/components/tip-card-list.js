import { clear, el, setText } from './dom.js';

/**
 * @typedef {Object} TipItem
 * @property {string} [badge=''] - Monospace badge on the left (e.g., '+12 pts', 'P1').
 * @property {string} title - Tip heading.
 * @property {string} [detail] - Supporting description text.
 *
 * @typedef {Object} TipCardListProps
 * @property {string} [icon=''] - Optional leading icon glyph for section header.
 * @property {string} [title=''] - Uppercase section title.
 * @property {TipItem[]} [items=[]] - Actionable recommendation cards.
 * @property {string} [emptyText=''] - Fallback message if items is empty.
 * @property {string} [id] - Optional id for the section container.
 * @property {string} [listId] - Optional id for the list container.
 * @property {string} [testId] - Optional data-testid for the section container.
 */

/**
 * Create a card section displaying prioritized recommendation/tip cards.
 *
 * @param {HTMLElement} container
 * @param {TipCardListProps} [props]
 * @returns {{ el: HTMLElement, update: (nextProps: Partial<TipCardListProps>) => void, destroy: () => void }}
 */
export function createTipCardList(container, props = {}) {
  const state = {
    icon: '',
    title: '',
    items: [],
    emptyText: '',
    ...props
  };

  const iconEl = el('span', { className: 'ext-section-icon', 'aria-hidden': 'true' });
  const titleEl = el('h3', { className: 'ext-section-title' });
  const headerEl = el('div', { className: 'ext-section-header' }, iconEl, titleEl);

  const listEl = el('div', {
    className: 'ext-tip-list',
    id: state.listId || undefined
  });

  const root = el(
    'div',
    {
      className: 'ext-card-section',
      id: state.id || undefined,
      'data-testid': state.testId || undefined
    },
    headerEl,
    listEl
  );

  function render() {
    setText(iconEl, state.icon);
    iconEl.hidden = !state.icon;
    setText(titleEl, state.title);
    headerEl.hidden = !state.icon && !state.title;

    clear(listEl);
    const items = Array.isArray(state.items) ? state.items : [];

    if (items.length === 0 && state.emptyText) {
      listEl.appendChild(el('p', { className: 'ext-empty-state' }, state.emptyText));
      return;
    }

    for (const item of items) {
      const bodyChildren = [el('strong', {}, item.title || '')];
      if (item.detail) {
        bodyChildren.push(el('p', {}, item.detail));
      }

      const card = el(
        'div',
        { className: 'ext-tip-card' },
        item.badge ? el('div', { className: 'ext-tip-badge' }, item.badge) : null,
        el('div', { className: 'ext-tip-body' }, bodyChildren)
      );
      listEl.appendChild(card);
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
