import { clear, el, setText } from './dom.js';

/**
 * @typedef {Object} DiagnosticItem
 * @property {'deficit'|'credit'} kind - Controls bullet tone and icon.
 * @property {string} heading - Bold item headline.
 * @property {string} [detail] - Supporting muted detail text.
 * @property {string} [bullet] - Optional custom glyph overriding default ✕ / ✓.
 *
 * @typedef {Object} DiagnosticListProps
 * @property {string} [icon=''] - Optional leading icon glyph for section header.
 * @property {string} [title=''] - Uppercase section title.
 * @property {DiagnosticItem[]} [items=[]] - List of diagnostic findings.
 * @property {string} [emptyText=''] - Message shown when items is empty.
 * @property {string} [id] - Optional id for the section container.
 * @property {string} [listId] - Optional id for the <ul> element.
 * @property {string} [testId] - Optional data-testid for the section container.
 */

/**
 * Create a card section displaying deficit and credit diagnostic items.
 *
 * @param {HTMLElement} container
 * @param {DiagnosticListProps} [props]
 * @returns {{ el: HTMLElement, update: (nextProps: Partial<DiagnosticListProps>) => void, destroy: () => void }}
 */
export function createDiagnosticList(container, props = {}) {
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

  const listEl = el('ul', {
    className: 'ext-diagnostic-list',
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
      listEl.appendChild(el('li', { className: 'ext-empty-state' }, state.emptyText));
      return;
    }

    for (const item of items) {
      const kind = item.kind === 'credit' ? 'credit' : 'deficit';
      const bulletGlyph = item.bullet || (kind === 'credit' ? '✓' : '✕');

      const contentChildren = [el('strong', {}, item.heading || '')];
      if (item.detail) {
        contentChildren.push(el('p', {}, item.detail));
      }

      const li = el(
        'li',
        { className: `ext-diagnostic-item is-${kind}` },
        el('div', { className: 'ext-diagnostic-bullet', 'aria-hidden': 'true' }, bulletGlyph),
        el('div', { className: 'ext-diagnostic-content' }, contentChildren)
      );
      listEl.appendChild(li);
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
