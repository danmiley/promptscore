---
artifact: audit-remediation-record
format: remediate-audit/v1
consumes: 2026-12-26-dev-extension-reuse-audit.md
subject-state-at-remediation: "dev @ df3e8f3eba04fdf215db9e617a61aba43f181d81 + uncommitted remediation working tree (uncommitted per owner instruction)"
remediator: "Antigravity (same implementer as v0.2.0 refactor; independent of auditor Codex)"
date: 2026-12-26
gate-reopen: passed
---

# Remediation Record: dev extension v0.2.0 UX reuse and merge readiness

## Authority

Authorized by the repository owner (user) after Step 2 re-verification:
- **Fix now**: All 11 audit findings — all 5 P1 blockers (`AUD-001`–`AUD-005`) and all 6 P2/P3 advisories (`AUD-006`–`AUD-011`).
- **Deferred (by owner)**: Optional systemic `createPanelShell` extraction and two-pane reading-assistant fixture (deferred until a real second extension consumes the kit).
- **Accepted as residuals**: None.
- **Disputed / withdrawn**: None.
- **Git posture**: Leave changes uncommitted on `dev` for owner review before committing or opening the merge gate.

## Dispositions

| ID | Re-verified? | Finding disposition | Prescription outcome | Detail |
|---|---|---|---|---|
| AUD-001 | reproduced | resolved | implemented as prescribed | Reproduced on `df3e8f3` both in Chromium (Tab B broadcast overwrote Tab A) and Node (`GET_PROMPT 1 -> REPLACE_PROMPT 1 -> GET_PROMPT 2 -> inject 2 -> REPLACE_PROMPT 2`). Added fail-closed `resolveTargetTab()` (`AMBIGUOUS_TARGET`), `{ tabId, generation }` binding, `querySeq` stale-read rejection, sender-tab filtering on `PROMPT_CHANGED`, and generation-checked write retry abort in `extension/lib/bridge/protocol.js`, `tab-bridge.js`, and `extension/app/sidepanel.js`. Covered in `tests/test_tab_bridge.mjs` and `tests/test_extension_e2e.mjs`. |
| AUD-002 | reproduced | resolved | implemented as prescribed | Reproduced on `df3e8f3` at 360×640 (`<input type="search">` received 408 chars while `#prompt-textarea` kept `real draft`). Added shared `isEligibleComposer()` predicate in `extension/content_script.js` refusing all `<input>`, search-like, hidden, disabled, read-only, and ambiguous fields; prioritized recognized chat composers; re-validated target immediately before replacement; disabled Apply CTA when `hasComposer` is false. Covered in `tests/test_extension_e2e.mjs`. |
| AUD-003 | reproduced | resolved | implemented as prescribed | Reproduced on `df3e8f3` (fresh empty `#prompt-textarea` showed checkout sample / 567; clearing populated composer + Refresh kept `Draft for testing`). Removed automatic sample seeding from `extension/app/sidepanel.js`; distinguished `EMPTY_COMPOSER` vs `NO_COMPOSER`; enabled live empty clear emission in `extension/content_script.js`; added documented `draftOrigin` (`empty`/`host`/`local-edit`) policy preserving intentional local edits across passive focus while clearing stale host text on confirmed empty reads or tab switches. Covered in `tests/test_tab_bridge.mjs` and `tests/test_extension_e2e.mjs`. |
| AUD-004 | reproduced | resolved | implemented as prescribed | Reproduced on `df3e8f3` at 450×640 (`ext-code-copy-btn` 25 px, `ext-code-footer` 35 px, `ext-segment-footer` 20 px still rendered boxes while `[hidden]`). Added scoped `.ext-* [hidden] { display: none !important; }` rule in `extension/lib/ui-kit/styles/components.css` and `primaryAction.disabled` support in `code-preview-box.js`. Verified 0 visible boxes for removed controls and clean restoration at 360×640 and 450×640 in `tests/test_extension_e2e.mjs`. |
| AUD-005 | reproduced | resolved | implemented as prescribed | Reproduced on `df3e8f3` (`html` `--ext-accent: #0ea5e9`, `body`/`.ext-panel`: `#6366f1`). Scoped `.ext-theme-dark` in `extension/lib/ui-kit/styles/tokens.css` to `.ext-theme-light .ext-theme-dark` (keeping `:root` as default dark root), stopped `.ext-theme-light` from shadowing `:root` brand accent tokens, removed redundant `class="ext-theme-dark"` from `extension/sidepanel.html`, documented both dark/light override patterns and the `shell.css` document-reset caveat in `extension/lib/ui-kit/README.md` and `docs/EXTENSION_ARCHITECTURE.md`. Verified in both dark and light themes at 360×640 and 450×640 in `tests/test_extension_e2e.mjs`. |
| AUD-006 | reproduced | resolved | equivalent-or-smaller fix | Reproduced on `df3e8f3` at 360×640 (`scrollTop: 130`, `paneTopMinusScrollerTop: -114`, `activeElementTag: 'BODY'`). Added `navigateTo(tabId)` and hidden-pane focus recovery in `extension/lib/ui-kit/components/tab-bar.js`, wired into both `extension/app/sidepanel-view.js` and `mockups/ui-kit-demo/demo.js`; optional systemic `createPanelShell` deferred by owner. Verified `scrollTop === 0`, `paneTopDelta >= 0`, and focus on `#tab-btn-golden` at 360×640 in `tests/test_extension_e2e.mjs`. |
| AUD-007 | reproduced | resolved | implemented as prescribed | Reproduced on `df3e8f3` (`extension/app/sidepanel.js:99` branched on `'No Chat Tab'`; `tab-bridge.js` returned Golden Prompt copy). Replaced UI strings in `tab-bridge.js` with frozen `BRIDGE_REASONS` codes in `protocol.js`; moved all status-pill labels and toast formatting into `extension/app/sidepanel.js`; updated `tests/test_tab_bridge.mjs` to assert structured reasons only. |
| AUD-008 | reproduced | resolved | implemented as prescribed | Reproduced on `df3e8f3` (rejected `navigator.clipboard.writeText` displayed `'📋 Copied!'`). Updated `extension/app/sidepanel.js` and `mockups/ui-kit-demo/demo.js` to report explicit manual-copy failure toasts on missing or rejected clipboard APIs, and set `user-select: text` on `.ext-code-pre`. Verified both success argument capture and rejection handling in `tests/test_extension_e2e.mjs`. |
| AUD-009 | reproduced | resolved | implemented as prescribed | Reproduced by code inspection and fixed in `tests/test_extension_e2e.mjs`: asserts initial auto-sync before Refresh, verifies live `PROMPT_CHANGED` sync without calling `panel.bringToFront()`, captures exact `navigator.clipboard.writeText` argument plus independent rejection test, and notes local contenteditable fixture scope. Verified negative control in scratch (`if (false) emit(...)` in `content_script.js`) exited with `NEGCTRL_EXIT=1` on line 307 (`Timed out waiting for text matching /331/`). |
| AUD-010 | reproduced | resolved | implemented as prescribed | Reproduced on `df3e8f3` (`createToast` lacks `update`; all 11 factories destroy cleanly with 0 leftover children). Documented `{ el, destroy() }` as the universal contract, 10 updatable widgets (`update`), and `createToast` as an imperative notification controller (`show`, `hide`) in `extension/lib/ui-kit/README.md` and `docs/EXTENSION_ARCHITECTURE.md`; verified in `tests/test_extension_e2e.mjs`. |
| AUD-011 | reproduced | resolved | implemented as prescribed | Confirmed `line-height: 1.4` delta in `components.css`, `0.005` quality tolerance and trimmed/count-only checks in `tests/test_js_parity.js`, and header mismatch in `scripts/export_rubric_json.py`. Corrected `docs/ENGINEERING_LOG.md` visual parity wording, strengthened `tests/test_js_parity.js` to assert `quality` diff `< 1e-9` (observed `0.00e+0`), untrimmed exact `ideal`, and exact JSON equality on `annotate_segments`, aligned `scripts/export_rubric_json.py` header (verified zero diff on re-export), and added developer prerequisites to `extension/README.md`. |
| newly discovered | n/a | resolved | equivalent-or-smaller fix | Updating `scripts/export_rubric_json.py:16` for AUD-011 triggered Ruff `E501` (`89 > 88` chars). Wrapped the header literal across two lines; `.venv/bin/ruff check` returned `All checks passed!`. |

