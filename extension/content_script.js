/**
 * PromptScore Content Script (v0.2.0)
 *
 * MV3 page-side bridge structured into three focused internal responsibilities:
 *   1. ComposerAdapter — locates and reads/writes chat composer inputs (Claude ProseMirror, ChatGPT, generic)
 *   2. SyncObserver    — debounces page input/selection updates and emits PROMPT_CHANGED events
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

  const COMPOSER_SELECTORS = Object.freeze([
    'div[contenteditable="true"].ProseMirror',
    'div[contenteditable="true"][role="textbox"]',
    'div.ProseMirror[contenteditable="true"]',
    'div[contenteditable="true"]',
    '#prompt-textarea',
    'div[role="textbox"]',
    'fieldset div[contenteditable="true"]',
    'textarea[placeholder*="prompt" i]',
    'textarea[placeholder*="message" i]',
    'textarea[placeholder*="reply" i]',
    'textarea',
    'fieldset textarea',
  ]);

  const MIN_SELECTION_LENGTH = 3;
  const SYNC_DEBOUNCE_MS = 200;
  const INITIAL_PROBE_DELAY_MS = 300;

  // ---------------------------------------------------------------------------
  // 1. ComposerAdapter — DOM discovery, reading, and framework-safe replacement
  // ---------------------------------------------------------------------------
  const ComposerAdapter = {
    getSelectedText() {
      const sel = window.getSelection();
      const text = sel ? sel.toString().trim() : '';
      return text.length >= MIN_SELECTION_LENGTH ? text : '';
    },

    findComposer() {
      const active = document.activeElement;
      if (
        active &&
        (active.tagName === 'TEXTAREA' || active.isContentEditable || active.tagName === 'INPUT')
      ) {
        return active;
      }

      for (const selector of COMPOSER_SELECTORS) {
        const el = document.querySelector(selector);
        if (el) return el;
      }
      return null;
    },

    readText(el) {
      if (!el) return '';
      if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
        return el.value.trim();
      }
      if (el.isContentEditable) {
        const text = el.innerText || el.textContent || '';
        return text.trim();
      }
      return '';
    },

    readCurrentPrompt() {
      const selected = this.getSelectedText();
      if (selected) {
        return { success: true, text: selected, source: 'selection' };
      }

      const composer = this.findComposer();
      if (!composer) {
        return { success: false, text: '', source: 'none' };
      }

      const text = this.readText(composer);
      return { success: Boolean(text), text: text || '', source: 'composer' };
    },

    replaceText(newText) {
      const el = this.findComposer();
      if (!el) return false;

      el.focus();

      if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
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

    function scheduleSync() {
      clearTimeout(timerId);
      timerId = setTimeout(() => {
        const snapshot = ComposerAdapter.readCurrentPrompt();
        if (snapshot.success && snapshot.text) {
          emit({
            type: MSG_TYPES.PROMPT_CHANGED,
            text: snapshot.text,
            source: snapshot.source,
          });
        }
      }, SYNC_DEBOUNCE_MS);
    }

    function start() {
      document.addEventListener(
        'input',
        (event) => {
          const target = event.target;
          if (
            target &&
            (target.isContentEditable || target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')
          ) {
            scheduleSync();
          }
        },
        true
      );

      document.addEventListener('selectionchange', () => {
        if (ComposerAdapter.getSelectedText()) {
          scheduleSync();
        }
      });

      setTimeout(scheduleSync, INITIAL_PROBE_DELAY_MS);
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
