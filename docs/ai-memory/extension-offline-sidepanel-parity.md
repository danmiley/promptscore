# Extension Offline Sidepanel and Grader Parity

The Chrome extension (`v0.2.0`) uses an offline MV3 Side Panel with isolated extension origin, four-layer modular boundaries (`engine/`, `model/`, `lib/ui-kit/`, `lib/bridge/`, `app/`), and a pure JS rubric engine with verified mathematical parity to Python.

- Why it matters: Prevents accidental introduction of backend servers, network dependencies, or domain/Chrome coupling inside reusable UI components; preserves prompt privacy in Chrome's isolated `chrome-extension://` origin; keeps zero-build unpacked loading intact.
- How to apply:
  - When updating `prompt-templates/rubric.toml`, always run `python3 scripts/export_rubric_json.py` to regenerate `extension/engine/rubric.json` and `extension/engine/rubric_data.js`, then verify with `npm run test:parity`. Note: rubric TOML inserts use key `dimension` (not `dimension_id`) and `generated = "plan"`.
  - Respect layer boundaries: `extension/lib/ui-kit/` must stay free of `chrome.*`, PromptScore domain logic, and dynamic `innerHTML`; `extension/model/` must stay free of DOM and `chrome.*`; `extension/lib/bridge/` must stay free of DOM rendering and domain logic.
  - Validate changes with `npm run test:all` (parity + Node unit tests + hermetic Chromium loaded-extension E2E).
- Evidence: `npm run test:parity` (100% exact match across all 4 sample prompts), `npm run test:unit` (31/31 passing across model and bridge suites), and `npm run test:e2e` (all 3 artifacts, live ProseMirror sync, and composer replacement verified in Chromium with zero console/page errors).
- Last confirmed: 2026-12-26
