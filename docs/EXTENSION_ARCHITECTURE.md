# PromptScore Extension Architecture Guide (`v0.2.0`)

This document describes the modular architecture of the PromptScore Chrome Manifest V3 extension introduced in `v0.2.0`, its enforced layer boundaries, and how to reuse its UX Kit and Chrome Host Bridge in other Chrome extensions.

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
| **1. Reusable UX Kit** | `extension/lib/ui-kit/` | Generic side-panel layout, `--ext-*` design tokens (dark & light themes), and 11 DOM-safe component factories | `chrome.*`, `engine/`, `model/`, PromptScore strings, dynamic `innerHTML` |
| **2. Chrome MV3 Bridge** | `extension/lib/bridge/` + `extension/content_script.js` | Message protocol, active-tab discovery, dynamic `chrome.scripting.executeScript` fallback, live composer/selection sync, local-mode degradation | DOM rendering (in `lib/bridge/`), `engine/`, `model/`, `ui-kit/` |
| **3. Domain Model & Engine** | `extension/model/` + `extension/engine/` | Deterministic rubric grading, golden prompt rewriting, segment annotation, and projection into UI-ready view models | `document`, `window` DOM APIs, `chrome.*`, `ui-kit/`, `bridge/` |
| **4. App Composition** | `extension/app/` + `extension/sidepanel.html` | Brand CSS overrides (`promptscore.css`), composing `ui-kit` primitives (`sidepanel-view.js`), wiring events between Model, View, and Bridge (`sidepanel.js`) | Raw scoring math, raw `chrome.scripting` calls, `innerHTML` templating |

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
3. Add `class="ext-theme-dark"` (or `class="ext-theme-light"`) to `<body>` and `class="ext-panel-mount"` to your root mount container so the panel header and footer pin cleanly to the viewport height.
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

### Component Factory Contract
Every UI primitive follows the same lifecycle signature:
```js
const widget = createWidget(container, initialProps);
// widget.el            — root HTMLElement
// widget.update(props) — partial prop update + safe DOM re-render
// widget.destroy()     — detaches listeners and removes DOM node
```

### Theming via `--ext-*` CSS Tokens
Override any subset of semantic tokens in your extension's brand stylesheet:
- **Brand accent**: `--ext-accent`, `--ext-accent-gradient`, `--ext-accent-glow`
- **Surfaces & borders**: `--ext-bg-primary`, `--ext-bg-surface`, `--ext-bg-surface-elevated`, `--ext-border-subtle`, `--ext-border-medium`
- **4-Tier status scale** (used by `ScoreGaugeCard` SVG stroke, badges, and scale bar): `--ext-tier-1` through `--ext-tier-4` (plus `-bg` and `-border` variants)
- **Themes**: Switch between dark (default / `.ext-theme-dark`) and light (`.ext-theme-light`) by toggling a single class on `<body>` or the panel container.

### Standalone Decoupling Proof
Open `mockups/ui-kit-demo/index.html` over any static local server (e.g., `python3 -m http.server`) to inspect all 11 components running in a completely unrelated mock extension ("PR Lens — PR Readiness & Accessibility Auditor") with live dark/light theme switching and interactive tier presets.

For the full per-component prop reference, see [extension/lib/ui-kit/README.md](../extension/lib/ui-kit/README.md).

---

## 4. Reusing the Chrome MV3 Host Bridge

`extension/lib/bridge/` provides a testable, UI-agnostic pattern for side-panel extensions that read from or write back to active browser tabs:
- **`protocol.js`**: Centralizes message types (`MSG_TYPES`), friendly URL labeling (`getSiteLabel`), and safe target-tab resolution (`pickTargetTab`, automatically skipping `chrome-extension://` tabs).
- **`tab-bridge.js`**: `createTabBridge(options)` accepts injectable `chromeApi` and `windowTarget` dependencies so it can be unit-tested in Node without a browser, degrades cleanly to `Local Mode` when run outside Chrome, and transparently handles dynamic `chrome.scripting.executeScript` injection if a target tab was open prior to extension install/reload.

---

## 5. Verification & Test Strategy

Every layer is verified independently and end-to-end:

| Test Suite | Command | What It Proves |
| :--- | :--- | :--- |
| Python developer harness | `.venv/bin/pytest && .venv/bin/ruff check && .venv/bin/pyright --pythonpath .venv/bin/python` | Canonical Python rubric engine, CLI contracts, strict typing, hermetic isolation |
| Python ↔ JS Grader Parity | `npm run test:parity` (`node tests/test_js_parity.js`) | Exact match on numeric scores, bands, word counts, quality, and golden prompt output across all sample prompts |
| Pure Model & Bridge Unit Tests | `npm run test:unit` (`node --test tests/test_assessment_model.mjs tests/test_tab_bridge.mjs`) | View-model derivations, boundary invariants, and mocked MV3 bridge flows (direct, dynamic inject retry, local mode, listener cleanup) |
| Loaded-Extension Chromium E2E | `npm run test:e2e` (`node tests/test_extension_e2e.mjs`) | Hermetic in-process ProseMirror chat server + real Chromium with `--load-extension`, validating sync, live typing, all 3 artifacts, rubric table, copy, composer replacement, and zero console/page errors |
