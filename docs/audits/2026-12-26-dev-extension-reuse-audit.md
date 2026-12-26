---
artifact: independent-audit-report
format: independent-audit/v1
subject: "dev extension v0.2.0 UX reuse and merge readiness"
subject-basis: committed
subject-state: "dev @ df3e8f3eba04fdf215db9e617a61aba43f181d81, initially clean"
comparison-base: "main @ acbd8a8a0dd8fec11c1cc414447348398aafbaff (parent and merge base)"
auditor: "Codex, fresh review session, implementer identity unverified"
date: 2026-12-26
standards: "AGENTS.md, independent-audit v12, requested cross-extension reuse, v0.2.0 design §§1–5, published kit and bridge contracts"
mode: focused
gate: hold
blocking: [AUD-001, AUD-002, AUD-003, AUD-004, AUD-005]
---

# Can another extension reuse PromptScore’s side panel?

## Executive assessment

**Hold the merge and shared-kit handoff.** I reproduced a rewrite of tab B’s draft landing in tab A, and a separate write to a search box while the real draft stayed untouched (AUD-001, AUD-002). A fresh empty composer now shows an invented 567-point example (AUD-003). In a separate MV3 consumer, removed actions remained visible and the documented brand override had no effect on the panel (AUD-004, AUD-005).

**Keep the extraction.** All 11 widget factories loaded from a copy of the kit alone. The PR Lens demo used a different score range, switched themes and navigated across panes. The next useful extraction is the repeated workflow for moving from an overview through annotations to a preview. Keep scoring, copy, targeting and write permissions with each product. A second extension should be able to omit a step or offer a read-only preview without editing the kit.

## Scope, standard, and coverage

I interpreted the decision as readiness to merge the refactor and recommend it to another extension, consistent with `docs/DEVELOPMENT_PLAN.md:9–12`. This is a recommendation only. No merge, release or remediation was requested.

The rolling window uses Git committer dates from **2026-12-25 18:57:12 through 2026-12-26 18:57:12 UTC**. Reproduce with `git log dev --since-as-filter=2026-12-25T18:57:12Z --until=2026-12-26T18:57:12Z --format='%h %cI %s'` and `git merge-base main dev`.

| Reachable commit | UTC | Treatment |
|---|---|---|
| `90c4366` | Dec 26 07:36:17 | Shared Polymath 0.50.2 update. Checked scope, installed contracts and 349 file hashes. No extension changes. |
| `acbd8a8` | Dec 26 07:48:20 | Shared merge on local `main`. Tree identical to `90c4366`. Used as the v0.1.0 control. |
| `df3e8f3` | Dec 26 18:53:54 | Only commit unique to local `dev`. Reviewed the 44-file delta, including app, kit, bridge, model, demo, tests and documentation. |

All line references use `df3e8f3` unless marked **base**. The [design](../designs/v0.2.0-modular-architecture.md) §§1–2, 4–5 governs separation, no-build loading and regression checks. The [kit README](../../extension/lib/ui-kit/README.md) and [architecture guide](../EXTENSION_ARCHITECTURE.md) define what another consumer can rely on. The engineering log and memory were leads to verify. The older unbuilt-extension scaffold is historical. No dedicated `refactoring-governance` skill was installed in either lane. I used the independent branch audit, repo memory, scratch, CLI and browser QA contracts.

I inventoried the whole delta and sampled behavior by risk, especially optional UI, alternate branding, navigation, empty input, failed operations and competing tabs. Inherited behavior is labeled separately. I count it as blocking only where a rewritten surface can overwrite unrelated user data. No independent certification of the shared skill packages, provider integrations or general release security is implied.

## Findings register

