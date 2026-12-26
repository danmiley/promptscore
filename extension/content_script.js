/**
 * PromptScore Content Script (v0.2.0)
 *
 * MV3 page-side bridge structured into three focused internal responsibilities:
 *   1. ComposerAdapter — positive eligibility check, discovery, reading, and safe replacement
 *   2. SyncObserver    — debounces eligible composer/selection updates (including clearing)
 *   3. MessageHandler  — handles GET_PROMPT and REPLACE_PROMPT requests from the Side Panel
 *
 * Kept as a classic self-contained IIFE because MV3 content scripts execute in isolated
 * page worlds without static top-level ES module imports.
 */

(() => {
  if (window.__PROMPTSCORE_INJECTED__) {
    return;
  }
  window.__PROMPTSCORE_INJECTED__ = true;

  /** Must stay aligned with extension/lib/bridge/protocol.js */
  const MSG_TYPES = Object.freeze({
    GET_PROMPT: 'GET_PROMPT',
    REPLACE_PROMPT: 'REPLACE_PROMPT',
    PROMPT_CHANGED: 'PROMPT_CHANGED',
  });

  /**
   * Recognized primary chat composer selectors (checked before generic fallback).
   * Never matches `<input>` search/filter/form controls.
   */
  const PRIMARY_COMPOSER_SELECTORS = Object.freeze([
    'div[contenteditable="true"].ProseMirror',
    'div[contenteditable="true"][role="textbox"]',
    'div.ProseMirror[contenteditable="true"]',
    '#prompt-textarea',
    'fieldset div[contenteditable="true"]',
    'textarea[placeholder*="prompt" i]',
    'textarea[placeholder*="message" i]',
    'textarea[placeholder*="reply" i]',
    'textarea[placeholder*="ask" i]',
  ]);

  const GENERIC_COMPOSER_SELECTOR = 'div[contenteditable="true"], textarea';
  const SEARCH_HINT_RE = /\b(search|filter|find|query)\b/i;

  const MIN_SELECTION_LENGTH = 3;
  const SYNC_DEBOUNCE_MS = 200;
  const INITIAL_PROBE_DELAY_MS = 300;

  // ---------------------------------------------------------------------------
  // 1. ComposerAdapter — strict positive composer eligibility, read, and write
  // ---------------------------------------------------------------------------
  const ComposerAdapter = {
    isElementVisible(el) {
      if (!el || !el.isConnected || el.hidden) {
        return false;
      }
      try {
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') {
          return false;
        }
      } catch {
        return false;
      }
      return true;
    },

    isSearchLike(el) {
      const role = (el.getAttribute('role') || '').toLowerCase();
      if (role === 'searchbox') return true;
      if (el.closest && el.closest('[role="search"]')) return true;

      const hints = [
        el.getAttribute('type'),
        el.getAttribute('name'),
        el.getAttribute('id'),
        el.getAttribute('placeholder'),
        el.getAttribute('aria-label'),
      ]
        .filter(Boolean)
        .join(' ');
      return SEARCH_HINT_RE.test(hints);
    },

    /**
     * Positive composer eligibility predicate shared across reading, observing, and writing.
     * Refuses all `<input>` fields, disabled/read-only controls, hidden nodes, and search boxes.
     */
    isEligibleComposer(el) {
      if (!el || !(el instanceof Element)) return false;
      if (!this.isElementVisible(el)) return false;

      const tag = el.tagName;
      const isTextarea = tag === 'TEXTAREA';
      const isContentEditable = Boolean(el.isContentEditable) && tag !== 'INPUT';
      if (!isTextarea && !isContentEditable) {
        return false;
      }

      if (el.disabled || el.readOnly) return false;
      if (el.getAttribute('aria-disabled') === 'true') return false;
      if (el.getAttribute('aria-readonly') === 'true') return false;
      if (this.isSearchLike(el)) return false;

      return true;
    },

    getSelectedText() {
      const sel = window.getSelection();
      const text = sel ? sel.toString().trim() : '';
      return text.length >= MIN_SELECTION_LENGTH ? text : '';
    },

    /**
     * Resolve the host page's chat composer, prioritizing recognized host composers
     * over generic fields and failing closed when no eligible composer is present.
     */
    findComposer() {
      // 1. Prefer recognized chat composer selectors over any unrelated focused field.
      for (const selector of PRIMARY_COMPOSER_SELECTORS) {
        const matches = document.querySelectorAll(selector);
        for (const candidate of matches) {
          if (this.isEligibleComposer(candidate)) {
            return candidate;
          }
        }
      }

      // 2. If the active element itself is an eligible textarea/contenteditable composer, use it.
      const active = document.activeElement;
      if (this.isEligibleComposer(active)) {
        return active;
      }

      // 3. Fallback to a single unambiguous eligible textarea or contenteditable on the page.
      const genericMatches = [...document.querySelectorAll(GENERIC_COMPOSER_SELECTOR)].filter((el) =>
        this.isEligibleComposer(el)
      );
      if (genericMatches.length === 1) {
        return genericMatches[0];
      }

      return null;
    },

    readText(el) {
      if (!el) return '';
      if (el.tagName === 'TEXTAREA') {
        return el.value.trim();
      }
      if (el.isContentEditable) {
        const text = el.innerText || el.textContent || '';
        return text.trim();
      }
      return '';
    },

    readCurrentPrompt() {
      const composer = this.findComposer();
      const hasComposer = Boolean(composer);

      const selected = this.getSelectedText();
      if (selected) {
        return { success: true, hasComposer, text: selected, source: 'selection' };
      }

      if (!composer) {
        return { success: false, hasComposer: false, text: '', source: 'none' };
      }

      const text = this.readText(composer);
      return { success: true, hasComposer: true, text, source: 'composer' };
    },

    replaceText(newText) {
      const el = this.findComposer();
      if (!el || !this.isEligibleComposer(el)) {
        return false;
      }

      el.focus();

      if (el.tagName === 'TEXTAREA') {
        el.value = newText;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }

      if (el.isContentEditable) {
        let applied = false;
        try {
          const sel = window.getSelection();
          const range = document.createRange();
          range.selectNodeContents(el);
          if (sel) {
            sel.removeAllRanges();
            sel.addRange(range);
          }
          applied = document.execCommand('insertText', false, newText);
        } catch {
          applied = false;
        }

        if (!applied || this.readText(el) !== newText.trim()) {
          try {
            el.replaceChildren();
            const lines = newText.split('\n');
            for (const line of lines) {
              const p = document.createElement('p');
              p.textContent = line || '\u00A0';
              el.appendChild(p);
            }
          } catch {
            el.innerText = newText;
          }
        }

        try {
          el.dispatchEvent(
            new InputEvent('input', {
              bubbles: true,
              cancelable: true,
              inputType: 'insertText',
              data: newText,
            })
          );
        } catch {
          // Synthetic InputEvent not supported in all environments; fallback below
        }
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }

      return false;
    },
  };

  // ---------------------------------------------------------------------------
  // 2. SyncObserver — Debounced proactive updates to the Side Panel
  // ---------------------------------------------------------------------------
  const SyncObserver = (() => {
    let timerId = null;

    function emit(message) {
      try {
        chrome.runtime.sendMessage(message, () => {
          if (chrome.runtime.lastError) {
            // Side panel may be closed; suppress unchecked runtime.lastError warning.
          }
        });
      } catch {
        // Extension context may be invalidated during reload.
      }
    }

    function scheduleSync(allowEmpty = false) {
      clearTimeout(timerId);
      timerId = setTimeout(() => {
        const snapshot = ComposerAdapter.readCurrentPrompt();
        if (snapshot.success && (snapshot.text.length > 0 || (allowEmpty && snapshot.hasComposer))) {
          emit({
            type: MSG_TYPES.PROMPT_CHANGED,
            text: snapshot.text,
            source: snapshot.source,
            hasComposer: snapshot.hasComposer,
          });
        }
      }, SYNC_DEBOUNCE_MS);
    }

    function start() {
      document.addEventListener(
        'input',
        (event) => {
          const target = event.target;
          if (ComposerAdapter.isEligibleComposer(target)) {
            const activeComposer = ComposerAdapter.findComposer();
            if (activeComposer && activeComposer === target) {
              scheduleSync(true);
            }
          }
        },
        true
      );

      document.addEventListener('selectionchange', () => {
        if (ComposerAdapter.getSelectedText()) {
          scheduleSync(false);
        }
      });

      setTimeout(() => scheduleSync(false), INITIAL_PROBE_DELAY_MS);
    }

    return { start };
  })();

  // ---------------------------------------------------------------------------
  // 3. MessageHandler — Request/response channel from Side Panel
  // ---------------------------------------------------------------------------
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message.type !== 'string') {
      return false;
    }

    if (message.type === MSG_TYPES.GET_PROMPT) {
      sendResponse(ComposerAdapter.readCurrentPrompt());
      return true;
    }

    if (message.type === MSG_TYPES.REPLACE_PROMPT) {
      const success = ComposerAdapter.replaceText(message.text || '');
      sendResponse({ success });
      return true;
    }

    return false;
  });

  SyncObserver.start();
})();
