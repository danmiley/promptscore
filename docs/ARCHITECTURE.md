# Architecture

PromptScore consists of two cooperating surfaces: a Python developer harness (canonical rubric oracle and offline CLI grader) and a zero-build Chrome Manifest V3 Side Panel extension (`v0.2.0`).

## Repository Map

- `src/promptscore/`: Python developer tooling; not shipped in Chrome.
- `scripts/score_prompt.py`: grades one prompt file into `reports/<timestamp>_<stem>/`.
- `scripts/export_rubric_json.py`: compiles `prompt-templates/rubric.toml` into `extension/engine/rubric.json` and `extension/engine/rubric_data.js`.
- `prompt-templates/`: canonical structural rubric (`rubric.toml`) and characteristics spec.
- `sample-prompts/`: fixture prompts used for Python/JS parity and E2E verification.
- `reports/`: generated grade reports. Gitignored except `reports/README.md`.
- `tests/`: Python unit/CLI contract tests (`pytest`), Python↔JS mathematical parity (`tests/test_js_parity.js`), pure Node unit tests (`tests/test_assessment_model.mjs`, `tests/test_tab_bridge.mjs`), and loaded-extension Chromium E2E tests (`tests/test_extension_e2e.mjs`).
- `docs/designs/`: versioned architecture design documents (including [v0.2.0-modular-architecture.md](designs/v0.2.0-modular-architecture.md)).
- `docs/EXTENSION_ARCHITECTURE.md`: detailed reference for the `v0.2.0` four-layer extension architecture and UX kit reuse.
- `mockups/extension-ux/`: historical UX exploration prototypes (preserved as-is).
- `mockups/ui-kit-demo/`: standalone non-PromptScore showcase demonstrating `extension/lib/ui-kit/` decoupling and dark/light theming.
- `scripts/polymath/`: installer-owned QA and skill script packs.
- `.agents/skills/`, `.claude/skills/`: installed skill discovery lanes.
- `docs/polymath-install.toml`: installer-owned composition and provenance.
- `dist/reports/`: ignored QA and screenshot output.

## Chrome Extension Architecture (`extension/`, v0.2.0)

The Chrome extension uses the native `chrome.sidePanel` API rather than in-page UI injection. This guarantees origin sandboxing (page CSS/scripts cannot leak into the panel), treats page text strictly as untrusted string data, runs 100% offline with zero build steps, and loads directly via Chrome **Load unpacked** using native ES Modules.

As of `v0.2.0`, `extension/` is partitioned into four strict layers with one-way dependencies:

1. **Reusable Extension UX Kit (`extension/lib/ui-kit/`)** — *Zero domain logic, zero `chrome.*`, zero `innerHTML`*
   - `styles/tokens.css`, `styles/shell.css`, `styles/components.css`: `--ext-*` CSS design tokens (dark default + `.ext-theme-light`), panel shell layout, and scoped `.ext-*` primitive styles.
   - `components/*.js` & `index.js`: 11 vanilla ES-module component factories (`createPanelHeader`, `createSourceInputBar`, `createTabBar`, `createScoreGaugeCard`, `createDiagnosticList`, `createTipCardList`, `createDataTableAccordion`, `createAnnotatedSegmentList`, `createCodePreviewBox`, `createToast`, `createPanelFooter`) plus safe DOM builders (`dom.js`).
   - Designed to be copied or imported directly into other Chrome MV3 extensions. See `extension/lib/ui-kit/README.md`.
2. **Reusable Chrome MV3 Host Bridge (`extension/lib/bridge/` + `extension/content_script.js`)** — *Zero UI, zero domain logic*
   - `lib/bridge/protocol.js`: frozen message type constants (`GET_PROMPT`, `REPLACE_PROMPT`, `PROMPT_CHANGED`), URL site-label helper, and target-tab selection.
   - `lib/bridge/tab-bridge.js`: side-panel bridge encapsulating `chrome.tabs`, dynamic `chrome.scripting.executeScript` fallback, live broadcast subscriptions, and graceful local-mode fallback.
   - `content_script.js`: self-contained MV3 page script structured into `ComposerAdapter` (Claude ProseMirror, ChatGPT `#prompt-textarea`, generic inputs), `SyncObserver`, and `MessageHandler`.
3. **Domain Engine & Pure View-Model (`extension/engine/` + `extension/model/`)** — *Zero DOM, zero `chrome.*`*
   - `engine/grader.js`, `engine/rubric_data.js`, `engine/rubric.json`: pure deterministic JS grader with verified 100% mathematical and golden-prompt parity to `src/promptscore/`.
   - `model/assessment-model.js`: pure `buildAssessmentViewModel()` projecting raw grader results into JSON-serializable view models for any UI surface.
4. **Thin Application Composition (`extension/app/` + `extension/sidepanel.html`)**
   - `sidepanel.html`: minimal shell mounting CSS layers, UMD engine scripts, and `<script type="module" src="app/sidepanel.js">`.
   - `app/promptscore.css`: PromptScore brand accent token overrides only.
   - `app/sidepanel-view.js`: composes `lib/ui-kit/` primitives into the 3 artifacts (Credit Score, Markup, Golden Prompt).
   - `app/sidepanel.js`: thin controller wiring `TabBridge` ↔ `AssessmentModel` ↔ `SidepanelView`.
   - `background.js`: MV3 service worker registering `openPanelOnActionClick` and injecting `content_script.js` into open matching tabs on install/update.

See [docs/EXTENSION_ARCHITECTURE.md](EXTENSION_ARCHITECTURE.md) for component contracts, CSS token tables, and reuse instructions.