| ID | Kind | Severity | Confidence | Relationship | Disposition | Surface | Finding | Evidence entrypoint | Owner |
|---|---|---|---|---|---|---|---|---|---|
| AUD-001 | Defect | P1 | Confirmed | Retained | Block | Bridge | Read and write can target different tabs | Two-tab and retry probes below | Bridge |
| AUD-002 | Defect | P1 | Confirmed | Retained | Block | Composer | An unrelated focused field receives the write | Search fixture below | Page adapter |
| AUD-003 | Defect | P1 | Confirmed | Introduced | Block | Input | Empty direct read displays a sample | Base vs dev below | App |
| AUD-004 | Defect | P1 | Confirmed | Introduced | Block | Widgets | Hidden controls still render | Preview probe below | Kit CSS |
| AUD-005 | Defect | P1 | Confirmed | Introduced | Block | Branding | Quick start masks brand tokens | Computed styles below | Kit docs and CSS |
| AUD-006 | Gap | P2 | Confirmed | Exposed | Advisory | Workflow | Consumers duplicate pane assembly and lose focus | CTA protocol below | Kit and app |
| AUD-007 | Inconsistency | P2 | Confirmed | Introduced | Advisory | Bridge API | Status text doubles as control flow | App line 99 | Bridge and app |
| AUD-008 | Defect | P2 | Confirmed | Retained | Advisory | Copy | Rejected writes report success | Clipboard stub below | App and demo |
| AUD-009 | Gap | P2 | Confirmed | Introduced | Advisory | E2E | Test passes with two features disabled | Negative control below | Browser tests |
| AUD-010 | Inconsistency | P2 | Confirmed | Introduced | Advisory | Kit API | Toast breaks the universal update contract | Factory loop below | Kit docs |
| AUD-011 | Inconsistency | P3 | Confirmed | Introduced | Advisory | Evidence | Pixel and exact parity claims exceed checks | Geometry and parity probes below | Docs and tests |

P1 blocks the stated decision, P2 warrants a scheduled fix or explicit trade-off, and P3 is advisory. The five blockers cover three user-facing problems and two broken adoption paths. Workflow abstraction itself is optional.

## Gate-blocking findings

### AUD-001 · Bind every read, broadcast and write to the same target

`extension/lib/bridge/tab-bridge.js:198–226,303–329,350–363` stores one mutable `activeTabId`, reuses it after awaits and discards the message sender. `extension/app/sidepanel.js:52–78,87–112` accepts the resulting text and applies it through the current bridge. `lib/bridge/protocol.js:64–77` also falls back to the first visible non-extension URL. Base `extension/sidepanel.js:229–240,291–301,354–375` already had this risk.

**Browser reproduction.** Use the loaded-extension setup in `tests/test_extension_e2e.mjs:99–131` with two loopback pages A and B, each containing a textarea. Keep the extension page in front, refresh and verify A is displayed. Set B’s textarea to a distinct draft and dispatch a bubbling input event without activating B. Wait for live sync, then choose Golden Prompt and Insert. **Observed** A contained B’s draft after insertion and B was unchanged. **Expected** the unrelated broadcast leaves the preview and destination alone. This demonstrates a wrong-draft overwrite in the test topology. It does not estimate frequency in the native panel.

**Independent retry reproduction.** With the injected Chrome API, defer the first write callback, complete a query for tab 2, then release tab 1’s callback with no response. Observed the following trace and `ok: true`.

```text
GET_PROMPT 1 → REPLACE_PROMPT 1 → GET_PROMPT 2 → inject 2 → REPLACE_PROMPT 2
```

A retry must never redirect the original payload. Capture the tab and a request generation before awaiting, ignore obsolete responses and foreign senders, and invalidate pending writes when the target changes. Bind Apply to the reviewed draft’s target. Fail closed when the active page is ambiguous. Preserve testability by supplying the fixture target explicitly in tests. Update the fallback and sender-less fixtures at `tests/test_tab_bridge.mjs:131–141,440–475`. Require zero writes to a new tab on delayed failure and zero stale renders on reversed read completion.

### AUD-002 · Require a real composer before enabling replacement

`extension/content_script.js:55–80,98–109,193–205` prioritizes any focused input over known composer selectors. Base `extension/content_script.js:40–59,88–94` did too. A reusable write adapter must be able to decline a target.

At 360×640, serve `<input type="search"><textarea id="prompt-textarea">real draft</textarea>` on the local fixture. Focus the search input, set it to `find apples`, refresh the panel and insert Golden. On both revisions the search field ended up with **408 characters**, the textarea still contained `real draft`, and the panel reported success. A user can lose unrelated work.

