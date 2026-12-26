import { clear, createSvgEl, el, setText } from './dom.js';

/**
 * @typedef {'tier-1'|'tier-2'|'tier-3'|'tier-4'} ScoreTierId
 *
 * @typedef {Object} ScaleSegment
 * @property {string} id - Segment key.
 * @property {string} label - Visible segment label.
 * @property {string} [title] - Tooltip title for the segment.
 * @property {ScoreTierId} tierId - Tier token identifier ('tier-1'..'tier-4').
 * @property {boolean} [active=false] - Whether this segment is currently active.
 *
 * @typedef {Object} ScoreGaugeCardProps
 * @property {number} [value=0] - Current numeric score.
 * @property {number} [min=0] - Scale minimum.
 * @property {number} [max=100] - Scale maximum.
 * @property {string} [rangeLabel=''] - Subtitle under the score number (e.g., 'Range: 0 – 100').
 * @property {ScoreTierId} [tierId='tier-1'] - Active visual tier class ('tier-1'..'tier-4').
 * @property {string} [bandTitle=''] - Band label text.
 * @property {string} [bandRange=''] - Band range suffix (e.g., '(75–100)').
 * @property {string} [summary=''] - Short one-sentence summary under the badge.
 * @property {ScaleSegment[]} [scaleSegments=[]] - Segmented legend bar along the bottom.
 * @property {string} [id] - Optional id for the card root.
 * @property {string} [testId] - Optional data-testid for the card root.
 * @property {string} [gaugeFillId] - Optional id for the SVG fill path.
 * @property {string} [valueId] - Optional id for the score number element.
 * @property {string} [bandBadgeId] - Optional id for the band badge container.
 * @property {string} [bandTitleId] - Optional id for the band title span.
 * @property {string} [bandRangeId] - Optional id for the band range span.
 * @property {string} [summaryId] - Optional id for the summary paragraph.
 */

const TOTAL_DASH = 236;
const GAUGE_ARC_PATH = 'M 25 105 A 75 75 0 0 1 175 105';
const TIER_CLASSES = ['ext-tier-1', 'ext-tier-2', 'ext-tier-3', 'ext-tier-4'];

/**
 * Normalize a tier identifier into an ext-tier-* class name.
 *
 * @param {string} tierId
 * @returns {string}
 */
function normalizeTierClass(tierId) {
  if (!tierId) return 'ext-tier-1';
  const normalized = tierId.startsWith('ext-') ? tierId : `ext-${tierId}`;
  return TIER_CLASSES.includes(normalized) ? normalized : 'ext-tier-1';
}

/**
 * Create a radial half-circle score gauge card with band badge, summary, and scale bar.
 * Colors are driven purely by .ext-tier-1..ext-tier-4 CSS classes and --ext-tier-* tokens.
 *
 * @param {HTMLElement} container
 * @param {ScoreGaugeCardProps} [props]
 * @returns {{ el: HTMLElement, update: (nextProps: Partial<ScoreGaugeCardProps>) => void, destroy: () => void }}
 */
export function createScoreGaugeCard(container, props = {}) {
  const state = {
    value: 0,
    min: 0,
    max: 100,
    rangeLabel: '',
    tierId: 'tier-1',
    bandTitle: '',
    bandRange: '',
    summary: '',
    scaleSegments: [],
    ...props
  };

  const trackPath = createSvgEl('path', {
    className: 'ext-gauge-track',
    d: GAUGE_ARC_PATH
  });
  const fillPath = createSvgEl('path', {
    className: 'ext-gauge-fill',
    id: state.gaugeFillId || undefined,
    d: GAUGE_ARC_PATH
  });
  const svgEl = createSvgEl(
    'svg',
    {
      className: 'ext-score-gauge',
      viewBox: '0 0 200 125',
      'aria-hidden': 'true'
    },
    trackPath,
    fillPath
  );

  const scoreNumberEl = el('div', {
    className: 'ext-score-number',
    id: state.valueId || undefined
  });
  const rangeLabelEl = el('div', { className: 'ext-score-range' });

  const gaugeContainer = el(
    'div',
    { className: 'ext-gauge-container' },
    svgEl,
    el('div', { className: 'ext-gauge-center' }, scoreNumberEl, rangeLabelEl)
  );

  const bandDotEl = el('span', { className: 'ext-band-dot', 'aria-hidden': 'true' });
  const bandTitleEl = el('span', { id: state.bandTitleId || undefined });
  const bandRangeEl = el('span', {
    className: 'ext-band-range',
    id: state.bandRangeId || undefined
  });

  const bandBadgeEl = el(
    'div',
    {
      className: 'ext-band-badge',
      id: state.bandBadgeId || undefined
    },
    bandDotEl,
    bandTitleEl,
    bandRangeEl
  );

  const summaryEl = el('p', {
    className: 'ext-band-summary',
    id: state.summaryId || undefined
  });

  const scaleBarEl = el('div', { className: 'ext-scale-bar' });

  const root = el(
    'div',
    {
      className: 'ext-score-card',
      id: state.id || undefined,
      'data-testid': state.testId || undefined
    },
    gaugeContainer,
    el('div', { className: 'ext-band-badge-wrapper' }, bandBadgeEl),
    summaryEl,
    scaleBarEl
  );

  function applyTierClass(node, tierClass) {
    for (const cls of TIER_CLASSES) {
      node.classList.toggle(cls, cls === tierClass);
    }
  }

  function render() {
    const min = Number(state.min);
    const max = Number(state.max);
    const value = Number(state.value);
    const span = max - min;
    const ratio = span > 0 ? Math.max(0, Math.min(1, (value - min) / span)) : 0;

    fillPath.style.strokeDashoffset = String(TOTAL_DASH * (1 - ratio));

    const tierClass = normalizeTierClass(state.tierId);
    applyTierClass(root, tierClass);
    applyTierClass(bandBadgeEl, tierClass);

    setText(scoreNumberEl, Number.isFinite(value) ? value : 0);
    setText(rangeLabelEl, state.rangeLabel);
    rangeLabelEl.hidden = !state.rangeLabel;

    setText(bandTitleEl, state.bandTitle);
    setText(bandRangeEl, state.bandRange);
    bandRangeEl.hidden = !state.bandRange;

    setText(summaryEl, state.summary);
    summaryEl.hidden = !state.summary;

    clear(scaleBarEl);
    const segments = Array.isArray(state.scaleSegments) ? state.scaleSegments : [];
    scaleBarEl.hidden = segments.length === 0;

    for (const seg of segments) {
      const segTierClass = normalizeTierClass(seg.tierId);
      const classes = ['ext-scale-segment', segTierClass];
      if (seg.active) {
        classes.push('is-active');
      }
      const segEl = el(
        'div',
        {
          className: classes.join(' '),
          title: seg.title || seg.label || '',
          'data-segment-id': seg.id || undefined
        },
        seg.label || ''
      );
      scaleBarEl.appendChild(segEl);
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