## Deviations from prescriptions

- **AUD-006 (optional systemic scope)**: Implemented the shared `tabBar.navigateTo(tabId)` navigation/focus/scroll operation prescribed in AUD-006 across both PromptScore and PR Lens, while deferring the optional `createPanelShell` wrapper and two-pane reading-assistant fixture per explicit owner authorization.
- **AUD-001 (single-tab test ergonomics)**: `resolveTargetTab()` fails closed (`AMBIGUOUS_TARGET`) whenever 2+ non-active targetable tabs compete while an extension tab is active, accepts explicit `?targetTabId=<id>` or remembered focus target, and allows unambiguous resolution when exactly 1 non-extension tab exists in the window so single-tab Chromium extension tests continue to auto-sync without extra query parameters while multi-tab ambiguity always fails closed.

## Gate-Reopen Checks

All named gate-reopen checks from `docs/audits/2026-12-26-dev-extension-reuse-audit.md` were executed after the final edit:

| Check | Command | Verbatim Outcome |
|---|---|---|
| Python unit & CLI contract tests | `.venv/bin/pytest -q` | `......................... [100%]` (25 passed, exit 0) |
| Python lint | `.venv/bin/ruff check` | `All checks passed!` (exit 0) |
| Python strict typecheck | `.venv/bin/pyright --pythonpath .venv/bin/python` | `0 errors, 0 warnings, 0 informations` (exit 0) |
| Python ↔ JS grader parity | `npm run test:parity` | `SUCCESS: All sample prompts achieved exact parity (score, band, words, quality<1e-9, ideal, segments) with Python engine!` (diff `0.00e+0` on all 4 samples, exit 0) |
| JS pure model & bridge unit tests | `npm run test:unit` | `tests 29 / suites 11 / pass 29 / fail 0` (exit 0) |
| Loaded-extension Chromium & UI-kit E2E | `npm run test:e2e` | `[E2E] SUCCESS: All extension & UI-kit regression checks passed with zero console/page errors!` (all 14 scenarios including AUD-001..010 regressions, exit 0) |
| AUD-009 negative control (in scratch) | Suppressed `PROMPT_CHANGED` emission in scratch copy | `[E2E] FAILED: Error: Timed out waiting for text matching /331/ (last: "")` (`NEGCTRL_EXIT=1`) |
| Repo memory audit | `bash scripts/polymath/repo-memory/memory_audit.sh .` | `memory-audit: 1 lesson(s), 0 failure(s), 0 warning(s)` (exit 0) |
| Whitespace / conflict diff check | `git diff --check acbd8a8` | Clean (no output, exit 0) |
| Kit / demo boundary scan | `! rg -n -i 'chrome\.|PromptScore|RUBRIC|innerHTML' extension/lib/ui-kit/ mockups/ui-kit-demo/` | `BOUNDARY_CLEAN` (0 matches, exit 0) |

