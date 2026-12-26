/**
 * PromptScore Side Panel Controller (v0.2.0)
 *
 * Thin composition root connecting:
 *   - Model:  ../model/assessment-model.js + global PromptScoreGrader / RUBRIC_DATA
 *   - View:   ./sidepanel-view.js (composed from ../lib/ui-kit/)
 *   - Bridge: ../lib/bridge/tab-bridge.js
 *
 * @module extension/app/sidepanel
 */

import { buildAssessmentViewModel } from '../model/assessment-model.js';
import { createTabBridge } from '../lib/bridge/tab-bridge.js';
import { createSidepanelView } from './sidepanel-view.js';

const DEFAULT_LOCAL_PROMPT = 'Fix the flaky checkout test in tests/test_checkout.py.';
const DEFAULT_CONNECTED_FALLBACK_PROMPT =
  'Fix the flaky checkout test in tests/test_checkout.py.\n\n' +
  'The test fails when the cart is empty. Do not change the payment provider.\n\n' +
  'Return a short explanation of the cause.';

function bootstrap() {
  const grader = globalThis.PromptScoreGrader;
  const rawRubric = globalThis.RUBRIC_DATA;
  const mountRoot = document.getElementById('app-root');

  if (!grader || !rawRubric || !mountRoot) {
    console.error('PromptScore: Missing rubric data, grader engine, or #app-root mount.');
    return;
  }

  const compiledRubric = grader.compileRubric(rawRubric);

  /** @type {import('../model/assessment-model.js').AssessmentViewModel | null} */
  let currentViewModel = null;

  const view = createSidepanelView(mountRoot, {
    onPromptInput(text) {
      evaluate(text);
    },
    onRefresh() {
      void syncFromActiveTab();
    },
    onCopyGolden(text) {
      const targetText = text || currentViewModel?.goldenText || '';
      if (!targetText) return;
      navigator.clipboard
        .writeText(targetText)
        .then(() => view.showToast('📋 Golden prompt copied to clipboard!'))
        .catch(() => view.showToast('📋 Copied!'));
    },
    async onApplyGolden(text) {
      const targetText = text || currentViewModel?.goldenText || '';
      if (!targetText) return;

      const result = await bridge.replaceActivePrompt(targetText);
      view.showToast(result.message);
      if (result.ok) {
        view.setPromptText(targetText);
        evaluate(targetText);
      }
    },
  });

  const bridge = createTabBridge({
    contentScriptFile: 'content_script.js',
    onPromptChanged(event) {
      if (!view.isPromptFocused() && view.getPromptText() !== event.text) {
        view.setPromptText(event.text);
        view.setStatus(event.statusLabel, 'active');
        evaluate(event.text);
      }
    },
    onTabActivated() {
      void syncFromActiveTab();
    },
    onWindowFocus() {
      void syncFromActiveTab();
    },
  });

  function evaluate(text) {
    currentViewModel = buildAssessmentViewModel(text, compiledRubric, grader);
    view.renderAssessment(currentViewModel);
  }

  async function syncFromActiveTab() {
    const result = await bridge.queryActivePrompt();
    view.setStatus(result.statusLabel, result.connected || result.mode === 'local' ? 'active' : 'idle');

    if (result.mode === 'local') {
      const text = view.getPromptText() || DEFAULT_LOCAL_PROMPT;
      view.setPromptText(text);
      evaluate(text);
      return;
    }

    if (result.mode === 'empty') {
      if (result.statusLabel === 'No Chat Tab') {
        evaluate(view.getPromptText());
      }
      return;
    }

    if (result.text) {
      view.setPromptText(result.text);
      evaluate(result.text);
      if (result.toastMessage) {
        view.showToast(result.toastMessage);
      }
      return;
    }

    if (result.connected && !view.getPromptText()) {
      view.setPromptText(DEFAULT_CONNECTED_FALLBACK_PROMPT);
    }
    evaluate(view.getPromptText());
  }

  bridge.subscribe();
  view.setActiveTab('score');
  void syncFromActiveTab();
}

document.addEventListener('DOMContentLoaded', bootstrap);
