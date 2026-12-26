# Engineering Log

## 2026-12-26: Extension v0.2.0 modular architecture & reusable UX kit (`dev` branch)

Refactored the Chrome MV3 extension on branch `dev` (bumped `extension/manifest.json`
from `0.1.0` to `0.2.0`) into four strict, zero-build native ES-module layers
without altering user-facing UX, capabilities, or Python-to-JS grader parity.

Design blueprint: `docs/designs/v0.2.0-modular-architecture.md`.
Architecture guide: `docs/EXTENSION_ARCHITECTURE.md`.

Key changes:
1. **Pure Domain View-Model (`extension/model/`)**:
   - Extracted `extension/model/assessment-model.js` (`buildAssessmentViewModel`,
     `classifyBandTier`, `classifySegment`, `formatWordCount`, `SCORE_TIERS`) with
     zero DOM and zero `chrome.*` dependencies; preserved `extension/engine/`
     unchanged as the Python parity oracle.
   - Added Node built-in unit suite `tests/test_assessment_model.mjs` (15/15 pass).
2. **Reusable Chrome Extension UX Kit (`extension/lib/ui-kit/`)**:
   - Split monolithic `extension/sidepanel.css` into semantic `--ext-*` design
     tokens (`styles/tokens.css`, dark default + `.ext-theme-light`), panel shell
     layout (`styles/shell.css`), and scoped `.ext-*` primitive styles
     (`styles/components.css`). Moved gauge stroke colors from JS hex literals to
     CSS `.ext-tier-1`..`.ext-tier-4` classes.
   - Built 11 domain-agnostic, DOM-safe (zero `innerHTML`) ES-module component
     factories (`PanelHeader`, `SourceInputBar`, `TabBar`, `ScoreGaugeCard`,
     `DiagnosticList`, `TipCardList`, `DataTableAccordion`,
     `AnnotatedSegmentList`, `CodePreviewBox`, `Toast`, `PanelFooter`) plus
     `components/dom.js`, barrel `index.js`, and reuse guide `lib/ui-kit/README.md`.
   - Fixed overlapping toast dismissal timer race in `Toast`.
   - Added standalone non-PromptScore showcase under `mockups/ui-kit-demo/`
     ("PR Lens" auditor with dark/light theme toggle and score presets) to prove
     zero domain or Chrome coupling; preserved `mockups/extension-ux/` untouched.
3. **Reusable Chrome MV3 Host Bridge (`extension/lib/bridge/` + `content_script.js`)**:
   - Extracted `lib/bridge/protocol.js` and `lib/bridge/tab-bridge.js` with
     dependency-injected `chromeApi`/`windowTarget`, dynamic
     `chrome.scripting.executeScript` fallback, live broadcast subscriptions, and
     graceful local-mode degradation.
   - Structured `extension/content_script.js` into `ComposerAdapter`,
     `SyncObserver`, and `MessageHandler` while keeping MV3 classic IIFE format.
   - Added Node unit suite `tests/test_tab_bridge.mjs` (16/16 pass).
4. **Thin App Composition & Cleanup (`extension/app/`, `extension/sidepanel.html`)**:
   - Created `extension/app/sidepanel-view.js`, `extension/app/sidepanel.js`, and
     `extension/app/promptscore.css`; simplified `extension/sidepanel.html` to a
     minimal module shell.
   - Deleted obsolete monolithic `extension/sidepanel.js` and `extension/sidepanel.css`,
     plus obsolete hardcoded-path browser scripts (`tests/test_extension_browser.js`,
     `tests/test_extension_live_sync.js`), replacing them with a dev-only
     `package.json` (`playwright` devDependency, not shipped in `extension/`) and
     hermetic `tests/test_extension_e2e.mjs`.
5. **Visual Parity Catch & Fix**:
   - Side-by-side baseline (`v0.1.0`) vs. `v0.2.0` Chromium screenshots under
     ignored `dist/reports/` caught `#app-root` lacking `height: 100%`, causing
     the panel footer to detach from the viewport bottom. Added `.ext-panel-mount`
     in `lib/ui-kit/styles/shell.css` and `sidepanel.html`, re-ran E2E, and
     confirmed footer alignment and layout parity across all 3 artifact tabs
     (with an intentional `line-height: 1.4` readability increase on
     `.ext-segment-lead-text` adding ~6 px to the Markup lead card).

