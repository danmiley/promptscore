/**
 * PromptScore Side Panel View Composition (v0.2.0)
 *
 * Composes reusable primitives from `../lib/ui-kit/` into the three
 * PromptScore artifacts (Credit Score, Markup, Golden Prompt).
 * Zero scoring math and zero chrome.* APIs.
 *
 * @module extension/app/sidepanel-view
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
  createPanelFooter,
} from '../lib/ui-kit/index.js';

/**
 * @typedef {Object} SidepanelViewCallbacks
 * @property {(text: string) => void} onPromptInput
 * @property {() => void} onRefresh
 * @property {(text: string) => void} onCopyGolden
 * @property {(text: string) => void} onApplyGolden
 * @property {(tabId: string) => void} [onTabChange]
 */

/**
 * Mount the full PromptScore Side Panel UI inside `root`.
 *
 * @param {HTMLElement} root
 * @param {SidepanelViewCallbacks} callbacks
 */
export function createSidepanelView(root, callbacks) {
  const shellEl = el('div', { className: 'ext-panel' });
  const scrollBodyEl = el('div', { className: 'ext-panel-scroll', id: 'panel-content-scroll' });

  // 1. Header
  const header = createPanelHeader(shellEl, {
    iconText: '✦',
    title: 'PromptScore',
    subtitle: 'Structural Assessment Engine',
    statusText: 'Auto-Detect',
    statusTone: 'active',
    statusPillId: 'sync-status-pill',
    statusLabelId: 'sync-status-label',
  });

  // 2. Source prompt bar + editable preview drawer
  const sourceInput = createSourceInputBar(shellEl, {
    label: 'Current Prompt:',
    metricText: '0 words',
    refreshLabel: '↻ Refresh',
    refreshTitle: 'Re-read prompt from chat page',
    placeholder: 'Highlight text on the page, type in the chat box, or enter a prompt here...',
    rows: 2,
    metricId: 'word-count-label',
    refreshButtonId: 'btn-refresh-prompt',
    textareaId: 'active-prompt-text',
    onInput: callbacks.onPromptInput,
    onRefresh: callbacks.onRefresh,
  });

  // 3. Three-artifact TabBar + Scroll Body
  const tabBar = createTabBar(shellEl, {
    ariaLabel: 'PromptScore artifacts',
    panesContainer: scrollBodyEl,
    activeTabId: 'score',
    onTabChange: callbacks.onTabChange,
    tabs: [
      { id: 'score', badge: '1', label: 'Credit Score', buttonId: 'tab-btn-score', paneId: 'pane-score' },
      { id: 'markup', badge: '2', label: 'Markup', buttonId: 'tab-btn-markup', paneId: 'pane-markup' },
      { id: 'golden', badge: '3', label: 'Golden Prompt', buttonId: 'tab-btn-golden', paneId: 'pane-golden' },
    ],
  });

  shellEl.appendChild(scrollBodyEl);

  // --- Pane 1: Credit Score & Diagnostics ---
  const scorePane = tabBar.getPane('score');
  const gaugeCard = createScoreGaugeCard(scorePane, {
    id: 'score-hero-card',
    gaugeFillId: 'gauge-fill-path',
    valueId: 'display-score-value',
    bandBadgeId: 'display-band-badge',
    bandTitleId: 'display-band-title',
    bandRangeId: 'display-band-range',
    summaryId: 'display-band-summary',
    value: 300,
    min: 300,
    max: 850,
    rangeLabel: 'Range: 300 – 850',
    tierId: 'tier-1',
    bandTitle: 'Developing',
    bandRange: '(300–499)',
    summary: 'Text does not yet state what must be true when work is finished.',
  });

  const diagnosticList = createDiagnosticList(scorePane, {
    icon: '🔍',
    title: 'Why this score',
    listId: 'display-why-list',
    items: [],
  });

  const tipList = createTipCardList(scorePane, {
    icon: '🚀',
    title: 'How to raise it',
    listId: 'display-tips-list',
    items: [],
  });

  const rubricAccordion = createDataTableAccordion(scorePane, {
    id: 'rubric-accordion',
    tableId: 'rubric-table',
    tbodyId: 'rubric-table-body',
    summary: 'View Full Structural Rubric (8 Dimensions)',
    columns: ['Characteristic', 'Weight', 'Fulfillment', 'Status'],
    rows: [],
    open: false,
  });

  // --- Pane 2: Interactive Prompt Markup ---
  const markupPane = tabBar.getPane('markup');
  const segmentList = createAnnotatedSegmentList(markupPane, {
    segmentsId: 'segments-container',
    footerButtonId: 'btn-switch-to-golden',
    leadBadge: 'Interactive Annotation',
    leadSub: 'Smallest structural edits',
    leadText: 'Green blocks carry credit; amber blocks flag gaps or missing finish lines.',
    segmentPrefix: 'Segment',
    segments: [],
    footerAction: {
      label: 'View Recommended Golden Prompt →',
      onClick: () => tabBar.navigateTo('golden'),
    },
  });

  let applyState = {
    enabled: false,
    note: 'Connect to an active chat tab with an editable composer to insert directly.',
  };

  // --- Pane 3: Canonical Golden Prompt ---
  const goldenPane = tabBar.getPane('golden');
  const goldenBox = createCodePreviewBox(goldenPane, {
    preId: 'golden-prompt-pre',
    copyButtonId: 'btn-copy-golden',
    primaryActionId: 'btn-apply-golden-to-chat',
    headerTag: '👑 Best Practice Architecture',
    headerPill: 'Target: 816+',
    headerDescription:
      'Retains your core intent while appending non-prescriptive finish lines and verifiable checks.',
    formatBadge: 'Markdown / Plaintext',
    copyIcon: '📋',
    copyLabel: 'Copy Golden',
    text: '',
    onCopy: callbacks.onCopyGolden,
    primaryAction: {
      icon: '⚡',
      label: 'Insert into Chat Composer',
      note: applyState.note,
      disabled: !applyState.enabled,
      onClick: callbacks.onApplyGolden,
    },
  });

  // 4. Footer & Toast
  const footer = createPanelFooter(shellEl, {
    text: 'PromptScore Engine v0.2.0 • Offline MV3 Sandboxed Origin',
    statusTone: 'active',
  });

  root.appendChild(shellEl);
  const toast = createToast(document.body, { id: 'ps-toast' });

  return {
    /**
     * Render a complete AssessmentViewModel across all three artifacts.
     *
     * @param {import('../model/assessment-model.js').AssessmentViewModel} viewModel
     */
    renderAssessment(viewModel) {
      sourceInput.setMetricText(viewModel.wordCountLabel);
      gaugeCard.update(viewModel.gauge);
      diagnosticList.update({ items: viewModel.diagnostics });
      tipList.update({ items: viewModel.tips });
      rubricAccordion.update({
        columns: viewModel.rubricTable.columns,
        rows: viewModel.rubricTable.rows,
      });
      segmentList.update({ segments: viewModel.segments });
      goldenBox.update({ text: viewModel.goldenText });
    },

    setStatus(statusText, statusTone = 'active') {
      header.update({ statusText, statusTone });
    },

    setApplyState({ enabled, note }) {
      applyState = {
        enabled: Boolean(enabled),
        note: note || 'Directly replaces your draft prompt in Claude / ChatGPT.',
      };
      goldenBox.update({
        primaryAction: {
          icon: '⚡',
          label: 'Insert into Chat Composer',
          note: applyState.note,
          disabled: !applyState.enabled,
          onClick: callbacks.onApplyGolden,
        },
      });
    },

    setPromptText(text) {
      sourceInput.setValue(text);
    },

    getPromptText() {
      return sourceInput.getValue();
    },

    isPromptFocused() {
      return sourceInput.isFocused();
    },

    setActiveTab(tabId) {
      tabBar.setActiveTab(tabId);
    },

    showToast(message) {
      toast.show(message);
    },

    destroy() {
      header.destroy();
      sourceInput.destroy();
      gaugeCard.destroy();
      diagnosticList.destroy();
      tipList.destroy();
      rubricAccordion.destroy();
      segmentList.destroy();
      goldenBox.destroy();
      tabBar.destroy();
      footer.destroy();
      toast.destroy();
      shellEl.remove();
    },
  };
}
