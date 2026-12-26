/**
 * Standalone UI Kit Showcase — "PR Lens" (PR Readiness & Accessibility Auditor)
 * Demonstrates all 11 components from extension/lib/ui-kit/ without any domain or browser-runtime dependencies.
 */

import {
  el,
  createPanelHeader,
  createSourceInputBar,
  createTabBar,
  createScoreGaugeCard,
  createDiagnosticList,
  createTipCardList,
  createDataTableAccordion,
  createAnnotatedSegmentList,
  createCodePreviewBox,
  createToast,
  createPanelFooter
} from '../../extension/lib/ui-kit/index.js';

const PRESET_SNIPPETS = {
  34: 'PR #418: quick modal tweak\n\nUpdated checkout dialog and icon button styles. No tests added yet.',
  62: 'PR #419: Checkout dialog keyboard support\n\nAdds Escape key close handler and focus trap to CheckoutModal. Still missing contrast verification for muted helper text.',
  78: 'PR #420: Accessible CheckoutModal with ARIA dialog semantics\n\nAdds role="dialog", aria-modal="true", focus restoration on close, and unit tests for keyboard navigation. Verify mobile viewport overflow.',
  95: 'PR #421: Accessible CheckoutModal + WCAG AA audit\n\nImplements ARIA dialog pattern, keyboard focus trap/restore, 4.8:1 color contrast, reduced-motion guard, and Playwright axe-core regression tests across desktop & mobile.'
};

/**
 * Derive a full mock PR & Accessibility audit view-model from a 0..100 score.
 *
 * @param {number} score
 * @param {string} notesText
 */
