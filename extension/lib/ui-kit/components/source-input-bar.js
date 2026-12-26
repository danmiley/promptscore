import { el, setText } from './dom.js';

/**
 * @typedef {Object} SourceInputBarProps
 * @property {string} [label='Input:'] - Label shown on the left of the source bar.
 * @property {string} [metricText=''] - Compact metric shown beside the label (e.g., word count).
 * @property {string} [refreshLabel='↻ Refresh'] - Label for the refresh action button.
 * @property {string} [refreshTitle='Refresh source input'] - Tooltip title for the refresh button.
 * @property {string} [placeholder=''] - Textarea placeholder text.
 * @property {string} [value=''] - Initial textarea value.
 * @property {number} [rows=2] - Initial textarea rows.
 * @property {string} [ariaLabel] - Accessible label for the textarea.
 * @property {(text: string) => void} [onInput] - Called whenever textarea content changes.
 * @property {() => void} [onRefresh] - Called when the refresh button is clicked.
 * @property {string} [id] - Optional id for the root container.
 * @property {string} [testId] - Optional data-testid for the root container.
 * @property {string} [metricId] - Optional id for the metric label span.
 * @property {string} [refreshButtonId] - Optional id for the refresh button.
 * @property {string} [textareaId] - Optional id for the textarea element.
 */

/**
 * Create a live source bar with a metric badge, refresh button, and editable textarea drawer.
 *
 * @param {HTMLElement} container
 * @param {SourceInputBarProps} [props]
 * @returns {{
 *   el: HTMLElement,
 *   update: (nextProps: Partial<SourceInputBarProps>) => void,
 *   setValue: (text: string) => void,
 *   getValue: () => string,
 *   isFocused: () => boolean,
 *   setMetricText: (text: string) => void,
 *   destroy: () => void
 * }}
 */
export function createSourceInputBar(container, props = {}) {
  const state = {
    label: 'Input:',
    metricText: '',
    refreshLabel: '↻ Refresh',
    refreshTitle: 'Refresh source input',
    placeholder: '',
    value: '',
    rows: 2,
    ariaLabel: '',
    onInput: null,
    onRefresh: null,
    ...props
  };

  const labelEl = el('span', { className: 'ext-source-label' });
  const metricEl = el('span', {
    className: 'ext-source-metric',
    id: state.metricId || undefined
  });

  const refreshBtn = el('button', {
    type: 'button',
    className: 'ext-source-refresh-btn',
    id: state.refreshButtonId || undefined
  });

  const barEl = el(
    'div',
    { className: 'ext-source-bar' },
    el('div', { className: 'ext-source-info' }, labelEl, metricEl),
    refreshBtn
  );

  const textareaEl = el('textarea', {
    className: 'ext-source-textarea',
    id: state.textareaId || undefined,
    rows: state.rows
  });

  const drawerEl = el('div', { className: 'ext-source-drawer' }, textareaEl);

  const root = el(
    'div',
    {
      className: 'ext-source-input',
      id: state.id || undefined,
      'data-testid': state.testId || undefined
    },
    barEl,
    drawerEl
  );

  function handleInput() {
    state.value = textareaEl.value;
    if (typeof state.onInput === 'function') {
      state.onInput(textareaEl.value);
    }
  }

  function handleRefresh() {
    if (typeof state.onRefresh === 'function') {
      state.onRefresh();
    }
  }

  textareaEl.addEventListener('input', handleInput);
  refreshBtn.addEventListener('click', handleRefresh);

  function render(applyValue) {
    setText(labelEl, state.label);
    setText(metricEl, state.metricText);
    setText(refreshBtn, state.refreshLabel);
    refreshBtn.title = state.refreshTitle || '';
    refreshBtn.hidden = !state.refreshLabel;

    textareaEl.placeholder = state.placeholder || '';
    textareaEl.rows = Number(state.rows) || 2;
    if (state.ariaLabel) {
      textareaEl.setAttribute('aria-label', state.ariaLabel);
    } else if (state.label) {
      textareaEl.setAttribute('aria-label', state.label.replace(/:$/, ''));
    }

    if (applyValue) {
      const nextVal = state.value === null || state.value === undefined ? '' : String(state.value);
      if (textareaEl.value !== nextVal) {
        textareaEl.value = nextVal;
      }
    }
  }

  render(true);
  if (container) {
    container.appendChild(root);
  }

  return {
    el: root,
    update(nextProps = {}) {
      const hasValue = Object.prototype.hasOwnProperty.call(nextProps, 'value');
      Object.assign(state, nextProps);
      render(hasValue);
    },
    setValue(text) {
      const nextVal = text === null || text === undefined ? '' : String(text);
      state.value = nextVal;
      textareaEl.value = nextVal;
    },
    getValue() {
      return textareaEl.value;
    },
    isFocused() {
      return document.activeElement === textareaEl;
    },
    setMetricText(text) {
      state.metricText = text === null || text === undefined ? '' : String(text);
      setText(metricEl, state.metricText);
    },
    destroy() {
      textareaEl.removeEventListener('input', handleInput);
      refreshBtn.removeEventListener('click', handleRefresh);
      root.remove();
    }
  };
}