Validation:
- `.venv/bin/pytest`: 25 passed; `.venv/bin/ruff check`: all checks passed;
  `.venv/bin/pyright --pythonpath .venv/bin/python`: 0 errors.
- `npm run test:parity` (`node tests/test_js_parity.js`): 100% exact score,
  band, word count, quality, and golden prompt parity across all 4 sample prompts.
- `npm run test:unit` (`node --test tests/test_assessment_model.mjs tests/test_tab_bridge.mjs`):
  31/31 passing across 11 suites.
- `npm run test:e2e` (`node tests/test_extension_e2e.mjs`): passed in real
  loaded-extension Chromium against hermetic ProseMirror chat server with zero
  console/page errors; visual comparison against `v0.1.0` baseline verified.
- Boundary checks: zero `chrome.`, `PromptScore`, `RUBRIC`, or `innerHTML`
  matches in `extension/lib/ui-kit/` and `mockups/ui-kit-demo/`; zero DOM/Chrome
  APIs in `extension/model/`; zero DOM rendering/domain imports in
  `extension/lib/bridge/`.

Residual risk:
- `node --test` prints a `MODULE_TYPELESS_PACKAGE_JSON` reparsing notice when
  importing `.js` ESM files under `extension/` because root `package.json` does
  not set `"type": "module"` (intentional so CommonJS `tests/test_js_parity.js`
  and UMD `extension/engine/*.js` keep working cleanly).

## 2026-12-25: Polymath skill stack update (0.45.0 to 0.50.2)

Re-ran the installer on branch `chore/polymath-skills-0.50.2`, keeping the
tool track, both IDE lanes, and every existing add-on. The dry run reported
no retired files and no locally modified installer-owned files, so no
`--reconcile` was needed.

Added skills:
- `maintain-audit-evidence` (add-on token `audit-evidence`): producer-side
  claim ledger for work heading to a gate. Chosen because this repo already
  carries `independent-audit` and `remediate-audit` and has parity and
  privacy claims (offline, minimal permissions, Python/JS grader parity)
  that a release review will need to check.
- `scratch-lifecycle`: now a default add-on on every repo-scope install. It
  appended the managed scratch block to `AGENTS.md`.

Refreshed skills: `cli-package-design` 2 to 3, `playwright-browser-qa` 4 to 5,
`independent-audit` 10 to 12, `remediate-audit` 7 to 9, `agent-cli-tools`
4 to 6, `agentic-debugging` 1 to 2, `project-web-search` 3 to 4.

Considered and left out: `playwright-interactive` (needs a persistent
JavaScript REPL that Claude Code does not have), `product-site` (no site in
this repo yet; add it when a store listing or privacy-policy page is
planned), and the Rust-specific add-ons. The catalog has no skill for
Chrome extension or Manifest V3 work itself.

Provenance: the lockfile records source commit `0d3c7cd`, the head of the
open source pull request that carries `agent-cli-tools` v6, not a commit on
the source repo's main branch. Re-run the installer after that pull request
merges to restamp the lockfile.

Validation: installer readiness OK for both lanes, with warnings only for
the new files not yet tracked by Git; memory audit zero failures;
`git diff --check` clean. Project test suites were not re-run because no
project code changed.

## 2026-10-05: Real-time tab sync & Claude ProseMirror bridge

Hardened the active tab communication bridge for real-world AI chat pages
(Claude.ai, ChatGPT):
- Resolved initial-load sync issue where tabs opened before extension loading
  did not execute content scripts. Added `host_permissions` in `manifest.json`,
  auto-injection across open tabs on install/reload in `background.js`, and
  dynamic `chrome.scripting.executeScript` fallback on first query/replace in
  `sidepanel.js`.
- Expanded composer detection to support Claude's ProseMirror DOM structure
  (`div[contenteditable="true"].ProseMirror`) and ChatGPT's `#prompt-textarea`.
- Implemented robust rich-text replacement: uses `document.execCommand('insertText')`
  with multi-line paragraph element fallback and synthetic `InputEvent` dispatch,
  notifying ProseMirror / React state machines.
- Added proactive live typing synchronization: content script listens to debounced
  `input` and `selectionchange` events, streaming `PROMPT_CHANGED` events to the
  side panel for real-time score updates as the user types.
