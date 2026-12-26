/**
 * PromptScore Side Panel Controller (v0.2.0)
 *
 * Thin composition root connecting:
 *   - Model:  ../model/assessment-model.js + global PromptScoreGrader / RUBRIC_DATA
 *   - View:   ./sidepanel-view.js (composed from ../lib/ui-kit/)
 *   - Bridge: ../lib/bridge/tab-bridge.js + protocol.js
 *
 * Presentation copy, empty-state policy, target-binding validation, and
 * clipboard error reporting all live here — keeping the bridge domain-agnostic.
 *
 * @module extension/app/sidepanel
 */

import { buildAssessmentViewModel } from '../model/assessment-model.js';
import { BRIDGE_REASONS } from '../lib/bridge/protocol.js';
import { createTabBridge } from '../lib/bridge/tab-bridge.js';
import { createSidepanelView } from './sidepanel-view.js';

/**
 * Parse an optional explicit `?targetTabId=<int>` query parameter for deterministic
 * test binding when multiple tabs exist.
 *
 * @returns {number | null}
 */
function parseExplicitTargetTabId() {
  try {
    const raw = new URLSearchParams(window.location.search).get('targetTabId');
    if (!raw) return null;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Map a structured bridge query result to a status pill label and tone.
 *
 * @param {import('../lib/bridge/tab-bridge.js').PromptQueryResult} result
 * @returns {{ label: string, tone: 'active' | 'idle' | 'warning', toast: string | null }}
 */
function formatQueryPresentation(result) {
  const site = result.siteLabel || 'Active Tab';
  switch (result.reason) {
    case BRIDGE_REASONS.LOCAL_MODE:
      return { label: 'Local Mode', tone: 'active', toast: null };
    case BRIDGE_REASONS.NO_ACTIVE_TAB:
      return { label: 'No Active Tab', tone: 'idle', toast: null };
    case BRIDGE_REASONS.AMBIGUOUS_TARGET:
      return { label: 'Select Chat Tab', tone: 'warning', toast: null };
    case BRIDGE_REASONS.NO_TARGET_TAB:
      return { label: 'No Chat Tab', tone: 'idle', toast: null };
    case BRIDGE_REASONS.READ_OK:
      return {
        label: `${site} (${result.source})`,
        tone: 'active',
        toast: result.injected
          ? `✦ Connected to ${site}`
          : `✦ Read ${result.source} from ${site}`,
      };
    case BRIDGE_REASONS.EMPTY_COMPOSER:
      return { label: `Connected: ${site}`, tone: 'active', toast: null };
    case BRIDGE_REASONS.NO_COMPOSER:
      return { label: `No Composer (${site})`, tone: 'idle', toast: null };
    case BRIDGE_REASONS.NOT_CONNECTED:
    default:
      return { label: `Ready (${site})`, tone: 'idle', toast: null };
  }
}

/**
 * Map a structured bridge replace outcome to a user-facing toast message.
 *
 * @param {import('../lib/bridge/tab-bridge.js').PromptReplaceResult} result
 * @returns {string}
 */
function formatReplaceToast(result) {
  switch (result.reason) {
    case BRIDGE_REASONS.REPLACED:
      return '⚡ Replaced draft with Golden Prompt in chat!';
    case BRIDGE_REASONS.LOCAL_APPLIED:
      return '⚡ Golden prompt applied locally';
    case BRIDGE_REASONS.TARGET_CHANGED:
      return '⚠️ Active tab changed — refresh before inserting.';
    case BRIDGE_REASONS.TARGET_MISSING:
      return '⚠️ No connected chat tab to insert into.';
    case BRIDGE_REASONS.REPLACE_FAILED:
    default:
      return '⚠️ Could not find an eligible chat composer to replace.';
  }
}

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

  /**
   * Draft ownership policy (AUD-003):
   * - 'empty': initial clean state (never seeded with fabricated sample prompts)
   * - 'host': synced from the bound tab; cleared automatically on confirmed empty_composer or tab switch
   * - 'local-edit': user edited the textarea directly; preserved across passive focus events,
   *   replaced only on explicit Refresh or a live composer update from the bound tab.
   *
   * @type {'empty' | 'host' | 'local-edit'}
   */
  let draftOrigin = 'empty';

  /**
   * Captures the exact tab + generation + composer availability for the reviewed draft (AUD-001/002).
   * @type {{ mode: 'tab' | 'local' | 'empty', tabId: number | null, generation: number, hasComposer: boolean }}
   */
  let draftTarget = { mode: 'empty', tabId: null, generation: 0, hasComposer: false };

  function updateApplyCapability() {
    const hasGolden = Boolean(currentViewModel && currentViewModel.goldenText.trim().length > 0);

    if (draftTarget.mode === 'local') {
      view.setApplyState({
        enabled: hasGolden,
        note: 'Applies the Golden Prompt to the local preview editor.',
      });
      return;
    }

    if (draftTarget.tabId != null && draftTarget.hasComposer) {
      view.setApplyState({
        enabled: hasGolden,
        note: 'Directly replaces your draft prompt in Claude / ChatGPT.',
      });
      return;
    }

    view.setApplyState({
      enabled: false,
      note: 'No eligible chat composer detected on the active tab.',
    });
  }

  const view = createSidepanelView(mountRoot, {
    onPromptInput(text) {
      draftOrigin = 'local-edit';
      evaluate(text);
    },
    onRefresh() {
      void syncFromActiveTab({ explicit: true });
    },
    async onCopyGolden(text) {
      const targetText = text || currentViewModel?.goldenText || '';
      if (!targetText) return;

      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
        view.showToast('⚠️ Clipboard unavailable — select and copy text manually.');
        return;
      }

      try {
        await navigator.clipboard.writeText(targetText);
        view.showToast('📋 Golden prompt copied to clipboard!');
      } catch {
        view.showToast('⚠️ Copy failed — select the text above to copy manually.');
      }
    },
    async onApplyGolden(text) {
      const targetText = text || currentViewModel?.goldenText || '';
      if (!targetText) return;

      const expectedTarget =
        draftTarget.mode === 'tab'
          ? { tabId: draftTarget.tabId, generation: draftTarget.generation }
          : null;

      const result = await bridge.replaceActivePrompt(targetText, expectedTarget);
      view.showToast(formatReplaceToast(result));

      if (result.ok) {
        draftOrigin = result.mode === 'tab' ? 'host' : 'local-edit';
        view.setPromptText(targetText);
        evaluate(targetText);
      }
    },
  });

  const bridge = createTabBridge({
    contentScriptFile: 'content_script.js',
    targetTabId: parseExplicitTargetTabId(),
    onPromptChanged(event) {
      if (view.isPromptFocused()) {
        return;
      }
      draftTarget = {
        mode: 'tab',
        tabId: event.tabId,
        generation: event.generation,
        hasComposer: event.hasComposer,
      };
      draftOrigin = 'host';
      view.setPromptText(event.text);
      view.setStatus(
        event.source === 'selection' ? 'Selection Detected' : 'Live Synced',
        'active'
      );
      evaluate(event.text);
    },
    onTabActivated() {
      void syncFromActiveTab({ explicit: false });
    },
    onWindowFocus() {
      void syncFromActiveTab({ explicit: false });
    },
  });

  function evaluate(text) {
    currentViewModel = buildAssessmentViewModel(text, compiledRubric, grader);
    view.renderAssessment(currentViewModel);
    updateApplyCapability();
  }

  /**
   * Sync draft state from the active tab.
   * @param {{ explicit: boolean }} [options]
   */
  async function syncFromActiveTab({ explicit = false } = {}) {
    const result = await bridge.queryActivePrompt();
    if (result.stale) {
      return;
    }

    const presentation = formatQueryPresentation(result);
    view.setStatus(presentation.label, presentation.tone);

    draftTarget = {
      mode: result.mode,
      tabId: result.tabId,
      generation: result.generation,
      hasComposer: result.hasComposer,
    };

    if (result.mode === 'local') {
      evaluate(view.getPromptText());
      return;
    }

    if (result.reason === BRIDGE_REASONS.READ_OK && typeof result.text === 'string') {
      if (explicit || draftOrigin !== 'local-edit') {
        draftOrigin = 'host';
        view.setPromptText(result.text);
        evaluate(result.text);
        if (presentation.toast) {
          view.showToast(presentation.toast);
        }
      } else {
        updateApplyCapability();
      }
      return;
    }

    if (result.reason === BRIDGE_REASONS.EMPTY_COMPOSER) {
      if (explicit || draftOrigin !== 'local-edit') {
        draftOrigin = 'host';
        view.setPromptText('');
        evaluate('');
      } else {
        updateApplyCapability();
      }
      return;
    }

    // No composer, ambiguous target, no active tab, or disconnected:
    // Clear stale host-synced text from a previous tab, but preserve intentional local edits.
    if (draftOrigin === 'host') {
      draftOrigin = 'empty';
      view.setPromptText('');
    }
    evaluate(view.getPromptText());
  }

  bridge.subscribe();
  view.setActiveTab('score');
  evaluate('');
  void syncFromActiveTab({ explicit: false });
}

document.addEventListener('DOMContentLoaded', bootstrap);