**Gate status**: Every named gate-reopen check is green on the remediated working tree (currently uncommitted on `dev` per owner instruction). Committing the remediated revision on `dev` and opening the merge gate to `main` remain the owner's decision.

## Scratch

- **Leftovers at start**: `bash scripts/polymath/scratch-lifecycle/scratch.sh leftovers /Users/dan/src/codex-projects/promptscore` → `no leftover scratch for promptscore`.
- **Lease**: `20261226-remediate-0c790b` on fallback system temp volume (`/System/Volumes/Data`, 686.6 GB free; default repo-volume scratch root was unwritable).
- **Close-out**:
  - `released checkout negctrl (5 MB)` / `scratch released: 5 MB (1 path(s))`
  - `copied evidence probes -> /Users/dan/src/codex-projects/promptscore/dist/reports/remediation-2026-12-26-probes/20261226-remediate-0c790b/probes`
  - `scratch released: 16 KB (1 path(s))`

## Calibration

- **Claim reproduction rate**: `11/11` (100% — every P1, P2, and P3 finding reproduced exactly as described, including exact pixel measurements, trace sequences, character counts, and computed CSS values).
- **Withdrawn findings**: `0` (none).
- **Changed since audit**: `0` (none).
- **Missed issues**: `none` (no additional in-scope defects found on the audited `df3e8f3` surfaces).
- **Severity/disposition agreement**: Full agreement on all 5 P1 blockers (`AUD-001`–`AUD-005`), all 5 P2 advisories (`AUD-006`–`AUD-010`), the P3 evidence finding (`AUD-011`), and the `hold` gate call.
- **Recommendation implementability**: `4/4` fix-order groups executed top-to-bottom cleanly with zero rework; one minor refinement on `AUD-001` (`resolveTargetTab` unambiguously permits a single non-extension tab while failing closed on 2+ competing tabs) and owner-deferred optional `createPanelShell` in `AUD-006`.
- **Prescription efficiency**: `10 implemented as prescribed` (`AUD-001`, `AUD-002`, `AUD-003`, `AUD-004`, `AUD-005`, `AUD-007`, `AUD-008`, `AUD-009`, `AUD-010`, `AUD-011`), `1 equivalent-or-smaller fix` (`AUD-006`: shared `tabBar.navigateTo()` without optional `createPanelShell`), `0 infeasible`, `0 withdrawn`, `0 un-remediated`.
- **Yield**: `5` blockers resolved, `6` material non-blockers resolved, `0` withdrawn findings, `0` optional systemic refactors adopted (`createPanelShell` deferred by owner).
- **Second-order breakage: predicted vs. actual**: Predicted by audit — updating `tests/test_tab_bridge.mjs` fallback/sender-less/copy assertions and `extension/README.md` prerequisites (both occurred cleanly as predicted). Unpredicted minor breakage — `scripts/export_rubric_json.py` header alignment exceeded Ruff's 88-char line length (`E501`), caught and fixed immediately.
- **Probes promoted to standing checks**: Promoted into `tests/test_tab_bridge.mjs` (delayed write retry trace, reversed read staleness, ambiguous multi-tab fail-closed, foreign/sender-less broadcast filtering) and `tests/test_extension_e2e.mjs` (auto-sync before Refresh, background live typing without focus, clipboard exact write & rejection, two-tab isolation, search-sibling & no-composer refusal, fresh empty composer & refresh-clear, CTA scroll/focus at 360×640, and second-consumer UI-kit `[hidden]`, dark/light `:root` brand overrides, footer edge, and lifecycle check at 360×640 & 450×640), plus exact `annotate_segments` and `quality < 1e-9` parity in `tests/test_js_parity.js`.
- **One qualitative lesson**: Passing positive E2E and demo tests do not prove consumer-reusability or safety under adverse states — pairing every positive flow with a negative control (disabled event, rejected API, competing tab, unrelated focused input, hidden optional control, and rebranded theme override) catches an entire class of silent regressions before handoff.
- **Headline score**: `9/10` (every claim reproduced verbatim, zero withdrawn findings, zero in-scope misses, and the 4-group fix order executed cleanly top-to-bottom).
