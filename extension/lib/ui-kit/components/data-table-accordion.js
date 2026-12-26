import { clear, el, setText } from './dom.js';

/**
 * @typedef {Object} DataTableAccordionProps
 * @property {string} [summary='View details'] - Collapsible summary label.
 * @property {string[]} [columns=[]] - Table header column labels.
 * @property {Array<Array<string|number>>} [rows=[]] - Table body rows.
 * @property {boolean} [open=false] - Whether the accordion starts expanded.
 * @property {string} [id] - Optional id for the <details> element.
 * @property {string} [tableId] - Optional id for the <table> element.
 * @property {string} [tbodyId] - Optional id for the <tbody> element.
 * @property {string} [testId] - Optional data-testid for the <details> element.
 */

/**
 * Create a collapsible <details> accordion housing a responsive data table.
 *
 * @param {HTMLElement} container
 * @param {DataTableAccordionProps} [props]
 * @returns {{ el: HTMLDetailsElement, update: (nextProps: Partial<DataTableAccordionProps>) => void, destroy: () => void }}
 */
export function createDataTableAccordion(container, props = {}) {
  const state = {
    summary: 'View details',
    columns: [],
    rows: [],
    open: false,
    ...props
  };

  const summaryTextEl = el('span');
  const arrowEl = el('span', { className: 'ext-accordion-arrow', 'aria-hidden': 'true' }, '▾');
  const summaryEl = el('summary', { className: 'ext-accordion-summary' }, summaryTextEl, arrowEl);

  const theadRowEl = el('tr');
  const theadEl = el('thead', {}, theadRowEl);
  const tbodyEl = el('tbody', { id: state.tbodyId || undefined });

  const tableEl = el(
    'table',
    {
      className: 'ext-data-table',
      id: state.tableId || undefined
    },
    theadEl,
    tbodyEl
  );

  const root = el(
    'details',
    {
      className: 'ext-accordion',
      id: state.id || undefined,
      'data-testid': state.testId || undefined
    },
    summaryEl,
    el('div', { className: 'ext-table-responsive' }, tableEl)
  );

  function render(applyOpen) {
    setText(summaryTextEl, state.summary);

    if (applyOpen) {
      root.open = Boolean(state.open);
    }

    clear(theadRowEl);
    const cols = Array.isArray(state.columns) ? state.columns : [];
    for (const col of cols) {
      theadRowEl.appendChild(el('th', { scope: 'col' }, col));
    }

    clear(tbodyEl);
    const rows = Array.isArray(state.rows) ? state.rows : [];
    for (const row of rows) {
      const tr = el('tr');
      if (Array.isArray(row)) {
        for (const cell of row) {
          tr.appendChild(el('td', {}, cell === null || cell === undefined ? '' : String(cell)));
        }
      }
      tbodyEl.appendChild(tr);
    }
  }

  render(true);
  if (container) {
    container.appendChild(root);
  }

  return {
    el: root,
    update(nextProps = {}) {
      const hasOpen = Object.prototype.hasOwnProperty.call(nextProps, 'open');
      Object.assign(state, nextProps);
      render(hasOpen);
    },
    destroy() {
      root.remove();
    }
  };
}
