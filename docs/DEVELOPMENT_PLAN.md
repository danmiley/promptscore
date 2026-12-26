# Development Plan

Current milestones and active plan. Keep this short and dated.

## Completed Milestones
- **2026-10-05 — `v0.1.0` Offline MV3 Side Panel & Deterministic JS Grader**: Ported `prompt-templates/rubric.toml` engine to pure JS with 100% Python parity; delivered Chrome MV3 Side Panel with live Claude ProseMirror / ChatGPT sync and composer replacement.
- **2026-12-26 — `v0.2.0` Modular Architecture & Reusable UX Kit (`dev` branch)**: Partitioned the extension into 4 strict layers (`engine/`, `model/`, `lib/ui-kit/`, `lib/bridge/`, `app/`), extracted 11 DOM-safe, CSS-tokenized reusable Chrome extension UI primitives with standalone showcase (`mockups/ui-kit-demo/`), added Node unit tests and a self-contained loaded-extension Chromium E2E suite (`tests/test_extension_e2e.mjs`), and verified zero UX/feature/parity regression. Design record: [docs/designs/v0.2.0-modular-architecture.md](designs/v0.2.0-modular-architecture.md).

## Next Candidates
- Optional UI theme toggle (`.ext-theme-dark` / `.ext-theme-light`) persisted via `chrome.storage.local` in the PromptScore side panel.
- Extract `extension/lib/ui-kit/` into a standalone publishable package or shared template repo once a second Chrome extension adopts it.
- Merge `dev` into `main` after review.