Use the same positive composer eligibility check for reading, observing and writing. Prefer the host’s recognized editable composer. Refuse unrelated, disabled, read-only or ambiguous fields and recheck the target immediately before insertion. Test a real textarea, a contenteditable fixture, the search sibling and a page with no eligible composer. Success requires the intended draft to change and every unrelated field to remain untouched.

### AUD-003 · Distinguish an empty draft from an example

Base `extension/sidepanel.js:252–266,278–286` seeded a sample only on the injection retry path. On dev, `extension/lib/bridge/tab-bridge.js:229–240,270–282` and `extension/app/sidepanel.js:16–20,105–117` also seed it after an ordinary empty response.

Open a fresh panel against an already loaded, empty `#prompt-textarea`. Wait for Connected. Base displayed **blank / 300**. Dev showed the checkout-test example **/ 567**, ready for rewriting. In a second test, clearing a previously populated composer and pressing Refresh left `Draft for testing` on both revisions. The observer suppresses empty snapshots at `extension/content_script.js:179–190`.

Keep examples behind an explicit demo action. Distinguish empty composer, absent composer and locally edited draft. Clear stale host content on a confirmed empty read, preserve intentional local edits under a documented policy, and disable insertion for a missing target. Cover initial direct read, retry, clearing and switching to a blank tab. Never present example or previous-tab text as the connected draft.

### AUD-004 · Make removal of optional controls observable

`extension/lib/ui-kit/components/code-preview-box.js:127–152` and `annotated-segment-list.js:146–150` set `hidden`. Author styles in `styles/components.css:733–736,829–844,867–873` set flex display on the same elements. A consumer offering a read-only preview can end up showing a stale action.

Run this in a module on the README page with all three stylesheets loaded.

```js
import { createCodePreviewBox, createAnnotatedSegmentList } from './lib/ui-kit/index.js'
const host = document.querySelector('.ext-panel-scroll')
const box = createCodePreviewBox(host, { primaryAction: { label: 'Commit' } })
box.update({ primaryAction: null, copyLabel: '' })
createAnnotatedSegmentList(host, { segments: [] })
console.table([...host.querySelectorAll('[hidden]')]
  .filter(node => node.getClientRects().length)
  .map(node => [node.className, node.offsetHeight, node.textContent]))
```

At 450×640 the hidden footer still showed **Commit** (35 px), the copy icon occupied 25 px and the blank segment footer 20 px. The cleared action’s handler checks current state, so the observed defect is a misleading control. The default status pill and empty scale also occupied space. Give kit-owned hidden nodes a scoped `display: none` rule that wins over component display styles. Check initial omission, removal and restoration, including keyboard reachability. Avoid changing unrelated host elements.

### AUD-005 · Make the documented rebrand work as copied

Copy only `extension/lib/ui-kit/` into a minimal MV3 extension. Use README lines 19–23, 29–32, 36–81 and 93–101 as the page, script and theme. Read `getComputedStyle(node).getPropertyValue('--ext-accent')` on the HTML root, body and panel.

| Width × height | HTML root | Body | Panel | Score and footer bottom |
|---|---|---|---|---|
| 360×640 | `#0ea5e9` | `#6366f1` | `#6366f1` | 84, 640 px |
| 450×640 | `#0ea5e9` | `#6366f1` | `#6366f1` | 84, 640 px |

The later root override is inherited only until `.ext-theme-dark` redeclares the token on the body (`styles/tokens.css:8–9,42,107,140`). PromptScore uses the same pattern in `extension/sidepanel.html:7–13` and `extension/app/promptscore.css:7–11`, with identical defaults concealing the problem. Simple token rebranding is a stated adoption goal.

Put brand overrides on the element carrying the theme, or omit the redundant dark class for the default example. Show the light-theme override too. Verify a distinct accent, gradient and tier stroke on actual components after both theme changes. Document that `styles/shell.css:6–27` resets the whole document and disables body scrolling. Make this reset opt-in if embedding individual widgets into an existing popup.

## Non-blocking findings

### AUD-006 · Give the shared workflow a small home