function buildAuditModel(score, notesText) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const lineCount = notesText.trim() ? notesText.trim().split(/\n+/).length : 0;

  let tierId = 'tier-1';
  let bandTitle = 'Blocked';
  let bandRange = '(0–49)';
  let summary = 'High-severity accessibility or test-coverage blockers should be resolved before merge.';
  let statusText = '3 Blockers';
  let statusTone = 'warning';

  if (clamped >= 90) {
    tierId = 'tier-4';
    bandTitle = 'Ship-Ready';
    bandRange = '(90–100)';
    summary = 'WCAG AA checks, keyboard flows, and regression coverage all pass cleanly.';
    statusText = 'GitHub PR #421';
    statusTone = 'active';
  } else if (clamped >= 75) {
    tierId = 'tier-3';
    bandTitle = 'Solid';
    bandRange = '(75–89)';
    summary = 'Core accessibility semantics and tests are in place; one minor polish check remains.';
    statusText = 'GitHub PR #420';
    statusTone = 'active';
  } else if (clamped >= 50) {
    tierId = 'tier-2';
    bandTitle = 'Needs Work';
    bandRange = '(50–74)';
    summary = 'Interactive controls work with mouse input, but keyboard or contrast checks need follow-up.';
    statusText = 'Draft PR #419';
    statusTone = 'warning';
  }

  const scaleSegments = [
    { id: 'blocked', label: 'Blocked', title: 'Blocked: 0–49', tierId: 'tier-1', active: tierId === 'tier-1' },
    { id: 'needs-work', label: 'Needs Work', title: 'Needs Work: 50–74', tierId: 'tier-2', active: tierId === 'tier-2' },
    { id: 'solid', label: 'Solid', title: 'Solid: 75–89', tierId: 'tier-3', active: tierId === 'tier-3' },
    { id: 'ship-ready', label: 'Ship-Ready', title: 'Ship-Ready: 90–100', tierId: 'tier-4', active: tierId === 'tier-4' }
  ];

  const checks = [
    {
      name: 'Keyboard Navigation',
      weight: '25%',
      passAt: 55,
      failDetail: 'Modal close button lacks Escape handler and visible focus ring.',
      passDetail: 'Tab order, Escape dismissal, and focus restoration verified.',
      tip: 'Restore focus to the triggering button when closing the dialog.',
      gain: '+14 pts'
    },
    {
      name: 'ARIA Semantics',
      weight: '20%',
      passAt: 65,
      failDetail: 'Icon-only close button is missing an accessible aria-label.',
      passDetail: 'Dialog landmark, title association, and button labels are valid.',
      tip: 'Add aria-label="Close checkout dialog" to icon-only controls.',
      gain: '+11 pts'
    },
    {
      name: 'Color Contrast (AA)',
      weight: '20%',
      passAt: 72,
      failDetail: 'Helper text contrast measured at 3.4:1 (requires >= 4.5:1).',
      passDetail: 'Foreground/background ratios meet WCAG 2.1 AA (>= 4.8:1).',
      tip: 'Darken muted helper copy to meet 4.5:1 AA contrast.',
      gain: '+10 pts'
    },
    {
      name: 'Automated Test Diff',
      weight: '20%',
      passAt: 85,
      failDetail: 'No automated axe-core or keyboard regression assertions in PR diff.',
      passDetail: 'Playwright keyboard + axe-core checks included in test diff.',
      tip: 'Add a focused Playwright check covering Tab trap + Escape close.',
      gain: '+9 pts'
    },
    {
      name: 'Reduced Motion Guard',
      weight: '15%',
      passAt: 90,
      failDetail: 'Dialog entrance transition ignores prefers-reduced-motion.',
      passDetail: 'Transitions respect @media (prefers-reduced-motion: reduce).',
      tip: 'Disable slide animation when prefers-reduced-motion is active.',
      gain: '+6 pts'
    }
  ];

  const diagnostics = [];
  const tips = [];
  const rows = [];

  for (const check of checks) {
    const passed = clamped >= check.passAt;
    if (!passed) {
      diagnostics.push({
        kind: 'deficit',
        heading: check.name,
        detail: check.failDetail
      });
      tips.push({
        badge: check.gain,
        title: check.name,
        detail: check.tip
      });
    } else {
      diagnostics.push({
        kind: 'credit',
        heading: check.name,
        detail: check.passDetail
      });
    }
    rows.push([
      check.name,
      check.weight,
      passed ? 'Pass' : 'Flagged',
      passed ? 'Verified' : 'Action needed'
    ]);
  }

  // Order deficits first, then credits
  diagnostics.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'deficit' ? -1 : 1));

  if (tips.length === 0) {
    tips.push({
      badge: '✓ Ready',
      title: 'All PR & WCAG checks satisfied',
      detail: 'No blocking accessibility or regression gaps detected. Safe to approve.'
    });
  }

  const segments = [
    {
      index: 1,
      kind: clamped >= 65 ? 'keep' : 'gap',
      tagLabel: clamped >= 65 ? 'Compliant' : 'Fix ARIA',
      text: '<button class="close-btn" aria-label="Close dialog">×</button>',
      suggestionLabel: 'Audit Note:',
      suggestion: clamped >= 65
        ? 'Accessible name is explicit and announced cleanly by screen readers.'
        : 'Add aria-label so assistive tech does not announce raw "times" glyph.'
    },
    {
      index: 2,
      kind: clamped >= 72 ? 'keep' : 'gap',
      tagLabel: clamped >= 72 ? 'WCAG AA' : 'Low Contrast',
      text: '.checkout-helper { color: var(--muted-text); font-size: 12px; }',
      suggestionLabel: 'Audit Note:',
      suggestion: clamped >= 72
        ? 'Measured 4.9:1 ratio on both dark and light surfaces.'
        : 'Bump foreground luminance to reach at least 4.5:1 contrast.'
    },
    {
      index: 3,
      kind: clamped >= 85 ? 'keep' : 'gap',
      tagLabel: clamped >= 85 ? 'Covered' : 'Add Test',
      text: 'test("modal restores focus on Escape", async ({ page }) => { ... })',
      suggestionLabel: 'Audit Note:',
      suggestion: clamped >= 85
        ? 'Regression test guards focus restoration and Escape dismissal.'
        : 'Include a keyboard-only regression test in the PR diff before merge.'
    }
  ];

  const summaryMarkdown = [
    `### PR Lens Review Summary — ${bandTitle} (${clamped}/100)`,
    '',
    `- **Status**: ${bandTitle} ${bandRange}`,
    `- **Checks Passed**: ${checks.filter((c) => clamped >= c.passAt).length} / ${checks.length}`,
    '',
    '#### Action Items',
    ...(tips[0].badge === '✓ Ready'
      ? ['- None — all accessibility and test checks passed.']
      : tips.slice(0, 3).map((t) => `- [ ] **${t.title}** (${t.badge}): ${t.detail}`)),
    '',
    '#### Reviewed PR Notes',
    `> ${notesText.trim().split('\n')[0] || 'No PR description provided.'}`
  ].join('\n');

  return {
    clamped,
    metricText: `${lineCount} line${lineCount === 1 ? '' : 's'}`,
    statusText,
    statusTone,
    gauge: {
      value: clamped,
      min: 0,
      max: 100,
      rangeLabel: 'Range: 0 – 100',
      tierId,
      bandTitle,
      bandRange,
      summary,
      scaleSegments
    },
    diagnostics,
    tips: tips.slice(0, 3),
    tableRows: rows,
    segments,
    summaryMarkdown
  };
}