- Fixed Golden Prompt insert generator in `extension/engine/grader.js`: rubric
  parsing was looking up `ins.dimension_id` instead of `ins.dimension`, causing
  all insert keys to be undefined and suppressing golden prompt enhancements.
  Corrected field mapping, updated `tests/test_js_parity.js` to assert exact
  string match with Python `improved_prompt()`, and confirmed 100% parity across
  all sample prompts (`thin-request.md`, `partial-task.md`, `disciplined-task.md`,
  `multi-part-unchecked.md`).
- Authored and verified `tests/test_extension_live_sync.js` in Chromium confirming
  end-to-end composer reading, golden prompt generation, and live DOM replacement.


## 2026-10-05: Chrome Manifest V3 side panel extension & JS grader port

Closed UX exploration on the Docked Side Panel and implemented the complete
first vertical slice of the Chrome Manifest V3 extension under `extension/`.

Key components delivered:
1. Deterministic Grader Port (`extension/engine/grader.js` & `rubric_data.js`):
   - Converted `prompt-templates/rubric.toml` into client-side JS.
   - Ported 8 rubric dimensions, length factor, vague word penalty, segment
     annotations, and superprompt rewriter with 100% mathematical parity.
   - Parity test (`tests/test_js_parity.js`) confirms identical scores, bands,
     weights, and words across all sample prompts (`thin-request.md`, `partial-task.md`,
     `disciplined-task.md`, `multi-part-unchecked.md`).
2. Manifest V3 Extension Package (`extension/`):
   - `manifest.json`: Uses `sidePanel` and `activeTab` permissions (minimal footprint).
   - `background.js`: Service worker registers `openPanelOnActionClick`.
   - `content_script.js`: Safely reads active prompt/selection and dispatches
     framework-compatible input events on replacement.
   - `sidepanel.html` & `sidepanel.css`: Isolated extension origin rendering the
     3 artifacts (Credit Score, Prompt Markup, Canonical Golden Prompt).
   - `sidepanel.js`: Handles live grading and active tab messaging.
3. Verification in Loaded-Extension Chromium:
   - Authored `tests/test_extension_browser.js` using Playwright with `--load-extension`.
   - Verified service worker initialization, extension ID generation, side panel
     rendering, and interactive score recalculation.


## 2026-10-05: PromptScore extension UX mockup & presentation models

Built an interactive browser prototype under `mockups/extension-ux/` to
explore and evaluate user experience architectures for the PromptScore Chrome
and Claude extension.

The prototype implements the three target artifacts grounded in the existing
structural rubric (`prompt-templates/rubric.toml` and `src/promptscore`):
1. Bold Credit Score: 300–850 FICO-style scale with radial gauge, 4-tier
   bands (Developing, Usable, Capable, Disciplined), "Why this score" rationale,
   "How to raise it" points-bearing tips, and expandable 8-dimension rubric.
2. Prompt Markup & Annotation: Segmented breakdown of the draft prompt
   with colored tags (Preserve/Refine), rationale, and structural edits.
3. Canonical Golden Prompt: Idealized prompt retaining user's intent with
   observable finish lines and verification checks, with one-click clipboard
   copy and direct insertion into Claude's prompt composer.

Explored three UX presentation paradigms:
- Mode 1: Docked Side Panel (Chrome Side Panel API / Slide-out drawer).
- Mode 2: In-Situ Floating HUD (Contextual flyout above composer).
- Mode 3: Split Workbench (Side-by-side comparison modal with score gain indicator).

Validation: Hermetic static delivery on local HTTP server, verified interactive
state transitions and screenshot captures with Playwright across three prompt
presets (`partial-task.md` 567 Usable, `thin-request.md` 331 Developing, and
`disciplined-task.md` 816 Disciplined).


## 2026-10-05: Search skill additions

Preserved the existing tool track and add-ons; added `web-search` and
`retrieve-evidence` through the installer for both IDE lanes. The lockfile
records project-web-search v3 and retrieve-source-evidence v3. README now routes
research and retrieval tasks to their contracts, including Brave MCP/API notes.

Capability check in the installing session: Brave web search returned live
results for an official Chrome documentation query (one call, no rate limit).
A non-interactive zsh probe saw BRAVE_API_KEY present without printing its value.
This proves tool access in this session and key visibility for that shell; it
does not establish future session access or successful direct API authentication.
No credentials or machine-local MCP configuration were copied into this repo.

Validation: installer readiness OK; installed classifier self-test passed;
lockfile-owned files match their SHA-256 hashes; git diff --check clean.
Readiness retains warnings for untracked onboarding files.