Compare `extension/app/sidepanel-view.js:41–84,131–176,184–195,221–234` with `mockups/ui-kit-demo/demo.js:239–378`. Both construct the shell, source bar, navigation, shared scroller, next-step button, preview, toast and almost identical update sequence. A second consumer has to rediscover how those pieces interact. The demo proves that another data model can drive the widgets. It repeats the same three-step structure.

**Observable cost.** Paste three copies of `sample-prompts/partial-task.md` separated by blank lines. In Markup, scroll to the bottom and activate View Recommended Golden Prompt. After two animation frames, compare the top of `#pane-golden` to `#panel-content-scroll` and inspect `document.activeElement`. On both revisions the preview started **114 px above** the visible scroll area at 360×640 and **102 px above** at 450×640. Focus fell to `BODY`. At 420×820 the preview fit, hiding the scroll problem. The tab bar manages visibility and arrow-key focus, while programmatic navigation leaves the originating button in a hidden pane (`components/tab-bar.js:76–104,115–134,220–222`).

Start with one shared navigation operation that reveals the destination heading and moves focus to its tab or heading after a forward action. Define back-navigation scroll restoration separately. Check Tab, Enter, arrows and a long preview at short height. Preserve the current arrow-key behavior.

### AUD-007 · Keep presentation strings out of bridge decisions

`extension/lib/bridge/tab-bridge.js:169–196,303–337` returns product-specific Golden Prompt messages. `extension/app/sidepanel.js:98–102` branches on the English string `No Chat Tab`. Changing that label can skip evaluation. Tests at `tests/test_tab_bridge.mjs:328–360,391` lock the copy into the bridge. This is a semantic dependency despite clean imports.

Return stable reasons such as `no_target`, `empty_composer`, `replaced` and `local_only`, with source and target metadata. Format labels in the app. Keep the existing prompt message protocol in a named chat adapter until another host needs different messages. Changing all display strings should leave behavior unchanged.

### AUD-008 · Report clipboard failure honestly

Stub `navigator.clipboard.writeText` to reject in the panel before clicking Copy Golden. Both revisions displayed `📋 Copied!` (base `extension/sidepanel.js:335–341`, dev `extension/app/sidepanel.js:44–50`). PR Lens also shows success unconditionally at `mockups/ui-kit-demo/demo.js:332–338`. Handle missing and rejected APIs with a manual-copy instruction and keep the preview selectable. Confirm successful writes receive exactly the current preview text.

### AUD-009 · Make the end-to-end checks discriminate failures

I ran a negative control in a disposable copy. Suppress the emission branch at `extension/content_script.js:183` and insert the following after `panel.goto` in `tests/test_extension_e2e.mjs:130`. Run `node tests/test_extension_e2e.mjs`.

```js
await panel.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
  value: { writeText: () => Promise.reject(Error('denied')) }
}))
```

The modified copy still printed **SUCCESS: All extension UX & feature checks passed with zero console/page errors!** The test clicks Refresh before checking initial sync, matches either copy toast with `/copied/i`, then brings the panel to the front before checking live typing (lines 139–146, 189–190, 200–214). Focus independently triggers a read. In the unmodified build I separately observed automatic loading and a background edit reaching Live Synced without changing focus.

Assert initial loading before Refresh. Keep focus fixed while dispatching the edit and wait for the new value before returning to the panel. Record the clipboard argument and independently reject the write. Disabling either capability should then fail its corresponding positive test. The fixture at line 48 is a contenteditable div with a ProseMirror class. Its DOM changing proves nothing about a provider’s internal editor state.

### AUD-010 · Document the actual lifecycle

`extension/lib/ui-kit/README.md:116–130` and `docs/EXTENSION_ARCHITECTURE.md:65–72` promise a universal `update`. Loop over the 11 factories exported by `index.js`, excluding the SVG helper, and call each with a fresh container and `{}`. Only `createToast` lacks `update` (`components/toast.js:63–71`). All 11 destroyed cleanly with zero children left in the test host. Document `el` and `destroy` as common, with separate updatable widgets and imperative notifications. Avoid adding a meaningless no-op method.

### AUD-011 · State exactly what matched