// ---------------------------------------------------------------------------
// Mount all 11 ui-kit components into #demo-panel-root
// ---------------------------------------------------------------------------

const panelRoot = document.getElementById('demo-panel-root');
const sliderEl = document.getElementById('demo-score-slider');
const readoutEl = document.getElementById('demo-score-readout');
const presetsWrap = document.getElementById('demo-presets');
const themeToggleBtn = document.getElementById('demo-theme-toggle');

let currentScore = Number(sliderEl.value);

const header = createPanelHeader(panelRoot, {
  iconText: '◈',
  title: 'PR Lens',
  subtitle: 'PR Readiness & Accessibility Auditor',
  statusText: 'GitHub PR #420',
  statusTone: 'active'
});

const sourceInput = createSourceInputBar(panelRoot, {
  label: 'PR Description:',
  metricText: '2 lines',
  refreshLabel: '↻ Rescan PR',
  refreshTitle: 'Re-scan PR description and diff',
  placeholder: 'Paste a pull request description or accessibility notes...',
  value: PRESET_SNIPPETS[78],
  rows: 2,
  onInput: () => {
    renderAll();
  },
  onRefresh: () => {
    renderAll();
    toast.show('◈ Re-scanned PR diff & accessibility tree');
  }
});

const scrollBody = el('div', { className: 'ext-panel-scroll' });

const tabs = createTabBar(panelRoot, {
  panesContainer: scrollBody,
  activeTabId: 'readiness',
  ariaLabel: 'Audit views',
  tabs: [
    { id: 'readiness', badge: '1', label: 'Readiness' },
    { id: 'diff', badge: '2', label: 'Diff & A11y' },
    { id: 'summary', badge: '3', label: 'PR Summary' }
  ]
});

panelRoot.appendChild(scrollBody);

// Pane 1: Score Gauge + Diagnostics + Tips + Checklist Table
const readinessPane = tabs.getPane('readiness');
const gaugeCard = createScoreGaugeCard(readinessPane, {
  min: 0,
  max: 100,
  rangeLabel: 'Range: 0 – 100'
});
const diagnosticList = createDiagnosticList(readinessPane, {
  icon: '🔍',
  title: 'Audit findings'
});
const tipList = createTipCardList(readinessPane, {
  icon: '🚀',
  title: 'Fastest fixes'
});
const checklistTable = createDataTableAccordion(readinessPane, {
  summary: 'View Full Accessibility & PR Checklist (5 Checks)',
  columns: ['Check', 'Weight', 'Result', 'Status'],
  rows: []
});

