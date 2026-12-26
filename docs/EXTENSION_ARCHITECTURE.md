# PromptScore Extension Architecture Guide (`v0.2.0`)

This document describes the modular architecture of the PromptScore Chrome Manifest V3 extension introduced in `v0.2.0`, its enforced layer boundaries, target-safety invariants, and how to reuse its UX Kit and Chrome Host Bridge in other Chrome extensions.

---

## 1. Architectural Overview

PromptScore `v0.2.0` replaces the `v0.1.0` monolithic side-panel script/stylesheet with four cleanly separated layers built on **zero-build native ES Modules** (`<script type="module">`) and **tokenized CSS custom properties**. Chrome loads `extension/` directly via **Load unpacked** with no bundler or build step required.

```mermaid
flowchart TD
  App["Layer 4: PromptScore App\nextension/app/ + sidepanel.html"]
  Model["Layer 3: Pure View-Model\nextension/model/assessment-model.js"]
  Engine["Deterministic Grader Engine\nextension/engine/grader.js + rubric_data.js"]
  UIKit["Layer 1: Reusable UX Kit\nextension/lib/ui-kit/"]
  Bridge["Layer 2: Chrome MV3 Host Bridge\nextension/lib/bridge/"]
  Content["Page Content Script\nextension/content_script.js"]

  App --> Model
  App --> UIKit
  App --> Bridge
  Model --> Engine
  Bridge -. "chrome.tabs / chrome.runtime messages" .-> Content
```

---

## 2. Layer Responsibilities & Enforced Invariants

| Layer | Location | Responsibilities | Strictly Forbidden |
| :--- | :--- | :--- | :--- |
| **1. Reusable UX Kit** | `extension/lib/ui-kit/` | Generic side-panel layout, `--ext-*` design tokens (dark default + `.ext-theme-light`), scoped `[hidden]` collapse, and 11 DOM-safe component factories | `chrome.*`, `engine/`, `model/`, PromptScore strings, dynamic `innerHTML` |
| **2. Chrome MV3 Bridge** | `extension/lib/bridge/` + `extension/content_script.js` | Message protocol, fail-closed target-tab + generation binding, sender-filtered live sync, positive composer eligibility, dynamic `chrome.scripting.executeScript` retry, structured `BRIDGE_REASONS` | DOM rendering or UI copy (in `lib/bridge/`), `engine/`, `model/`, `ui-kit/` |
| **3. Domain Model & Engine** | `extension/model/` + `extension/engine/` | Deterministic rubric grading, golden prompt rewriting, segment annotation, and projection into UI-ready view models | `document`, `window` DOM APIs, `chrome.*`, `ui-kit/`, `bridge/` |
| **4. App Composition** | `extension/app/` + `extension/sidepanel.html` | Brand CSS overrides (`promptscore.css`), composing `ui-kit` primitives (`sidepanel-view.js`), empty/local-edit draft policy, clipboard error reporting, and mapping `BRIDGE_REASONS` to product copy (`sidepanel.js`) | Raw scoring math, raw `chrome.scripting` calls, `innerHTML` templating |

---

## 3. Reusing the UX Kit in Other Chrome Extensions

`extension/lib/ui-kit/` is intentionally self-contained and framework-free so any Chrome MV3 Side Panel or Popup extension can adopt it immediately.

### Quick Start for Another Extension
1. Copy `extension/lib/ui-kit/` into your target extension (e.g., `your-ext/lib/ui-kit/`).
2. Include the three base stylesheets in your `sidepanel.html` or `popup.html`, followed by your own brand override stylesheet:
   ```html
   <link rel="stylesheet" href="lib/ui-kit/styles/tokens.css">
   <link rel="stylesheet" href="lib/ui-kit/styles/shell.css">
   <link rel="stylesheet" href="lib/ui-kit/styles/components.css">
   <link rel="stylesheet" href="app/brand.css">
   ```
   *(Note: `styles/shell.css` applies a document-level reset and disables `body` scrolling for full-height side panels. Omit `shell.css` if embedding individual widgets inside an existing scrollable page.)*
3. Omit `.ext-theme-dark` on `<body>` (dark mode is the `:root` default), add `.ext-theme-light` only when activating light mode, and add `class="ext-panel-mount"` on an outer wrapper if `.ext-panel` is nested inside a mount `<div>`.
4. Import component factories via ES Modules:
   ```js
   import {
     createPanelHeader,
     createTabBar,
     createScoreGaugeCard,
     createDiagnosticList,
     createToast,
   } from '../lib/ui-kit/index.js';
   ```