The pixel claim in `docs/ENGINEERING_LOG.md:51–56` exceeds the evidence. At 420×820 with the partial fixture, Markup lead text measured 26 px on base and 32.1875 px on dev. The next-step button moved from y=664.80 to 670.98. Compare base `extension/sidepanel.css:580` with `extension/lib/ui-kit/styles/components.css:648–652` (`line-height: 1.4`). Footer placement passed. The extra leading is defensible. Record intentional differences and compare stable geometry after transitions settle.

Likewise, `docs/EXTENSION_ARCHITECTURE.md:103` claims exact quality parity. `tests/test_js_parity.js:53–60` allows a quality difference below 0.005, trims rewritten text and counts JS annotations without comparing their content. Report those tolerances or strengthen the checks. Running the documented exporter in the clone also changed only line 1 of `extension/engine/rubric_data.js` relative to `scripts/export_rubric_json.py:16`. This is inherited comment drift with no scoring effect. Align the header on the next regeneration.

## Per-item review and acceptance criteria

| Criterion | Verdict | What to keep and what to change |
|---|---|---|
| M0 · Baseline | Pass | Both revisions run under the same new browser harness. Keep comparable fixtures. |
| M1 · Pure model | Pass | Injected grader and serializable projections keep scoring outside the DOM. The source boundary test at `tests/test_assessment_model.mjs:396–408` is useful. Keep product-specific tiers here. |
| M2 · Kit and demo | Partial | Copy-only loading, text rendering, keyboard tabs and theme switching worked. Fix AUD-004/005 and document AUD-010. |
| M3 · Host bridge | Partial | Injectable APIs and idempotent subscription cleanup are good seams for deterministic tests. Address target ownership and separate labels from outcomes. |
| M4 · App and parity | Partial | Native loading, grading and the standard three-pane flow passed. The empty-state regression and misleading success paths need coverage. |
| M5 · Handoff | Partial | Manifest, package, lockfile and footer agree on 0.2.0. Add developer prerequisites before `extension/README.md:76–88` including uv, a tested Node version, `npm ci` and a matching Playwright Chromium installation. Keep end-user loading build-free. |
| Future visual workflow reuse | Partial | Reusable widgets exist. Prove composition with a different number of panes and a different action policy. |

## Framework assessment and next refactor

The current M2 gate can pass with a fully populated demo even when removing a control fails. Use a small second-consumer fixture in the existing browser suite. It can exercise the public entry point, labels, optional controls, computed styles and keyboard transitions in one run. This addresses multiple observed failures with the existing dependencies.

**Systemic (optional)** — extract a small `createPanelShell` only after the two existing compositions agree on navigation behavior.

| Shared responsibility | Product responsibility |
|---|---|
| Mount the header, optional source slot, tab list, scroll region, footer and notification host | Supply branding, labels, pane order and the domain model |
| Provide `getPane(id)`, `navigate(id)` and `destroy()` with explicit focus and scroll behavior | Choose the next destination and create the relevant widgets |
| Render preview actions only when configured | Decide whether a destination exists and whether to copy, insert or stay read-only |
| Clean up owned listeners, timers and nodes | Cancel host subscriptions and reject obsolete results |

Use PromptScore and PR Lens as the first callers. Then try a **two-pane reading assistant** with an outline and an annotated excerpt, no gauge, no composer and no Chrome permissions. Acceptance means both existing flows still work, the reader imports only the kit, switching panes works by keyboard, and a mount → destroy → remount cycle leaves one tab list and one notification host. Keep the folder copyable and defer packaging until a real second consumer needs independent upgrades, as proposed in `docs/DEVELOPMENT_PLAN.md:11`.

## Validation evidence

**Ran and passed**