// Pane 2: Annotated Diff & A11y Segments
const diffPane = tabs.getPane('diff');
const segmentList = createAnnotatedSegmentList(diffPane, {
  leadBadge: 'Diff & A11y Markup',
  leadSub: 'Focused code findings',
  leadText: 'Green blocks pass WCAG AA checks; amber blocks highlight items to refine before merge.',
  segmentPrefix: 'Hunk',
  footerAction: {
    label: 'Open Generated PR Summary →',
    onClick: () => tabs.navigateTo('summary')
  }
});

// Pane 3: Generated PR Summary Code Box
const summaryPane = tabs.getPane('summary');
const codeBox = createCodePreviewBox(summaryPane, {
  headerTag: '✦ Ready-to-Post Review Comment',
  headerPill: 'Markdown',
  headerDescription: 'Summarizes current readiness score and actionable follow-ups for the PR thread.',
  formatBadge: 'GitHub Markdown',
  copyLabel: 'Copy Comment',
  onCopy: async (text) => {
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
      toast.show('⚠️ Clipboard unavailable — select and copy text manually.');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      toast.show('📋 Review comment copied to clipboard');
    } catch {
      toast.show('⚠️ Copy failed — select the text above to copy manually.');
    }
  },
  primaryAction: {
    icon: '⚡',
    label: 'Insert into PR Review Box',
    note: 'Simulated action — demonstrates primary CTA styling with zero host coupling.',
    onClick: () => {
      toast.show('⚡ Posted review summary to simulated PR box');
    }
  }
});

const footer = createPanelFooter(panelRoot, {
  text: 'PR Lens Demo • Powered by Extension UI Kit (Zero Runtime Deps)',
  statusTone: 'active'
});

const toast = createToast(document.body);

function renderAll() {
  const model = buildAuditModel(currentScore, sourceInput.getValue());

  readoutEl.textContent = String(model.clamped);
  sourceInput.setMetricText(model.metricText);

  header.update({
    statusText: model.statusText,
    statusTone: model.statusTone
  });

  gaugeCard.update(model.gauge);
  diagnosticList.update({ items: model.diagnostics });
  tipList.update({ items: model.tips });
  checklistTable.update({ rows: model.tableRows });
  segmentList.update({ segments: model.segments });
  codeBox.update({
    headerPill: `${model.clamped}/100`,
    text: model.summaryMarkdown
  });
  footer.update({
    statusTone: model.statusTone === 'active' ? 'active' : 'idle'
  });
}

// ---------------------------------------------------------------------------
// Demo Showcase External Controls (Slider, Presets, Theme Toggle)
// ---------------------------------------------------------------------------

function highlightPresetButton(score) {
  for (const btn of presetsWrap.querySelectorAll('button[data-preset]')) {
    btn.classList.toggle('is-selected', Number(btn.dataset.preset) === score);
  }
}

sliderEl.addEventListener('input', () => {
  currentScore = Number(sliderEl.value);
  highlightPresetButton(currentScore);
  renderAll();
});

presetsWrap.addEventListener('click', (event) => {
  const btn = event.target instanceof Element ? event.target.closest('button[data-preset]') : null;
  if (!btn) return;
  const presetScore = Number(btn.dataset.preset);
  currentScore = presetScore;
  sliderEl.value = String(presetScore);
  if (PRESET_SNIPPETS[presetScore]) {
    sourceInput.setValue(PRESET_SNIPPETS[presetScore]);
  }
  highlightPresetButton(presetScore);
  renderAll();
  toast.show(`Preset loaded: ${btn.textContent.trim()}`);
});

let isLight = false;
themeToggleBtn.addEventListener('click', () => {
  isLight = !isLight;
  panelRoot.classList.toggle('ext-theme-light', isLight);
  panelRoot.classList.toggle('ext-theme-dark', !isLight);
  document.body.classList.toggle('stage-light', isLight);
  themeToggleBtn.setAttribute('aria-pressed', String(isLight));
  themeToggleBtn.textContent = isLight ? '☾ Dark Theme' : '☀ Light Theme';
  toast.show(isLight ? '☀ Switched to Light Theme' : '☾ Switched to Dark Theme');
});

renderAll();