### Component Factory Lifecycle
All **11** factories return `{ el, destroy() }`. They split into two explicit interfaces:
- **Updatable widgets (10 factories)**: also provide `update(nextProps)` (`createPanelHeader`, `createSourceInputBar`, `createTabBar`, `createScoreGaugeCard`, `createDiagnosticList`, `createTipCardList`, `createDataTableAccordion`, `createAnnotatedSegmentList`, `createCodePreviewBox`, `createPanelFooter`).
- **Imperative notification controller (`createToast`)**: provides `show(message, durationMs = 2600)` and `hide()` (no `update()` method).

For forward programmatic pane transitions (such as moving from Markup to Golden Prompt), use `tabBar.navigateTo(tabId)` so the scroll container resets to top and focus moves cleanly to the destination tab button instead of dropping to `BODY`.

### Theming via `--ext-*` CSS Tokens
Override tokens in a stylesheet loaded after `tokens.css`:
- **Brand accent** (`--ext-accent`, `--ext-accent-gradient`, `--ext-accent-glow`): overrides on `:root` inherit cleanly across both dark and light themes; add `.ext-theme-light { ... }` if you want light-specific accent or tier colors.
- **Surfaces & borders**: `--ext-bg-primary`, `--ext-bg-surface`, `--ext-bg-surface-elevated`, `--ext-border-subtle`, `--ext-border-medium`.
- **4-Tier status scale** (used by `ScoreGaugeCard` SVG stroke, badges, and scale bar): `--ext-tier-1` through `--ext-tier-4` (plus `-bg` and `-border` variants).

### Standalone Decoupling Proof
Open `mockups/ui-kit-demo/index.html` over any static local server (e.g., `python3 -m http.server`) to inspect all 11 components running in a completely unrelated mock extension ("PR Lens — PR Readiness & Accessibility Auditor") with live dark/light theme switching and interactive tier presets.

For the full per-component prop reference, see [extension/lib/ui-kit/README.md](../extension/lib/ui-kit/README.md).

---

## 4. Chrome MV3 Host Bridge & User-Data Safety

`extension/lib/bridge/` and `extension/content_script.js` enforce strict target safety:
- **Target & Generation Binding (`protocol.js` + `tab-bridge.js`)**: Every read, live broadcast, and write is tied to `{ tabId, generation }`. Foreign-tab and sender-less `PROMPT_CHANGED` broadcasts are ignored, ambiguous multi-tab windows fail closed (`BRIDGE_REASONS.AMBIGUOUS_TARGET`), and delayed write retries abort (`BRIDGE_REASONS.TARGET_CHANGED`) rather than redirecting into a newly activated tab.
- **Structured Reasons**: `tab-bridge.js` returns machine-readable `BRIDGE_REASONS` with zero UI strings; the app controller owns all user-facing copy.
- **Positive Composer Eligibility (`content_script.js`)**: Reading, observing, and replacing share one `isEligibleComposer()` predicate that prefers recognized chat composers (`.ProseMirror`, `#prompt-textarea`, chat-labeled textareas) and refuses `<input>` search/filter/form controls, hidden elements, disabled/read-only fields, and ambiguous unlabelled fields.
- **Empty & Local-Edit Draft Policy (`app/sidepanel.js`)**: Fresh empty composers render blank (`0 words`, score `300`) with zero fabricated sample prompts. Confirmed empty reads clear stale host text; intentional local edits are preserved across passive focus events and replaced only on explicit Refresh or a live composer change from the bound tab. Direct insertion is disabled whenever no eligible composer is present.

---

## 5. Verification & Test Strategy

| Test Suite | Command | What It Proves |
| :--- | :--- | :--- |
| Python developer harness | `.venv/bin/pytest && .venv/bin/ruff check && .venv/bin/pyright --pythonpath .venv/bin/python` | Canonical Python rubric engine, CLI contracts, strict typing, hermetic isolation |
| Python ↔ JS Grader Parity | `npm run test:parity` (`node tests/test_js_parity.js`) | Exact match on integer scores, bands, word counts, quality (`diff < 1e-9`), untrimmed golden prompt strings, and every `annotate_segments` item across all 4 sample prompts |
| Pure Model & Bridge Unit Tests | `npm run test:unit` (`node --test tests/test_assessment_model.mjs tests/test_tab_bridge.mjs`) | View-model derivations, boundary invariants, target/generation binding, delayed write abort, foreign sender filtering, and listener cleanup |
| Loaded-Extension Chromium E2E | `npm run test:e2e` (`node tests/test_extension_e2e.mjs`) | Hermetic local fixtures + real Chromium with `--load-extension`, covering auto-sync before Refresh, background live typing without focus, exact clipboard write + rejection, two-tab isolation, search-sibling immunity, empty/clear flows, CTA scroll/focus, and a second UI-kit consumer at `360×640` & `450×640` *(validates extension DOM read/write behavior; does not test proprietary third-party editor internals)* |
