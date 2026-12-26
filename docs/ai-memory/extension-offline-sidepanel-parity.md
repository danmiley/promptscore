# Extension Offline Sidepanel and Grader Parity

The Chrome extension (`v0.2.0`) uses an offline MV3 Side Panel with isolated extension origin, four-layer modular boundaries (`engine/`, `model/`, `lib/ui-kit/`, `lib/bridge/`, `app/`), strict target/composer safety, and a pure JS rubric engine with verified mathematical parity to Python.

- Why it matters: Prevents accidental introduction of backend servers, network dependencies, cross-tab/wrong-field overwrites, or domain/Chrome coupling inside reusable UI components; preserves prompt privacy in Chrome's isolated `chrome-extension://` origin; keeps zero-build unpacked loading intact.
- How to apply:
  - When updating `prompt-templates/rubric.toml`, run `python3 scripts/export_rubric_json.py` to regenerate `extension/engine/rubric.json` and `extension/engine/rubric_data.js`, then verify with `npm run test:parity` (`score`, `band`, `words`, `quality < 1e-9`, exact `ideal`, exact `annotate_segments`). Rubric TOML inserts use key `dimension` (not `dimension_id`) and `generated = "plan"`.
  - Respect layer boundaries: `extension/lib/ui-kit/` stays free of `chrome.*`, PromptScore domain logic, and dynamic `innerHTML`; `extension/model/` stays free of DOM and `chrome.*`; `extension/lib/bridge/` stays free of DOM rendering, UI copy, and domain logic.
  - Keep `:root` as the default dark token root (never re-declare `--ext-accent` on `body.ext-theme-dark`), keep scoped `[hidden]` display-none enforcement on kit containers, bind every read/broadcast/write to `{ tabId, generation }`, and require positive composer eligibility before writing.
  - Validate changes with `npm run test:all` (exact parity + Node unit tests + hermetic Chromium loaded-extension & second-consumer UI-kit E2E).
- Evidence: `npm run test:parity` (0.00e+0 quality diff, exact ideal and segment match across all 4 samples), `npm run test:unit` (29/29 passing), and `npm run test:e2e` (all 14 scenarios passing with negative-control verification).
- Last confirmed: 2026-12-26
