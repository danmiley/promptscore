import { el, setText } from './dom.js';

/**
 * @typedef {Object} CodePrimaryAction
 * @property {string} [icon=''] - Leading icon glyph inside the primary button.
 * @property {string} label - Primary button text.
 * @property {string} [note=''] - Optional muted helper note underneath the button.
 * @property {boolean} [disabled=false] - Whether the primary button is disabled.
 * @property {(text: string) => void} [onClick] - Callback receiving the current preview text.
 *
 * @typedef {Object} CodePreviewBoxProps
 * @property {string} [headerTag=''] - Left heading inside the accent header card.
 * @property {string} [headerPill=''] - Right pill badge inside the accent header card.
 * @property {string} [headerDescription=''] - Muted description under the header top row.
 * @property {string} [formatBadge=''] - Monospace format indicator in the code box topbar.
 * @property {string} [copyIcon='📋'] - Leading icon for the copy button.
 * @property {string} [copyLabel='Copy'] - Text label for the copy button.
 * @property {string} [text=''] - Preformatted text content rendered in the box.
 * @property {CodePrimaryAction|null} [primaryAction=null] - Optional primary CTA footer.
 * @property {(text: string) => void} [onCopy] - Callback invoked when Copy is clicked.
 * @property {string} [id] - Optional id for the wrapper element.
 * @property {string} [preId] - Optional id for the <pre> element.
 * @property {string} [copyButtonId] - Optional id for the copy button.
 * @property {string} [primaryActionId] - Optional id for the primary CTA button.
 * @property {string} [testId] - Optional data-testid for the wrapper element.
 */

/**
 * Create a styled code/text preview box with an accent header card, copy topbar,
 * scrollable preformatted viewport, and optional primary action footer.
 *
 * @param {HTMLElement} container
 * @param {CodePreviewBoxProps} [props]
 * @returns {{ el: HTMLElement, update: (nextProps: Partial<CodePreviewBoxProps>) => void, destroy: () => void }}
 */
export function createCodePreviewBox(container, props = {}) {
  const state = {
    headerTag: '',
    headerPill: '',
    headerDescription: '',
    formatBadge: '',
    copyIcon: '📋',
    copyLabel: 'Copy',
    text: '',
    primaryAction: null,
    onCopy: null,
    ...props
  };

  const headerTagEl = el('span');
  const headerPillEl = el('span', { className: 'ext-code-header-pill' });
  const headerDescEl = el('p', { className: 'ext-code-header-desc' });
  const headerCardEl = el(
    'div',
    { className: 'ext-code-header-card' },
    el('div', { className: 'ext-code-header-top' }, headerTagEl, headerPillEl),
    headerDescEl
  );

  const formatBadgeEl = el('div', { className: 'ext-code-format-badge' });
  const copyIconEl = el('span', { 'aria-hidden': 'true' });
  const copyLabelEl = el('span');
  const copyBtnEl = el(
    'button',
    {
      type: 'button',
      className: 'ext-code-copy-btn',
      id: state.copyButtonId || undefined
    },
    copyIconEl,
    copyLabelEl
  );

  const preEl = el('pre', {
    className: 'ext-code-pre',
    id: state.preId || undefined
  });

  const codeBoxEl = el(
    'div',
    { className: 'ext-code-box' },
    el('div', { className: 'ext-code-topbar' }, formatBadgeEl, copyBtnEl),
    preEl
  );

  const primaryIconEl = el('span', { 'aria-hidden': 'true' });
  const primaryLabelEl = el('span');
  const primaryBtnEl = el(
    'button',
    {
      type: 'button',
      className: 'ext-btn-primary',
      id: state.primaryActionId || undefined
    },
    primaryIconEl,
    primaryLabelEl
  );
  const actionNoteEl = el('p', { className: 'ext-code-action-note' });
  const footerEl = el('div', { className: 'ext-code-footer' }, primaryBtnEl, actionNoteEl);

  const root = el(
    'div',
    {
      className: 'ext-code-view',
      id: state.id || undefined,
      'data-testid': state.testId || undefined
    },
    headerCardEl,
    codeBoxEl,
    footerEl
  );

  function handleCopyClick() {
    if (typeof state.onCopy === 'function') {
      state.onCopy(state.text || '');
    }
  }

  function handlePrimaryClick() {
    if (
      state.primaryAction &&
      !state.primaryAction.disabled &&
      typeof state.primaryAction.onClick === 'function'
    ) {
      state.primaryAction.onClick(state.text || '');
    }
  }

  copyBtnEl.addEventListener('click', handleCopyClick);
  primaryBtnEl.addEventListener('click', handlePrimaryClick);

  function render() {
    const hasHeader = Boolean(state.headerTag || state.headerPill || state.headerDescription);
    headerCardEl.hidden = !hasHeader;
    setText(headerTagEl, state.headerTag);
    setText(headerPillEl, state.headerPill);
    headerPillEl.hidden = !state.headerPill;
    setText(headerDescEl, state.headerDescription);
    headerDescEl.hidden = !state.headerDescription;

    setText(formatBadgeEl, state.formatBadge);
    setText(copyIconEl, state.copyIcon);
    copyIconEl.hidden = !state.copyIcon;
    setText(copyLabelEl, state.copyLabel);
    copyBtnEl.hidden = !state.copyLabel;

    setText(preEl, state.text);

    const hasPrimary = Boolean(state.primaryAction && state.primaryAction.label);
    footerEl.hidden = !hasPrimary;
    primaryBtnEl.disabled = !hasPrimary || Boolean(state.primaryAction && state.primaryAction.disabled);
    if (hasPrimary) {
      setText(primaryIconEl, state.primaryAction.icon || '');
      primaryIconEl.hidden = !state.primaryAction.icon;
      setText(primaryLabelEl, state.primaryAction.label);
      setText(actionNoteEl, state.primaryAction.note || '');
      actionNoteEl.hidden = !state.primaryAction.note;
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
      copyBtnEl.removeEventListener('click', handleCopyClick);
      primaryBtnEl.removeEventListener('click', handlePrimaryClick);
      root.remove();
    }
  };
}