- Fresh local clone with isolated home, temporary profiles and cached dependencies. Git 2.54.0, Node 26.15.0, npm 11.21.3, uv 0.13.15, Python 3.12.16, Playwright 1.66.1, Chromium 161.0.8219.4. `npm ci --offline --ignore-scripts --no-audit --no-fund` and `uv sync --frozen` succeeded.
- `.venv/bin/pytest -q` passed 25 tests. `.venv/bin/ruff check` passed. `.venv/bin/pyright --pythonpath .venv/bin/python` returned zero errors and warnings.
- `npm run test:all` passed all four sample comparisons (331, 567, 816, 337), 31 Node tests and the loaded MV3 flow. Node emitted the known module-type warning. I ran the same E2E file against an archive of base with captures enabled using `E2E_SCREENSHOT_DIR` for both. All three views rendered at 420×820.
- `scripts/polymath/repo-memory/memory_audit.sh .` reported zero failures and warnings. `git diff --check acbd8a8...df3e8f3` was clean. The engine and historical mockups were unchanged. A SHA-256 comparison against every `[[files]]` entry in `docs/polymath-install.toml` found 349 matches and zero mismatches.
- Import inspection and `rg 'chrome\.|PromptScore|RUBRIC|innerHTML' extension/lib/ui-kit mockups/ui-kit-demo` found no prohibited kit references. A preview rendered `<i>literal</i>` as text. This samples rendering and does not establish safety of arbitrary attributes supplied by a host.
- PR Lens at 1100×900 rendered presets 34, 62, 78 and 95, switched to light, moved via ArrowRight to Diff & A11y, then opened PR Summary with no captured errors. The copied MV3 consumer independently loaded the README example.

**Ran and failed**

- Independent expectations failed with the outputs recorded under AUD-001–011. The unmodified project suites were green. The negative control in AUD-009 passed when it should have failed.
- Initial clone hard-linking and loopback listening were blocked by the sandbox. A no-hardlinks clone and approved local browser run resolved both. The initial server error was `listen EPERM 127.0.0.1`.

**Not performed**

- No live provider accounts, production pages, native toolbar opening, actual popup auto-sizing, screen reader session or full accessibility certification. Isolated extension pages and synthetic hosts kept the checks local. The background event and retry probes demonstrate possible sequences, not production incidence.
- No independent speed benchmark or exhaustive grader proof. The engine was unchanged. Static searches cannot rule out all dynamic dependencies.

**Not applicable**

- Publishing, store review, remote branch updates, package distribution and edits to installer-owned files are outside this focused review.

## Recommended fix order

1. **Protect user data.** Change the bridge, protocol, page adapter and controller together (AUD-001/002). Add delayed callbacks and sender metadata to `tests/test_tab_bridge.mjs` and the two-tab and search-sibling fixtures to the browser suite. Verify no unrelated write and exactly one intended write on a valid request.
2. **Define empty and failure outcomes.** Adjust the observer, controller and view (AUD-003, related AUD-007/008). Check direct and retry paths, clearing, local edits and clipboard rejection. Update assertions that currently require English bridge messages or ignore all empty events.
3. **Verify adoption from a clean copy.** Correct hidden-state CSS and theme examples together (AUD-004/005). Re-run the supplied probes at both widths. Require zero boxes for removed controls, the chosen accent on the panel and the footer at the viewport edge. Exercise PR Lens in both themes.
4. **Strengthen evidence and consolidate selectively.** Run the negative controls independently, document the lifecycle and accepted visual differences, then address focus and duplicated composition (AUD-006/009–011). No package migration is required to reopen the merge.

## Gate recommendation and audit integrity

**Hold until AUD-001 through AUD-005 pass their reproductions on a pinned revision.** Re-run `npm run test:all` with the new cases, the three Python checks above, the memory audit and `git diff --check <merge-base>...HEAD`. Require zero unexpected page errors, no failed tests, no wrong-target writes, no unintended sample prompt and working removal and rebranding in the independent consumer. Record the disposition of advisory items separately.

Preflight found no staged, unstaged or untracked work. Git history and source inspection were read-only. Installs, test runs, regeneration, captures and altered negative controls ran in leased scratch. The checked-out branch and index remained at the pinned revision. The only subject writes were this untracked report and the short engineering-log entry required by `AGENTS.md`. No code, test, generated output or installed contract changed in the subject. No commit was made.

Reproduction inputs, measured results and trace excerpts are embedded above. Temporary screenshots and synthetic fixtures were disposable. No credentials, private URLs, personal data or absolute host paths are included. The lease was `20261226-audit-ca854f` on the same data volume as the repo.

> **Scratch warning** — The default scratch root was unwritable. The lease used the system temporary directory on the Data volume with 690.5 GB free.

The clean checkout and build cache were released. No separate evidence files were retained.

`scratch released: 274 MB (2 path(s))`
