import { clear, el, setText } from './dom.js';

/**
 * @typedef {Object} AnnotatedSegment
 * @property {string|number} index - Display index or label number.
 * @property {'keep'|'gap'} kind - Visual status classification.
 * @property {string} tagLabel - Pill badge text (e.g., 'Preserve' or 'Refine').
 * @property {string} text - Quoted text excerpt.
 * @property {string} [rationale] - Optional muted rationale line.
 * @property {string} [suggestionLabel='Suggestion:'] - Bold prefix before suggestion text.
 * @property {string} [suggestion] - Actionable suggestion note.
 *
 * @typedef {Object} SegmentFooterAction
 * @property {string} label - Secondary button label.
 * @property {() => void} [onClick] - Button click callback.
 *
 * @typedef {Object} AnnotatedSegmentListProps
 * @property {string} [leadBadge=''] - Uppercase lead card badge text.
 * @property {string} [leadSub=''] - Right-aligned muted subtitle in lead card.
 * @property {string} [leadText=''] - Lead explanation paragraph.
 * @property {string} [segmentPrefix='Segment'] - Prefix before segment index (e.g., 'Segment 1').
 * @property {AnnotatedSegment[]} [segments=[]] - Annotated segment cards.
 * @property {string} [emptyText=''] - Fallback message if segments is empty.
 * @property {SegmentFooterAction|null} [footerAction=null] - Optional bottom CTA button.
 * @property {string} [id] - Optional id for the wrapper element.
 * @property {string} [segmentsId] - Optional id for the segments container.
 * @property {string} [footerButtonId] - Optional id for the footer action button.
 * @property {string} [testId] - Optional data-testid for the wrapper element.
 */

/**
 * Create an annotated segment list view with an optional lead banner and footer CTA button.
 *
 * @param {HTMLElement} container
 * @param {AnnotatedSegmentListProps} [props]
 * @returns {{ el: HTMLElement, update: (nextProps: Partial<AnnotatedSegmentListProps>) => void, destroy: () => void }}
 */
export function createAnnotatedSegmentList(container, props = {}) {
  const state = {
    leadBadge: '',
    leadSub: '',
    leadText: '',
    segmentPrefix: 'Segment',
    segments: [],
    emptyText: '',
    footerAction: null,
    ...props
  };

  const leadBadgeEl = el('span', { className: 'ext-segment-lead-badge' });
  const leadSubEl = el('span', { className: 'ext-segment-lead-sub' });
  const leadTextEl = el('p', { className: 'ext-segment-lead-text' });
  const leadCardEl = el(
    'div',
    { className: 'ext-segment-lead' },
    el('div', { className: 'ext-segment-lead-header' }, leadBadgeEl, leadSubEl),
    leadTextEl
  );

  const listEl = el('div', {
    className: 'ext-segment-list',
    id: state.segmentsId || undefined
  });

  const footerBtnEl = el('button', {
    type: 'button',
    className: 'ext-btn-secondary',
    id: state.footerButtonId || undefined
  });
  const footerWrapEl = el('div', { className: 'ext-segment-footer' }, footerBtnEl);

  const root = el(
    'div',
    {
      className: 'ext-segment-view',
      id: state.id || undefined,
      'data-testid': state.testId || undefined
    },
    leadCardEl,
    listEl,
    footerWrapEl
  );

  function handleFooterClick() {
    if (state.footerAction && typeof state.footerAction.onClick === 'function') {
      state.footerAction.onClick();
    }
  }

  footerBtnEl.addEventListener('click', handleFooterClick);

  function render() {
    const hasLead = Boolean(state.leadBadge || state.leadSub || state.leadText);
    leadCardEl.hidden = !hasLead;
    setText(leadBadgeEl, state.leadBadge);
    setText(leadSubEl, state.leadSub);
    setText(leadTextEl, state.leadText);
    leadTextEl.hidden = !state.leadText;

    clear(listEl);
    const segments = Array.isArray(state.segments) ? state.segments : [];
    if (segments.length === 0 && state.emptyText) {
      listEl.appendChild(el('p', { className: 'ext-empty-state' }, state.emptyText));
    } else {
      for (const seg of segments) {
        const kind = seg.kind === 'gap' ? 'gap' : 'keep';
        const prefix = state.segmentPrefix ? `${state.segmentPrefix} ` : '';

        const headerEl = el(
          'div',
          { className: 'ext-segment-header' },
          el('span', { className: 'ext-segment-index' }, `${prefix}${seg.index}`),
          el('span', { className: `ext-segment-tag is-${kind}` }, seg.tagLabel || '')
        );

        const bodyChildren = [
          el('div', { className: 'ext-segment-quote' }, seg.text || '')
        ];

        if (seg.rationale) {
          bodyChildren.push(el('div', { className: 'ext-segment-rationale' }, seg.rationale));
        }

        if (seg.suggestion) {
          const sugLabel = seg.suggestionLabel || 'Suggestion:';
          bodyChildren.push(
            el(
              'div',
              { className: 'ext-segment-suggestion' },
              el('strong', {}, sugLabel),
              ` ${seg.suggestion}`
            )
          );
        }

        const card = el(
          'div',
          { className: `ext-segment-card is-${kind}` },
          headerEl,
          el('div', { className: 'ext-segment-body' }, bodyChildren)
        );
        listEl.appendChild(card);
      }
    }

    const hasFooter = Boolean(state.footerAction && state.footerAction.label);
    footerWrapEl.hidden = !hasFooter;
    if (hasFooter) {
      setText(footerBtnEl, state.footerAction.label);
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
      footerBtnEl.removeEventListener('click', handleFooterClick);
      root.remove();
    }
  };
}