## 2026-10-05: Fresh repository onboarding

Installed the Polymath tool track into both Codex and Claude discovery lanes.
Composition and source versions are recorded in `polymath-install.toml`.
Selected prompt skills: superprompt and frontier-prompt-uplift. Supporting skills
cover Python bootstrap/style/testing, browser QA, frontend bootstrap, independent
audits/remediation, agentic debugging, CLI tools, and durable repo memory.

Bootstrapped a uv-managed Python 3.12 developer package from installed templates,
with committed-ready lockfile, strict pyright, ruff, pytest, no-network fixtures,
isolated HOME/XDG, and CLI diagnostics. Python is developer tooling, not the
Chrome extension runtime. No credentials or live model calls are configured.

Validation: uv sync; ruff check; ruff format --check; pyright (zero errors);
pytest (five passed); JSON doctor; Python quality and matrix scripts (pass,
advisory); memory audit (zero failures); installer readiness (OK); diff whitespace
check. QA reports live under ignored `dist/reports/`. Golden and bench lanes are
empty; optional pip-audit is disabled. Files are not yet staged or committed, so
readiness reports checkout-local tracking warnings. No extension browser tests
have run because the extension has not been implemented.

Next decisions: product workflow, scoring acceptance criteria, Manifest V3
architecture, minimal permissions, provider/backend boundary, then a browser
harness that loads the real extension. Prompt comparison records begin under
`prompts/README.md`; offline checks do not prove prompt/model quality.

## 2026-10-05: Offline structural grader prototype

Added `scripts/score_prompt.py`. It reads one UTF-8 prompt file, scores it
from `prompt-templates/rubric.toml` on a 300-850 scale, and writes
`score.md`, `markup.md`, and `ideal.md` under
`reports/<YYYYMMDD-HHMMSS>_<stem>/`. Generated report directories are
gitignored. `reports/README.md` stays tracked.

The rubric is the operational form of `prompt-templates/characteristics.md`,
taken from the superprompt shape of a prompt: named outcome, observable
finish line, boundaries, output shape, named inputs, a reported check,
stop conditions only for hard-to-undo work, and per-step checks only when
the prompt numbers two or more deliverables. Keyword frequency does not
raise the score. A numbered list marker is not treated as concrete evidence.
The rewriter keeps the author's words and appends at most four missing
sections. A destructive request may add a stop line past that cap. A prompt
already past the rewrite threshold is copied through unchanged.

Assumption: this is a deterministic text grade, not a model judge. If that
is the wrong product, the script and `prompt-templates/` can be replaced
without touching the extension, which is still unbuilt. Logic lives in
`src/promptscore/` so pytest and pyright can see it; the script is the entry.

Verified this session: ruff check, ruff format, pyright (zero errors),
pytest (25 passed). Sample scores from that run: `thin-request.md` 331
Developing, `partial-task.md` 567 Usable, `disciplined-task.md` 816
Disciplined, `multi-part-unchecked.md` 337 Developing. `disciplined-task.md`
was not rewritten. Residual risk: a backtick or the word pytest near a
finish-line label still grants full credit for that row, and the ideal
text stays generic when the source prompt is generic.

## 2026-12-26 — Independent audit of dev extension reuse

The [v0.2.0 audit](audits/2026-12-26-dev-extension-reuse-audit.md) recommends
holding merge at `df3e8f3`. In an isolated clone, `npm run test:all`, pytest,
Ruff and Pyright passed. Additional Chromium checks reproduced wrong-tab
and wrong-field writes, sample text on an empty read, visible removed actions
and ineffective brand overrides. The report includes reproduction steps and
recheck criteria. No implementation changes were made.

## 2026-12-26 — Audit remediation of dev extension v0.2.0 (`AUD-001`–`AUD-011`)

Processed [2026-12-26-dev-extension-reuse-audit.md](audits/2026-12-26-dev-extension-reuse-audit.md)
under the `remediate-audit` contract. Re-verified all 11 findings on pinned
commit `df3e8f3` before editing, obtained owner authorization to resolve all 11
findings while deferring optional `createPanelShell` extraction, and recorded
per-finding dispositions, gate-reopen results, and calibration in
[2026-12-26-dev-extension-reuse-remediation.md](audits/2026-12-26-dev-extension-reuse-remediation.md).
